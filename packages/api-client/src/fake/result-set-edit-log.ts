type Edit =
  | { kind: "set"; id: string; name?: string; note?: string | null }
  | { kind: "project"; projectId: string; from: string; name: string; note?: string | null };

const log: Edit[] = [];

export const recordEdit = (edit: Edit): void => {
  log.push(edit);
};

export const withEdits = <T extends { id: string; project_id: string; name: string }>(
  sets: readonly T[],
): T[] =>
  sets.map((set) =>
    log.reduce<T & { note?: string | null }>(
      (current, edit) => {
        if (edit.kind === "set") {
          if (edit.id !== current.id) return current;
          return {
            ...current,
            ...(edit.name === undefined ? {} : { name: edit.name }),
            ...(edit.note === undefined ? {} : { note: edit.note || null }),
          };
        }
        if (
          edit.projectId !== current.project_id ||
          edit.from.toLowerCase() !== current.name.toLowerCase()
        ) {
          return current;
        }
        return {
          ...current,
          name: edit.name,
          ...(edit.note === undefined ? {} : { note: edit.note || null }),
        };
      },
      { ...set },
    ),
  );
