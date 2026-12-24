import type { RequestHandler } from "msw";
import {
  getDeleteStudyRecordingMockHandler,
  getDeleteStudySessionMockHandler,
  getGetStudyTraceMockHandler,
  getListStudySessionsMockHandler,
  getMarkStudyDryRunMockHandler,
  getPrepareStudyParticipantMockHandler,
  getRemoveStudyParticipantMockHandler,
  getSaveStudySessionMockHandler,
  getSaveStudyTracePartMockHandler,
} from "../generated/api.msw.ts";
import type {
  StudyDryRun,
  StudySessionRow,
  StudySessionUpload,
  StudyTracePart,
  StudyTraceUpload,
} from "../generated/api.ts";
import { tenant } from "./scenario-admin.ts";
import {
  fakeStudyProjectId,
  fakeStudyWorkspaceName,
  prepareFakeParticipant,
  removeFakeParticipant,
} from "./study-participant.ts";
import { fakeStudyWorkspaceId } from "./workspace-scene.ts";

export const fakeStudyRunsKey = "parfocal.fake.study-runs";

type StoredSession = Omit<StudySessionRow, "trace_parts" | "answers"> & { answers_gz: string };

type StoredPart = StudyTracePart & { pictures?: boolean };

type StudyRunStore = { sessions: StoredSession[]; parts: Record<string, StoredPart[]> };

let memory: StudyRunStore = { sessions: [], parts: {} };

function local(): Storage | null {
  return typeof localStorage === "undefined" ? null : localStorage;
}

function readStore(): StudyRunStore {
  const stored = local()?.getItem(fakeStudyRunsKey);
  return stored == null ? memory : (JSON.parse(stored) as StudyRunStore);
}

function writeStore(store: StudyRunStore): void {
  memory = store;
  local()?.setItem(fakeStudyRunsKey, JSON.stringify(store));
}

export function resetFakeStudyRuns(): void {
  memory = { sessions: [], parts: {} };
  local()?.removeItem(fakeStudyRunsKey);
}

const bytesOf = (encoded: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));

async function gunzipJson(encoded: string): Promise<unknown> {
  const stream = new Blob([bytesOf(encoded)]).stream().pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text()) as unknown;
}

const keyOf = (params: Record<string, unknown>): string => String(params.sessionKey);

const codeOf = (params: Record<string, unknown>): string => String(params.code).toUpperCase();

export function studyRunHandlers(): RequestHandler[] {
  return [
    getPrepareStudyParticipantMockHandler(({ params }) => {
      const code = codeOf(params);
      prepareFakeParticipant(code);
      return {
        code,
        project_id: fakeStudyProjectId,
        workspace_id: fakeStudyWorkspaceId() ?? tenant.id,
        workspace_name: fakeStudyWorkspaceName,
      };
    }),
    getRemoveStudyParticipantMockHandler(({ params }) => {
      const code = codeOf(params);
      return { code, removed: removeFakeParticipant(code) };
    }),
    getSaveStudySessionMockHandler(async ({ request, params }) => {
      const upload = (await request.json()) as StudySessionUpload;
      const sessionKey = keyOf(params);
      const store = readStore();
      const known = store.sessions.find((row) => row.session_key === sessionKey);
      const row: StoredSession = {
        session_key: sessionKey,
        participant: upload.participant,
        round: upload.round,
        dry_run: known?.dry_run ?? false,
        answers_gz: upload.answers_gz,
        updated_at: new Date().toISOString(),
      };
      writeStore({
        ...store,
        sessions: known
          ? store.sessions.map((entry) => (entry === known ? row : entry))
          : [...store.sessions, row],
      });
      return { session_key: sessionKey };
    }),
    getSaveStudyTracePartMockHandler(async ({ request, params }) => {
      const upload = (await request.json()) as StudyTraceUpload;
      const sessionKey = keyOf(params);
      const seq = Number(params.seq);
      const store = readStore();
      const parts = store.parts[sessionKey] ?? [];
      if (!parts.some((part) => part.seq === seq)) {
        writeStore({
          ...store,
          parts: {
            ...store.parts,
            [sessionKey]: [
              ...parts,
              { seq, events_gz: upload.events_gz, pictures: upload.pictures === true },
            ].sort((a, b) => a.seq - b.seq),
          },
        });
      }
      return { session_key: sessionKey };
    }),
    getListStudySessionsMockHandler(async () => {
      const store = readStore();
      const sessions = await Promise.all(
        store.sessions.map(async ({ answers_gz, ...row }) => ({
          ...row,
          answers: (await gunzipJson(answers_gz)) as StudySessionRow["answers"],
          trace_parts: store.parts[row.session_key]?.length ?? 0,
        })),
      );
      return { sessions };
    }),
    getGetStudyTraceMockHandler(({ params, request }) => {
      const query = new URL(request.url).searchParams;
      const pictures = query.get("pictures");
      const found = (readStore().parts[keyOf(params)] ?? [])
        .filter((part) => part.seq >= Number(query.get("from") ?? 0))
        .filter((part) => pictures === null || (part.pictures === true) === (pictures === "true"));
      const limit = Number(query.get("limit") ?? 64);
      return {
        parts: found.slice(0, limit).map(({ seq, events_gz }) => ({ seq, events_gz })),
        next: found[limit]?.seq ?? null,
      };
    }),
    getDeleteStudyRecordingMockHandler(({ params }) => {
      const sessionKey = keyOf(params);
      const store = readStore();
      const deleted = store.parts[sessionKey]?.length ?? 0;
      const { [sessionKey]: _removed, ...kept } = store.parts;
      writeStore({ ...store, parts: kept });
      return { deleted_parts: deleted };
    }),
    getDeleteStudySessionMockHandler(({ params }) => {
      const sessionKey = keyOf(params);
      const store = readStore();
      const deleted = store.parts[sessionKey]?.length ?? 0;
      const { [sessionKey]: _removed, ...kept } = store.parts;
      writeStore({
        sessions: store.sessions.filter((row) => row.session_key !== sessionKey),
        parts: kept,
      });
      return { deleted_parts: deleted };
    }),
    getMarkStudyDryRunMockHandler(async ({ request, params }) => {
      const mark = (await request.json()) as StudyDryRun;
      const store = readStore();
      writeStore({
        ...store,
        sessions: store.sessions.map((row) =>
          row.session_key === keyOf(params) ? { ...row, dry_run: mark.dry_run } : row,
        ),
      });
      return mark;
    }),
  ];
}
