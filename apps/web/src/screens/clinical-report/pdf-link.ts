import { getDownloadCaseReportPdfUrl } from "@parfocal/api-client";
import { readerZone } from "../../clock.ts";

export const reportPdfUrl = (
  projectId: string,
  caseId: string,
  number: number,
  zone: string = readerZone(),
) => getDownloadCaseReportPdfUrl(projectId, caseId, number, { zone });
