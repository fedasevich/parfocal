import {
  type AnnotationDraft,
  type AnnotationEdit,
  ApiError,
  addReviewObject,
  changeAnnotation,
  changeSharedObject,
  createAnnotation,
  createSharedObject,
  deleteAnnotation,
  deleteSharedObject,
  getAnnotation,
} from "@parfocal/api-client";
import { theirsFromCurrent, vanished } from "./conflicts.ts";
import { editReasonParams } from "./edit-reason.ts";
import { classifyStatus, type Outcome, type Transport } from "./save-queue.ts";

const failure = (status: number): Outcome<never> => ({
  kind: classifyStatus(status) === "retry" ? "retry" : "rejected",
});

export const failureOf = (error: unknown): Outcome<never> =>
  error instanceof ApiError && error.kind !== "network" ? failure(error.status) : { kind: "retry" };

const isStale = (error: unknown): error is ApiError =>
  error instanceof ApiError &&
  error.status === 409 &&
  (error.problem?.code ?? "annotation-changed") === "annotation-changed";

const isGone = (error: unknown) => error instanceof ApiError && error.status === 404;

const withClientId = (body: AnnotationDraft, clientId: string): AnnotationDraft => ({
  ...body,
  client_id: clientId,
});

export const editOf = (version: number, body: AnnotationDraft): AnnotationEdit => ({
  version,
  geometry: body.geometry,
  ...(body.kind === "cell" || body.kind === "region" ? { class_id: body.class_id ?? null } : {}),
  ...(body.kind === "text" ? { text: body.text ?? null } : {}),
});

export function annotationTransport(slideId: string): Transport<AnnotationDraft> {
  const conflictAt = async (id: string, version: number): Promise<Outcome<never>> => {
    try {
      const response = await getAnnotation(slideId, id);
      const theirs = theirsFromCurrent(response.data);
      return theirs === null ? { kind: "retry" } : { kind: "conflict", theirs };
    } catch (error) {
      if (isGone(error)) return { kind: "conflict", theirs: vanished(version + 1) };
      return failureOf(error);
    }
  };
  return {
    create: async (body, clientId) => {
      try {
        const response = await createAnnotation(slideId, withClientId(body, clientId));
        if (response.status !== 201) return failure(response.status);
        return {
          kind: "done",
          value: {
            id: response.data.id,
            version: response.data.version,
            code: response.data.code,
          },
        };
      } catch (error) {
        return failureOf(error);
      }
    },
    update: async (id, version, body) => {
      try {
        const response = await changeAnnotation(slideId, id, editOf(version, body));
        if (response.status !== 200) return failure(response.status);
        return { kind: "done", value: { version: response.data.version } };
      } catch (error) {
        return isStale(error) ? conflictAt(id, version) : failureOf(error);
      }
    },
    remove: async (id, version) => {
      try {
        await deleteAnnotation(slideId, id, { version });
        return { kind: "done", value: null };
      } catch (error) {
        if (isGone(error)) return { kind: "done", value: null };
        return isStale(error) ? conflictAt(id, version) : failureOf(error);
      }
    },
  };
}

export function reviewTaskTransport(
  taskId: string,
  slideId: string,
  onChanged: () => void = () => undefined,
): Transport<AnnotationDraft> {
  const slideWide = annotationTransport(slideId);
  const told = async <T>(outcome: Promise<Outcome<T>>): Promise<Outcome<T>> => {
    const settled = await outcome;
    if (settled.kind === "done") onChanged();
    return settled;
  };
  return {
    create: (body, clientId) =>
      told(
        (async (): Promise<Outcome<{ id: string; version: number; code?: string | null }>> => {
          try {
            const response = await addReviewObject(taskId, slideId, withClientId(body, clientId));
            if (response.status !== 201) return failure(response.status);
            return {
              kind: "done",
              value: {
                id: response.data.id,
                version: response.data.version,
                code: response.data.code,
              },
            };
          } catch (error) {
            return failureOf(error);
          }
        })(),
      ),
    update: (id, version, body) => told(slideWide.update(id, version, body)),
    remove: (id, version) => told(slideWide.remove(id, version)),
  };
}

export function sharedLayerTransport(taskId: string, slideId: string): Transport<AnnotationDraft> {
  const conflictOf = (error: ApiError): Outcome<never> => {
    const theirs = theirsFromCurrent(error.problem?.current);
    return theirs === null ? { kind: "rejected" } : { kind: "conflict", theirs };
  };
  return {
    create: async (body, clientId) => {
      try {
        const response = await createSharedObject(
          taskId,
          slideId,
          withClientId(body, clientId),
          editReasonParams(),
        );
        if (response.status !== 201) return failure(response.status);
        return {
          kind: "done",
          value: {
            id: response.data.id,
            version: response.data.version,
            code: response.data.code,
          },
        };
      } catch (error) {
        return failureOf(error);
      }
    },
    update: async (id, version, body) => {
      try {
        const response = await changeSharedObject(
          taskId,
          slideId,
          id,
          editOf(version, body),
          editReasonParams(),
        );
        if (response.status !== 200) return failure(response.status);
        return { kind: "done", value: { version: response.data.version } };
      } catch (error) {
        return isStale(error) ? conflictOf(error) : failureOf(error);
      }
    },
    remove: async (id, version) => {
      try {
        await deleteSharedObject(taskId, slideId, id, { version, ...editReasonParams() });
        return { kind: "done", value: null };
      } catch (error) {
        if (isGone(error)) return { kind: "done", value: null };
        return isStale(error) ? conflictOf(error) : failureOf(error);
      }
    },
  };
}
