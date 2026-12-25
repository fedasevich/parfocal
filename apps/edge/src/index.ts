import { type ApiEnv, handleApi, isApiPath } from "#api-proxy.ts";
import { WeakSigningKeyError } from "#capability.ts";
import { handleModels, isModelsPath } from "#models.ts";
import { guard, type LimitEnv } from "#rate-limits.ts";
import { handleRealtime, isRealtimePath } from "#realtime.ts";
import type { RoomEnv } from "#room.ts";
import { isHtml, withSecurityHeaders } from "#security-headers.ts";
import { createTileSliCounter, flushTileSli, type SliBucket } from "#sli.ts";
import {
  handleTiles,
  isTilesPath,
  problem,
  type RangeCache,
  storedKey,
  type TileEnv,
} from "#tiles.ts";

export const packageName = "@parfocal/edge";

export type { ByteRange, Capability } from "#capability.ts";
export { overlapsRestricted, signCapability, signingKey, verifyCapability } from "#capability.ts";
export { Room } from "#room.ts";

export const DATA_PATH_PREFIXES = ["/tiles/", "/data/", "/models/"] as const;

const seconds = () => Math.floor(Date.now() / 1000);
const tileSli = createTileSliCounter(() => Date.now());

export function isDataPath(pathname: string): boolean {
  return DATA_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export type AppEnv = {
  readonly ASSETS?: Fetcher;
  readonly UPLOAD_ORIGIN?: string;
};

export type EdgeEnv = TileEnv & RoomEnv & AppEnv & LimitEnv & ApiEnv;

export function sliBucket(env: TileEnv): SliBucket {
  return {
    put: (key, body, options) => env.SLIDES.put(storedKey(env.STORAGE_PREFIX, key), body, options),
  };
}

export default {
  async fetch(request: Request, env: EdgeEnv, context?: ExecutionContext): Promise<Response> {
    return withSecurityHeaders(request, await answer(request, env, context), {
      uploadOrigin: env.UPLOAD_ORIGIN,
    });
  },
} satisfies ExportedHandler<EdgeEnv>;

async function answer(
  request: Request,
  env: EdgeEnv,
  context?: ExecutionContext,
): Promise<Response> {
  try {
    return (await guard(request, env)) ?? (await route(request, env, context));
  } catch (error) {
    console.error(
      JSON.stringify({
        unhandled: error instanceof Error ? error.name : typeof error,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    return error instanceof WeakSigningKeyError
      ? problem(503, "signing-key-not-configured", "Slide and room access are not configured")
      : problem(500, "internal-error", "The request could not be served");
  }
}

function route(
  request: Request,
  env: EdgeEnv,
  context?: ExecutionContext,
): Promise<Response> | Response {
  const { pathname } = new URL(request.url);
  if (isTilesPath(pathname)) {
    return measuredTiles(request, env, context);
  }
  if (isRealtimePath(pathname)) {
    return handleRealtime(request, env, seconds);
  }
  if (isApiPath(pathname)) {
    return handleApi(request, env);
  }
  if (isModelsPath(pathname)) {
    return handleModels(request, env);
  }
  if (isDataPath(pathname)) {
    return problem(404, "not-found", "No such file");
  }
  if (env.ASSETS) return builtFile(request, env.ASSETS);
  return new Response(null, { status: 404 });
}

export const HASHED_ASSET_PREFIX = "/assets/";
export const HASHED_ASSET_CACHE = "public, max-age=31536000, immutable";

async function builtFile(request: Request, assets: Fetcher): Promise<Response> {
  const url = new URL(request.url);
  const response = await assets.fetch(request);
  if (!url.pathname.startsWith(HASHED_ASSET_PREFIX)) {
    return response.status === 404
      ? assets.fetch(new Request(new URL("/", url), request))
      : response;
  }
  if (response.status === 404 || isHtml(response)) {
    return problem(404, "not-found", "No such file");
  }
  if (response.status !== 200) return response;
  const cached = new Response(response.body, response);
  cached.headers.set("Cache-Control", HASHED_ASSET_CACHE);
  return cached;
}

function rangeCache(context?: ExecutionContext): RangeCache | undefined {
  if (context === undefined || typeof caches === "undefined") return undefined;
  return { store: caches.default, keep: (work) => context.waitUntil(work) };
}

async function measuredTiles(
  request: Request,
  env: EdgeEnv,
  context?: ExecutionContext,
): Promise<Response> {
  const started = Date.now();
  let status = 500;
  try {
    const response = await handleTiles(request, env, seconds, undefined, rangeCache(context));
    status = response.status;
    return response;
  } finally {
    tileSli.observe(status, Date.now() - started);
    if (tileSli.due()) context?.waitUntil(flushTileSli(tileSli, sliBucket(env), () => Date.now()));
  }
}
