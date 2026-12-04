export const groupedProject = "P03" as const;

const showcaseFolder = "Batch 1";

export const showcaseReportToken = "showcase-shared-report";

export type CaseOverlay = {
  label: string;
  site: string;
  receivedAt: string;
};

export const caseOverlays: CaseOverlay[] = [
  {
    label: "S26-04812",
    site: "Lymph nodes, sentinel, left axilla, excision",
    receivedAt: "14 Oct 2026 14:20",
  },
  {
    label: "S26-04740",
    site: "Lymph node, right neck, excision",
    receivedAt: "14 Oct 2026 09:05",
  },
  {
    label: showcaseFolder,
    site: "Lymph nodes, sentinel, left axilla, excision",
    receivedAt: "15 Oct 2026 08:30",
  },
];
