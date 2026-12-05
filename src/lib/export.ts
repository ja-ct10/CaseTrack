import Papa from "papaparse";
import type { Report } from "./types";
import { toast } from "sonner";
export function download(
  name: string,
  content: Blob | string,
  type = "text/csv;charset=utf-8",
) {
  const url = URL.createObjectURL(
    typeof content === "string" ? new Blob([content], { type }) : content,
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function exportCSV(
  name: string,
  rows: Record<string, string | number>[],
) {
  if (!rows.length) {
    toast.info("There are no rows to export.");
    return;
  }
  download(
    name + ".csv",
    "\uFEFF" + Papa.unparse(rows, { escapeFormulae: true }),
  );
}
export async function exportReport(report: Report) {
  const name = report.config.name.replace(/[^\w -]/g, "");
  if (report.format === "CSV") {
    exportCSV(name, report.rows);
    return;
  }
  if (report.format === "PDF") {
    window.print();
    return;
  }
  try {
    const { default: writeExcelFile } =
      await import("write-excel-file/browser");
    const keys = Object.keys(report.rows[0] || {});
    const rows = [
      [
        {
          value: report.config.name,
          fontWeight: "bold" as const,
          fontSize: 16,
        },
      ],
      [report.config.from + " to " + report.config.to],
      ["Fictional demonstration data · Asia/Manila"],
      ...Object.entries(report.metrics).map(([k, v]) => [k, v]),
      [],
      keys.map((k) => ({ value: k, fontWeight: "bold" as const })),
      ...report.rows.map((row) => keys.map((k) => row[k] ?? "")),
    ];
    await writeExcelFile(rows, {
      columns: keys.map(() => ({ width: 25 })),
    }).toFile(name + ".xlsx");
  } catch (error) {
    toast.error(
      error instanceof Error
        ? error.message
        : "Excel export failed. Try CSV or print-to-PDF.",
    );
  }
}
