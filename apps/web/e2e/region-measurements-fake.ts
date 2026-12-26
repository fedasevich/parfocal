import type { Page } from "@playwright/test";

const longName = "Invasive carcinoma of no special type G2";

type Shape = { regions?: number; classes?: number; pixelSize?: boolean };

function measured({ regions = 2, classes = 2, pixelSize = true }: Shape) {
  const names = Array.from({ length: classes }, (_, at) => ({
    name: at === 0 ? longName : `Class ${at + 1}`,
    colour: ["#d1495b", "#2e86ab", "#edae49", "#66a182"][at % 4],
  }));
  const rows = Array.from({ length: regions }, (_, at) => {
    const byClass = names.map((_, position) => 10 * (at + 1) + position);
    const cells = byClass.reduce((sum, count) => sum + count, 0);
    const area = 0.1 + ((at * 7) % 13) / 10;
    return {
      object: `T${at + 1}`,
      number: at + 1,
      class_name: names[at % classes]?.name ?? null,
      colour: names[at % classes]?.colour ?? null,
      area_mm2: pixelSize ? area : null,
      cells,
      cells_by_class: byClass,
      cells_per_mm2: pixelSize ? cells / area : null,
      x: 40,
      y: 40,
      width: 300,
      height: 200,
    };
  });
  const sum = (values: (number | null)[]) =>
    values.reduce<number>((whole, value) => whole + (value ?? 0), 0);
  const cells = sum(rows.map((row) => row.cells));
  const area = sum(rows.map((row) => row.area_mm2));
  const total = {
    area_mm2: pixelSize ? area : null,
    cells,
    cells_by_class: names.map((_, at) => sum(rows.map((row) => row.cells_by_class[at] ?? 0))),
    cells_per_mm2: pixelSize ? cells / area : null,
  };
  const slide = {
    slide_id: "00000000-0000-4000-8005-000000000001",
    slide_label: "A1",
    result_set_id: "00000000-0000-4000-8005-000000000001",
    pixel_size_known: pixelSize,
    regions: rows,
    total,
  };
  return { classes: names, slides: [slide], total };
}

export async function answer(page: Page, shape: Shape) {
  await page.addInitScript((body) => {
    const real = window.fetch;
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      return url.endsWith("/region-measurements")
        ? Promise.resolve(Response.json(body))
        : real(input, init);
    };
  }, measured(shape));
}
