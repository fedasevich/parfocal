import {
  firstGrant,
  type Grant,
  grantFor,
  holdsPrimedGrant,
  primedGrantLifetimeMs,
  type SlideStorageNote,
} from "./tile-grant.ts";

type EngineModule = typeof import("./viewer-engine.ts");
export type OpeningEngine = Pick<EngineModule, "createSlideAccess" | "signedOpenRequest">;
type OpenRequest = Awaited<ReturnType<EngineModule["signedOpenRequest"]>>;
type Note = (note: SlideStorageNote) => void;

export type SlideOpening = {
  readonly request: () => Promise<OpenRequest>;
  readonly onGrant: (note: Note) => void;
};

type Asking = {
  readonly first: (slideId: string) => Promise<Grant>;
  readonly next: (slideId: string, previous: string | null) => Promise<Grant>;
};

const fromApi: Asking = { first: (slideId) => firstGrant(slideId), next: grantFor };

type Primed = { readonly slideId: string; readonly at: number; readonly opening: SlideOpening };

let primed: Primed | null = null;

export function startOpening(
  engine: OpeningEngine,
  slideId: string,
  asking: Asking = fromApi,
): SlideOpening {
  let early: Promise<Grant> | null = asking.first(slideId);
  early.catch(() => {});
  let latest: Grant | null = null;
  let note: Note | null = null;
  const access = engine.createSlideAccess(async (previous) => {
    const pending = previous === null ? early : null;
    early = null;
    const grant = await (pending ?? asking.next(slideId, previous));
    latest = grant;
    note?.({ storage: grant.storage, offline: grant.offline });
    return grant;
  });
  const ask = async () => {
    const grant = await access.grant();
    return engine.signedOpenRequest({
      access: access.access,
      basePath: grant.basePath,
      original: grant.original,
      identifiedFormat: grant.format ?? null,
    });
  };
  let asked: Promise<OpenRequest> | null = ask();
  asked.catch(() => {});
  return {
    request: () => {
      const pending = asked;
      asked = null;
      return pending ?? ask();
    },
    onGrant: (listener) => {
      note = listener;
      if (latest !== null) listener({ storage: latest.storage, offline: latest.offline });
    },
  };
}

export function primeOpening(
  engine: OpeningEngine,
  slideId: string,
  asking?: Asking,
  now = Date.now(),
): void {
  if (asking === undefined && !holdsPrimedGrant(slideId, now)) return;
  primed = { slideId, at: now, opening: startOpening(engine, slideId, asking) };
}

export function holdsPrimedOpening(slideId: string, now = Date.now()): boolean {
  return primed !== null && primed.slideId === slideId && now - primed.at <= primedGrantLifetimeMs;
}

export function takeOpening(
  engine: OpeningEngine,
  slideId: string,
  asking?: Asking,
  now = Date.now(),
): SlideOpening {
  const taken = primed;
  primed = null;
  if (taken === null || taken.slideId !== slideId || now - taken.at > primedGrantLifetimeMs) {
    return startOpening(engine, slideId, asking);
  }
  return taken.opening;
}
