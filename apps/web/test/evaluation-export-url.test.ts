import assert from "node:assert/strict";
import { test } from "node:test";
import { ExportKind } from "@parfocal/api-client";
import { downloadExport, exportUrl } from "../src/screens/evaluation/download-export.ts";

process.env.TZ = "Europe/Prague";

test("the evaluation PDF, Word and HTML links name the reader's time zone so dates match the screen", () => {
  assert.equal(
    exportUrl("t1", ExportKind.reportpdf),
    "/api/review-tasks/t1/evaluation/exports/report.pdf?zone=Europe%2FPrague",
  );
  assert.equal(
    exportUrl("t1", ExportKind.reportdocx),
    "/api/review-tasks/t1/evaluation/exports/report.docx?zone=Europe%2FPrague",
  );
  assert.equal(
    exportUrl("t1", ExportKind.reporthtml),
    "/api/review-tasks/t1/evaluation/exports/report.html?zone=Europe%2FPrague",
  );
});

test("the CSV and annotation exports carry no time zone", () => {
  for (const kind of [
    ExportKind.decisionscsv,
    ExportKind.objectscsv,
    ExportKind.annotationsgeojson,
    ExportKind.annotationsjson,
    ExportKind["first-readscsv"],
  ]) {
    assert.doesNotMatch(exportUrl("t1", kind), /zone=/, kind);
  }
  assert.equal(
    exportUrl("t1", ExportKind.decisionscsv),
    "/api/review-tasks/t1/evaluation/exports/decisions.csv",
  );
});

test("the sign-off window's ticked PDF fetches the same report the preview downloads", async () => {
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = ((url: string) => {
    asked.push(url);
    return Promise.resolve(new Response(null, { status: 503 }));
  }) as typeof fetch;
  try {
    assert.equal(await downloadExport("t1", "pdf"), null);
    assert.equal(await downloadExport("t1", "docx"), null);
    assert.equal(await downloadExport("t1", "html"), null);
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(asked, [
    exportUrl("t1", ExportKind.reportpdf),
    exportUrl("t1", ExportKind.reportdocx),
    exportUrl("t1", ExportKind.reporthtml),
  ]);
});
