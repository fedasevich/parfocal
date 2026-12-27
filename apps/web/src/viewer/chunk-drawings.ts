import type { ObjectDrawing } from "./still-lifecycle.ts";

type ChunkDrawing = Pick<ObjectDrawing, "setObjects" | "setChoices" | "setCurrent" | "clear">;
type DrawnObjects = Parameters<ObjectDrawing["setObjects"]>[0];

interface Drawn {
  readonly drawing: ChunkDrawing;
  key: string;
  cells: number;
}

export class ChunkDrawings<Chunk extends { readonly index: number }> {
  private readonly drawn = new Map<number, Drawn>();
  private current: { chunk: number; id: string } | null = null;
  private choices: Parameters<ObjectDrawing["setChoices"]>[0] = {
    draw: "outline",
    colorBy: "class",
  };
  private readonly create: (index: number) => ChunkDrawing;

  constructor(create: (index: number) => ChunkDrawing) {
    this.create = create;
  }

  get size(): number {
    return this.drawn.size;
  }

  sync(
    chunks: Iterable<Chunk>,
    objectsOf: (chunk: Chunk) => DrawnObjects,
    keyOf: string | ((chunk: Chunk) => string),
  ): number {
    const resident = new Set<number>();
    let cells = 0;
    for (const chunk of chunks) {
      resident.add(chunk.index);
      let entry = this.drawn.get(chunk.index);
      if (entry === undefined) {
        const drawing = this.create(chunk.index);
        drawing.setChoices(this.choices);
        entry = { drawing, key: "", cells: 0 };
        this.drawn.set(chunk.index, entry);
      }
      const key = typeof keyOf === "string" ? keyOf : keyOf(chunk);
      if (entry.key !== key) {
        const objects = objectsOf(chunk);
        entry.drawing.setObjects(objects);
        entry.key = key;
        entry.cells = objects.length;
        if (this.current?.chunk === chunk.index) entry.drawing.setCurrent(this.current.id);
      }
      cells += entry.cells;
    }
    for (const [index, entry] of this.drawn) {
      if (resident.has(index)) continue;
      entry.drawing.clear();
      this.drawn.delete(index);
    }
    return cells;
  }

  setChoices(choices: Parameters<ObjectDrawing["setChoices"]>[0]): void {
    this.choices = choices;
    for (const entry of this.drawn.values()) entry.drawing.setChoices(choices);
  }

  setCurrent(next: { chunk: number; id: string } | null): void {
    const previous = this.current;
    if (previous?.chunk === next?.chunk && previous?.id === next?.id) return;
    if (previous !== null && previous.chunk !== next?.chunk) {
      this.drawn.get(previous.chunk)?.drawing.setCurrent(null);
    }
    this.current = next;
    if (next !== null) this.drawn.get(next.chunk)?.drawing.setCurrent(next.id);
  }

  clear(): void {
    for (const entry of this.drawn.values()) entry.drawing.clear();
    this.drawn.clear();
  }
}
