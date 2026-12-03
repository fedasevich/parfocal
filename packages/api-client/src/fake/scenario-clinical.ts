export const clinicalProject = "P03" as const;

const showcaseCase = "Showcase case";

export const showcaseReportToken = "showcase-shared-report";

export const clinicalRoles: Record<string, "owner" | "reviewer" | "viewer"> = {
  LM: "owner",
  SM: "reviewer",
  TB: "reviewer",
  JR: "viewer",
};

export type ClinicalCase = {
  label: string;
  site: string;
  receivedAt: string;
};

export const clinicalCases: ClinicalCase[] = [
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
    label: showcaseCase,
    site: "Lymph nodes, sentinel, left axilla, excision",
    receivedAt: "15 Oct 2026 08:30",
  },
];
