import type { ParticipantRun } from "./participant-run.ts";
import { roundTasks, type StudySession, type StudyState } from "./study-model.ts";

export function openSessionFor(state: StudyState, code: string): StudySession | undefined {
  return state.sessions
    .filter(
      (session) =>
        session.participant === code &&
        session.consentAt !== undefined &&
        (session.final?.finishedAt ?? null) === null,
    )
    .sort((a, b) => b.startedAt - a.startedAt)[0];
}

export function resumedRun(
  state: StudyState,
  session: StudySession,
  run: ParticipantRun,
): ParticipantRun {
  const records = session.tasks ?? [];
  const answered = records.filter((record) => record.seq !== null).length;
  const total = roundTasks(state, session).length;
  const base = {
    code: run.code,
    sessionId: session.id,
    finalStep: 0,
    ...(run.byLink ? { byLink: true } : {}),
  };
  if (records.length > answered) {
    return { ...base, phase: "seq", index: records.length - 1 };
  }
  if (answered >= total) return { ...base, phase: "final", index: total };
  return { ...base, phase: "intro", index: answered };
}
