import * as z from "zod/mini";

export type PassesOn = (key: string, value: unknown) => boolean;

const passesNothing: PassesOn = () => false;

export function lenientSearch<Shape extends z.core.$ZodShape>(
  shape: Shape,
  passesOn: PassesOn = passesNothing,
) {
  const schema = z.object(shape);
  const keys = Object.keys(shape);
  const sorted = (input: unknown): { kept: Record<string, unknown>; refused: string[] } => {
    if (typeof input !== "object" || input === null) return { kept: {}, refused: [] };
    const kept: Record<string, unknown> = { ...input };
    const refused = keys.filter((key) => {
      const field = shape[key] as z.ZodMiniType | undefined;
      return field !== undefined && key in kept && !field.safeParse(kept[key]).success;
    });
    for (const key of refused) delete kept[key];
    return { kept, refused };
  };
  const hideRefused = (input: unknown): z.output<typeof schema> => {
    const { kept, refused } = sorted(input);
    const value = schema.parse(kept);
    const hidden: Record<string, undefined> = {};
    const given = input as Record<string, unknown>;
    for (const key of refused) {
      if (!(key in value) && !passesOn(key, given[key])) hidden[key] = undefined;
    }
    return { ...hidden, ...value };
  };
  const standard = schema["~standard"];
  return {
    shape,
    passesOn,
    read: (input: unknown): z.output<typeof schema> => schema.parse(sorted(input).kept),
    "~standard": {
      ...standard,
      validate: (input: unknown) => ({ value: hideRefused(input) }),
    } as typeof standard,
  };
}
