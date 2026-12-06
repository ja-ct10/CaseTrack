import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import Papa from "papaparse";
import { makeSeed } from "../src/lib/seed";

const fixedNow = new Date("2026-12-07T01:00:00Z");
const trigger = (page: Page) =>
  page.getByRole("button", { name: "Filters", exact: true });
const inlinePanel = (page: Page) =>
  page.getByRole("complementary", { name: "Filter by" });

test("case filters, search, pagination, Kanban and CSV share matching rows", async ({
  page,
}) => {
  const state = makeSeed(fixedNow.getTime());
  state.cases = state.cases.slice(0, 15);
  const ids = new Set(state.cases.map((record) => record.id));
  state.actions = state.actions.filter((action) => ids.has(action.caseId));
  state.endorsements = state.endorsements.filter((row) => ids.has(row.caseId));
  state.cases.forEach((record, index) => {
    record.subject =
      index === 14 ? "Text search decoy" : "Panel filter fixture";
    record.status =
      index === 12 ? "Closed" : index < 8 ? "Assigned" : "Pending";
    record.priority = index === 13 ? "Low" : "High";
    record.agentId = index < 2 ? "" : "u3";
    record.receivedAt =
      index < 8 ? "2026-12-06T16:00:00.000Z" : "2026-12-06T15:59:59.999Z";
    record.dueAt =
      index < 2 ? "2026-12-06T16:00:00.000Z" : "2026-12-08T01:00:00.000Z";
  });
  await page.clock.setFixedTime(fixedNow);
  await page.addInitScript((initial) => {
    localStorage.setItem("casetrack.demo.v1", JSON.stringify(initial));
  }, state);
  await page.goto("/cases");

  const search = page.getByRole("textbox", {
    name: "Search cases, customers, agents…",
  });
  const panel = inlinePanel(page);
  const count = panel.getByRole("status");
  const filterSearch = panel.getByRole("textbox", { name: "Search filters" });
  const option = (name: string) =>
    panel.getByRole("checkbox", { name, exact: true });
  await expect(trigger(page)).toHaveCount(1);
  await expect(page.getByLabel("Case status", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Case department", { exact: true })).toHaveCount(
    0,
  );
  await trigger(page).click();
  await expect(count).toHaveText("15 matching cases");
  await filterSearch.fill("does not exist");
  await expect(panel.getByText("No filters found.")).toBeVisible();
  await filterSearch.fill("High");
  await expect(option("High")).toBeVisible();
  await expect(option("Low")).toHaveCount(0);
  await expect(search).toHaveValue("");
  await expect(count).toHaveText("15 matching cases");
  await option("High").check();
  await expect(count).toHaveText("14 matching cases");
  await trigger(page).click();
  await expect(panel).toHaveCount(0);
  await expect(trigger(page)).toHaveAccessibleDescription("1 active filter");
  await trigger(page).click();
  await expect(option("High")).toBeChecked();
  await filterSearch.clear();
  await option("Assigned").check();
  await option("Pending").check();
  await expect(trigger(page)).toHaveAccessibleDescription("2 active filters");
  await expect(count).toHaveText("13 matching cases");

  await search.fill("Panel filter fixture");
  await expect(count).toHaveText("12 matching cases");
  const caseSort = page.getByRole("button", { name: /^Case ID/ });
  await caseSort.click();
  await caseSort.click();
  const expectedIds = state.cases
    .slice(0, 12)
    .map((record) => record.id)
    .sort()
    .reverse();
  await expect(page.locator("tbody .case-id").first()).toHaveText(
    expectedIds[0],
  );
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const downloaded = await download;
  const csv = await readFile((await downloaded.path())!, "utf8");
  expect(
    Papa.parse<{ "Case ID": string }>(csv, { header: true }).data.map(
      (row) => row["Case ID"],
    ),
  ).toEqual(expectedIds);

  const columns = page.getByRole("button", { name: "Columns", exact: true });
  await columns.click();
  await page
    .getByRole("menuitemcheckbox", { name: "Department", exact: true })
    .click();
  await expect(
    page.getByRole("columnheader", { name: /^Department/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Kanban view" }).click();
  await expect(search).toHaveCount(1);
  await expect(search).toHaveValue("Panel filter fixture");
  await expect(page.locator(".kanban-card .case-id")).toHaveCount(12);
  await expect(count).toHaveText("12 matching cases");
  const kanbanDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const kanbanFile = await kanbanDownload;
  expect(await readFile((await kanbanFile.path())!, "utf8")).toBe(csv);
  await page.getByRole("button", { name: "Table view" }).click();
  await expect(
    page.getByRole("columnheader", { name: /^Department/ }),
  ).toBeVisible();
  await expect(caseSort).toContainText("↓");

  const received = panel.getByRole("combobox", { name: "Case received date" });
  await received.selectOption({ label: "Yesterday" });
  await expect(count).toHaveText("4 matching cases");
  await expect(page.getByRole("button", { name: "Next page" })).toHaveCount(0);
  await received.selectOption({ label: "Custom date range" });
  await panel.getByLabel("Received from").fill("2026-12-07");
  await expect(count).toHaveText("12 matching cases");
  await panel.getByLabel("Received through").fill("2026-12-06");
  await expect(panel.getByRole("alert")).toContainText("Choose an end date");
  await panel.getByLabel("Received through").fill("2026-12-07");
  await expect(count).toHaveText("8 matching cases");
  await option("Assigned").uncheck();
  await expect(count).toHaveText("0 matching cases");
  await panel.getByRole("button", { name: "Clear filters" }).click();
  await expect(received).toHaveValue("any");
  await expect(search).toHaveValue("Panel filter fixture");
  await expect(count).toHaveText("14 matching cases");

  for (const [name, total] of [
    ["Active", 14],
    ["Overdue", 2],
    ["Unassigned", 2],
    ["All cases", 15],
  ] as const) {
    const tab = page.getByRole("button", { name: new RegExp("^" + name) });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-pressed", "true");
    await expect(count).toHaveText(`${total} matching cases`);
  }
});

test("the filter panel stays aligned on wide screens and uses a mobile sheet", async ({
  page,
}) => {
  await page.goto("/cases");
  const panel = inlinePanel(page);
  const results = page.locator(".cases-results-panel");
  await expect(results).toBeVisible();
  const closed = (await results.boundingBox())!;
  await trigger(page).click();
  await page.getByRole("heading", { name: "Cases", exact: true }).hover();
  await expect(trigger(page)).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(trigger(page)).toHaveCSS("background-color", "rgb(40, 88, 219)");
  for (const width of [1366, 900]) {
    await page.setViewportSize({ width, height: 768 });
    for (let toggle = 0; toggle < 2; toggle++) {
      const filters = (await panel.boundingBox())!;
      const table = (await results.boundingBox())!;
      expect(filters.width).toBe(264);
      expect(filters.y).toBeCloseTo(table.y, 0);
      expect(filters.x + filters.width).toBeLessThan(table.x);
      expect(filters.y + filters.height).toBeLessThanOrEqual(768);
      if (width === 1366 && toggle === 0) {
        expect(table.y).toBeCloseTo(closed.y, 0);
        expect(table.width).toBeLessThan(closed.width);
      }
      if (width === 1366) {
        await page.getByRole("button", { name: "Collapse sidebar" }).click();
      }
    }
  }
  await panel.getByText("Assigned agent", { exact: true }).click();
  const footer = panel.getByRole("button", { name: "Clear filters" });
  const footerTop = (await footer.boundingBox())!.y;
  const options = panel.locator(".filter-panel-options");
  await expect
    .poll(() =>
      options.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
        return element.scrollTop;
      }),
    )
    .toBeGreaterThan(0);
  expect((await footer.boundingBox())!.y).toBeCloseTo(footerTop, 0);

  await panel.getByRole("textbox", { name: "Search filters" }).fill("Pending");
  await panel.getByRole("checkbox", { name: "Pending", exact: true }).check();
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(panel).toHaveCSS("background-color", "rgb(24, 34, 49)");
  for (const width of [768, 320]) {
    await page.setViewportSize({ width, height: 680 });
    const sheet = page.getByRole("dialog", { name: "Filter by" });
    await expect(panel).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(
      sheet.getByRole("checkbox", { name: "Pending", exact: true }),
    ).toBeChecked();
    await expect(
      sheet.getByRole("button", { name: "Clear filters" }),
    ).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
      )
      .toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(trigger(page)).toBeFocused();
    await trigger(page).click();
  }
  const sheet = page.getByRole("dialog", { name: "Filter by" });
  await sheet.getByRole("button", { name: "Close filters" }).click();
  await expect(sheet).toBeHidden();
  await expect(trigger(page)).toBeFocused();
  await page.setViewportSize({ width: 1366, height: 768 });
  expect((await results.boundingBox())!.width).toBeCloseTo(closed.width, 0);
});

test("panel counts and export follow the signed-in role's case visibility", async ({
  page,
}) => {
  const state = makeSeed(fixedNow.getTime());
  state.currentUserId = "u3";
  await page.addInitScript((initial) => {
    if (!localStorage.getItem("casetrack.demo.v1")) {
      localStorage.setItem("casetrack.demo.v1", JSON.stringify(initial));
    }
  }, state);
  await page.goto("/cases");
  await trigger(page).click();
  const panel = inlinePanel(page);
  const count = panel.getByRole("status");
  const assigned = state.cases
    .filter((record) => record.agentId === "u3")
    .map((record) => record.id)
    .sort();
  await expect(count).toHaveText(`${assigned.length} matching cases`);
  await panel
    .getByRole("textbox", { name: "Search filters" })
    .fill("Isabel Cruz");
  await panel.getByRole("checkbox", { name: "Isabel Cruz" }).check();
  await expect(count).toHaveText("0 matching cases");
  await panel.getByRole("button", { name: "Clear filters" }).click();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const file = await download;
  const csv = await readFile((await file.path())!, "utf8");
  const rows = Papa.parse<{ "Case ID": string }>(csv, { header: true }).data;
  expect(rows.map((row) => row["Case ID"]).sort()).toEqual(assigned);

  await page.locator(".profile-trigger").click();
  await page
    .getByRole("menuitem")
    .filter({ hasText: "Partner Office Staff" })
    .click();
  await trigger(page).click();
  const endorsed = new Set(
    state.endorsements
      .filter((row) => row.officeId === "o1")
      .map((row) => row.caseId),
  );
  await expect(count).toHaveText(`${endorsed.size} matching cases`);
  await expect(
    page.getByRole("button", { name: "Export", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("checkbox", { name: "Select all visible rows" }),
  ).toHaveCount(0);
});
