import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
async function ready(
  page: import("@playwright/test").Page,
  path = "/dashboard",
) {
  await page.goto(path);
  await expect(page.locator(".page-content h1")).toBeVisible();
}
test("every module navigates without browser errors and fits laptop/mobile", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ready(page);
  await expect(page.locator(".metric")).toHaveCount(7);
  await page.screenshot({
    path: "artifacts/dashboard-laptop.png",
    fullPage: true,
  });
  for (const path of [
    "cases",
    "actions",
    "endorsements",
    "team",
    "forecasting",
    "workflows",
    "reports",
    "processes",
    "users",
    "settings",
  ]) {
    await page.locator('.primary-nav a[href="/' + path + '"]').click();
    await expect(page.locator(".page-content h1")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    ).toBe(true);
  }
  await page.goto("/dashboard");
  await page
    .getByRole("button", { name: "Switch to dark mode", exact: true })
    .click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({
    path: "artifacts/dashboard-dark.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Switch to light mode", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "artifacts/dashboard-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Open navigation", exact: true })
    .click();
  await page.locator('.primary-nav a[href="/cases"]').click();
  await expect(
    page.getByRole("heading", { name: "Case management", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
test("case form, timeline, attachments, CSV and refresh persistence work", async ({
  page,
}) => {
  await ready(page, "/cases");
  await page.getByRole("button", { name: "Create case", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel(/Case subject/)
    .fill("Browser test: duplicate billing adjustment");
  await dialog
    .getByLabel(/^Description/)
    .fill(
      "Please review a duplicate charge recorded on the latest fictional statement.",
    );
  await dialog.getByLabel(/Customer first name/).fill("Ari");
  await dialog.getByLabel(/Customer last name/).fill("Mercado");
  await dialog.getByLabel(/Customer email/).fill("ari.browser@example.com");
  await dialog.getByLabel(/Customer phone/).fill("09170004567");
  await dialog
    .getByRole("button", { name: "Create case", exact: true })
    .click();
  await expect(page.locator(".case-detail-head h2")).toHaveText(
    "Browser test: duplicate billing adjustment",
  );
  const heading = await page
    .getByRole("dialog")
    .locator('[data-slot="dialog-title"]')
    .innerText();
  await page.getByRole("tab", { name: "Activity", exact: true }).click();
  await page
    .getByLabel("Internal note", { exact: true })
    .fill("Browser verification note");
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await expect(
    page.getByText("Browser verification note", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Files", exact: true }).click();
  await page
    .getByRole("dialog")
    .locator("input[type=file]")
    .setInputFiles({
      name: "supporting-note.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Fictional supporting document"),
    });
  await expect(
    page.getByText("supporting-note.txt", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page.reload();
  await expect(page.locator(".page-content h1")).toBeVisible();
  await page
    .getByRole("textbox", {
      name: "Search cases, customers, agents…",
      exact: true,
    })
    .fill("Browser test: duplicate billing adjustment");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Next page", exact: true }),
  ).toHaveCount(0);
  await page.locator("tbody .case-id").click();
  await expect(
    page.getByRole("dialog").locator('[data-slot="dialog-title"]'),
  ).toHaveText(heading);
  await page.getByRole("tab", { name: "Files", exact: true }).click();
  await expect(
    page.getByText("supporting-note.txt", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const file = await download;
  const text = await readFile((await file.path())!, "utf8");
  expect(text).toContain("Browser test: duplicate billing adjustment");
  expect(text).not.toContain("\\uFEFF");
});
test("guided billing journey updates linked records and report history", async ({
  page,
}) => {
  await ready(page);
  await page
    .getByRole("button", { name: /Explore the full case journey/ })
    .click();
  const labels = [
    "Create billing case",
    "Review assignment",
    "Start investigation",
    "Endorse to Billing",
    "Create follow-up",
    "Open Action Center",
    "Record Billing response",
    "Resolve the case",
    "Close the case",
    "Open dashboard",
    "Generate report",
    "Open forecasting",
  ];
  for (const label of labels) {
    await page
      .locator(".demo-guide")
      .getByRole("button", { name: label, exact: true })
      .click();
    const dialogs = page.getByRole("dialog");
    if (await dialogs.count())
      await dialogs
        .last()
        .getByRole("button", { name: "Close", exact: true })
        .click();
  }
  await expect(
    page.getByText("The full case journey is complete", { exact: true }),
  ).toBeVisible();
  const state = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("casetrack.demo.v1")!),
  );
  const c = state.cases.find(
    (c: { subject: string }) =>
      c.subject === "Demo: unexpected charge on monthly statement",
  );
  expect(c.status).toBe("Closed");
  expect(
    state.endorsements.find((e: { caseId: string }) => e.caseId === c.id)
      .status,
  ).toBe("Responded");
  expect(
    state.actions
      .filter((a: { caseId: string }) => a.caseId === c.id)
      .every((a: { status: string }) => a.status === "Completed"),
  ).toBe(true);
  expect(
    state.reports[0].rows.some(
      (r: Record<string, string>) =>
        r["Case ID"] === c.id && r.Status === "Closed",
    ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/guided-demo-complete.png",
    fullPage: true,
  });
});
test("staffing example and role restrictions behave consistently", async ({
  page,
}) => {
  await ready(page, "/forecasting");
  await page
    .getByRole("tab", { name: "Manpower Capacity Planning", exact: true })
    .click();
  await expect(
    page
      .locator(".metric")
      .filter({ hasText: "Capacity per Employee" })
      .locator(".metric-value"),
  ).toHaveText("14.4");
  await expect(
    page
      .locator(".metric")
      .filter({ hasText: "Required Employees" })
      .locator(".metric-value"),
  ).toHaveText("11");
  await expect(
    page
      .locator(".metric")
      .filter({ hasText: "Staffing Shortage" })
      .locator(".metric-value"),
  ).toHaveText("6");
  await page.getByLabel("Available employees", { exact: true }).fill("11");
  await expect(
    page
      .locator(".metric")
      .filter({ hasText: "Staffing Shortage" })
      .locator(".metric-value"),
  ).toHaveText("0");
  await page.locator(".profile-trigger").click();
  await page.getByRole("menuitem").filter({ hasText: "Management" }).click();
  await expect(page.locator(".profile-trigger")).toContainText("Management");
  await page.goto("/cases");
  await expect(
    page.getByText("This module is restricted for your demo role", {
      exact: true,
    }),
  ).toBeVisible();
});

test("CSV preview rejects invalid dates and imports valid rows", async ({
  page,
}) => {
  await ready(page, "/cases");
  await page.getByRole("button", { name: "Import CSV", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Review CSV import");
  const csv =
    "Subject,Description,First Name,Last Name,Email,Phone,Category,Priority,Source,Department,Date Received\nCSV valid concern,Please review this fictional billing concern,Ari,Mercado,csv@example.com,09170009999,Billing Concern,Medium,Email,Billing Resolution,\nCSV invalid concern,Please review this fictional billing concern,Mika,Alonzo,csv2@example.com,09170008888,Billing Concern,Medium,Email,Billing Resolution,not-a-date";
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "cases.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
  await expect(page.getByRole("dialog")).toContainText("1 valid · 1 rejected");
  await page
    .getByRole("button", { name: "Import valid rows", exact: true })
    .click();
  await page
    .getByRole("textbox", {
      name: "Search cases, customers, agents…",
      exact: true,
    })
    .fill("CSV valid concern");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("CSV valid concern");
});
test("report builder downloads XLSX and prints all snapshot rows", async ({
  page,
}) => {
  await ready(page, "/reports");
  await page
    .getByRole("combobox", { name: "Export format", exact: true })
    .selectOption("Excel");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Excel", exact: true }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  const bytes = await readFile((await file.path())!);
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  await page
    .getByRole("combobox", { name: "Export format", exact: true })
    .selectOption("PDF");
  await page.evaluate(() => {
    window.print = () => {
      document.documentElement.dataset.printRequested = "yes";
    };
  });
  await page
    .getByRole("button", { name: "Generate report", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const count = await page
    .getByRole("dialog")
    .locator(".print-table tbody tr")
    .count();
  expect(count).toBeGreaterThan(10);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Print / Save as PDF", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-print-requested",
    "yes",
  );
  await page.pdf({
    path: "artifacts/report-print.pdf",
    format: "A4",
    printBackground: true,
  });
});
test("workflow editor tests both condition branches against shared records", async ({
  page,
}) => {
  await ready(page, "/workflows");
  await page
    .getByRole("button", { name: "Create workflow", exact: true })
    .click();
  const modal = page.getByRole("dialog");
  await modal
    .getByLabel("Workflow name", { exact: false })
    .fill("Browser branch workflow");
  await modal
    .locator(".condition-node select")
    .first()
    .selectOption("Case priority");
  await modal.locator(".condition-node select").last().selectOption("High");
  await modal
    .locator(".workflow-branch.yes select")
    .first()
    .selectOption("Create action item");
  await modal
    .locator(".workflow-branch.yes input")
    .fill("Browser high-priority follow-through");
  await modal
    .getByRole("button", { name: "Save workflow", exact: true })
    .click();
  await page
    .getByRole("textbox", {
      name: "Search workflows and triggers…",
      exact: true,
    })
    .fill("Browser branch workflow");
  await page
    .locator("tbody")
    .getByRole("button", { name: "Test", exact: true })
    .click();
  const testModal = page.getByRole("dialog");
  const value = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("casetrack.demo.v1")!);
    return s.cases.find(
      (c: { priority: string; status: string }) =>
        c.priority === "High" && !["Resolved", "Closed"].includes(c.status),
    ).id;
  });
  await testModal
    .getByRole("combobox", { name: "Sample case", exact: true })
    .selectOption(value);
  await testModal
    .getByRole("button", { name: "Run Test", exact: true })
    .click();
  await expect(testModal.locator(".record-card")).toContainText("Success");
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("casetrack.demo.v1")!).actions.some(
      (a: { title: string }) =>
        a.title === "Browser high-priority follow-through",
    ),
  );
  expect(saved).toBe(true);
  const lowCase = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("casetrack.demo.v1")!).cases.find(
        (c: { priority: string }) => c.priority === "Low",
      ).id,
  );
  await testModal
    .getByRole("combobox", { name: "Sample case", exact: true })
    .selectOption(lowCase);
  await testModal
    .getByRole("button", { name: "Run Test", exact: true })
    .click();
  await expect(testModal.locator(".record-card")).toContainText("Skipped");
});
