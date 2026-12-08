import { expect, test, type Page } from "@playwright/test";
import { makeSeed } from "../src/lib/seed";
import type { AppState, Role } from "../src/lib/types";

const bulkActions = (page: Page) =>
  page.getByRole("group", { name: "Bulk case actions" });
const caseCheckboxes = (page: Page) =>
  page.getByRole("checkbox", { name: /^Select CCR-/ });
const selectPage = (page: Page) =>
  page.getByRole("checkbox", { name: "Select all visible rows" });
const selectedCount = (page: Page) => bulkActions(page).getByRole("status");

async function seedCases(page: Page, state: AppState) {
  await page.addInitScript((initial) => {
    if (!localStorage.getItem("casetrack.demo.v1")) {
      localStorage.setItem("casetrack.demo.v1", JSON.stringify(initial));
    }
  }, state);
}

async function savedCases(page: Page, ids: string[]) {
  return page.evaluate((caseIds) => {
    const { cases } = JSON.parse(
      localStorage.getItem("casetrack.demo.v1")!,
    ) as AppState;
    return cases
      .filter((record) => caseIds.includes(record.id))
      .map(({ id, status, agentId, departmentId }) => ({
        id,
        status,
        agentId,
        departmentId,
      }));
  }, ids);
}

async function switchRole(page: Page, role: Role) {
  await page.locator(".profile-trigger").click();
  await page.getByRole("menuitem").filter({ hasText: role }).click();
  await expect(page.getByRole("menu", { includeHidden: true })).toHaveCount(0);
  await expect(page.locator(".profile-trigger")).toContainText(role);
}

test("case selection tracks each page and clears with changes to the result scope", async ({
  page,
}) => {
  const state = makeSeed();
  state.cases[0].status = "Assigned";
  state.cases[0].priority = "High";
  await seedCases(page, state);
  await page.goto("/cases");
  const bar = bulkActions(page);
  const header = selectPage(page);
  const rows = caseCheckboxes(page);
  const table = page.getByRole("table");

  await expect(header).not.toBeChecked();
  await expect(header).toHaveJSProperty("indeterminate", false);
  await expect(bar).toBeHidden();
  const tableTop = (await table.boundingBox())?.y;

  await rows.nth(0).check();
  await expect(selectedCount(page)).toHaveText("1 selected");
  expect((await table.boundingBox())?.y).toBe(tableTop);
  await expect(header).toHaveJSProperty("indeterminate", true);
  await rows.nth(1).check();
  await expect(selectedCount(page)).toHaveText("2 selected");
  await rows.nth(0).uncheck();
  await expect(selectedCount(page)).toHaveText("1 selected");

  await header.check();
  await expect(header).toHaveJSProperty("indeterminate", false);
  await expect(selectedCount(page)).toHaveText("10 selected");
  const firstCase = await rows.first().getAttribute("aria-label");
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(rows.first()).not.toHaveAttribute("aria-label", firstCase!);
  await expect(header).not.toBeChecked();
  await expect(header).toHaveJSProperty("indeterminate", false);
  await rows.first().check();
  await expect(selectedCount(page)).toHaveText("11 selected");

  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(header).toBeChecked();
  await header.uncheck();
  await expect(selectedCount(page)).toHaveText("1 selected");
  await page
    .getByRole("combobox", { name: "Rows", exact: true })
    .selectOption("20");
  await expect(selectedCount(page)).toHaveText("1 selected");
  await expect(header).toHaveJSProperty("indeterminate", true);

  await bar.getByLabel("Bulk status").selectOption("Pending");
  await bar.getByLabel("Bulk assignment").selectOption({ index: 1 });
  await bar.getByRole("button", { name: "Clear selection" }).click();
  await expect(bar).toBeHidden();
  await expect(header).not.toBeChecked();
  await expect(header).toHaveJSProperty("indeterminate", false);
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await rows.first().check();
  await expect(bar.getByLabel("Bulk status")).toHaveValue("");
  await expect(bar.getByLabel("Bulk assignment")).toHaveValue("");
  await expect(bar.getByRole("button", { name: "Apply" })).toBeDisabled();
  await rows.first().uncheck();
  await expect(bar).toBeHidden();
  await rows.first().check();

  const search = page.getByRole("textbox", {
    name: "Search cases, customers, agents…",
  });
  await search.fill("Unexpected adjustment");
  await expect(bar).toBeHidden();
  await rows.first().check();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(bar).toBeHidden();
  await rows.first().check();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Filter by" });
  await panel.getByRole("checkbox", { name: "Assigned", exact: true }).check();
  await expect(bar).toBeHidden();
  await rows.first().check();
  await panel.locator("summary").getByText("Priority", { exact: true }).click();
  await panel.getByRole("checkbox", { name: "High", exact: true }).check();
  await expect(bar).toBeHidden();
  await rows.first().check();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(bar).toBeHidden();

  await rows.first().check();
  await page.getByRole("button", { name: "Kanban view" }).click();
  await expect(bar).toBeHidden();
  await expect(rows).toHaveCount(0);
  await page.getByRole("button", { name: "Table view" }).click();
  await expect(header).not.toBeChecked();
  await rows.first().check();
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(bar).toBeHidden();
});

test("confirmed status and assignment changes save and failed batches keep their selection", async ({
  page,
}) => {
  const state = makeSeed();
  const [first, second, third] = state.cases;
  first.status = "Assigned";
  second.status = "In Progress";
  third.status = "Assigned";
  const assignee = state.employees.find(
    (user) =>
      user.role === "CCR Agent" && user.active && user.id !== first.agentId,
  )!;
  await seedCases(page, state);
  await page.goto("/cases");

  const bar = bulkActions(page);
  const apply = bar.getByRole("button", { name: "Apply", exact: true });
  const dialog = page.getByRole("alertdialog", { name: "Apply bulk update?" });
  const checkbox = (id: string) =>
    page.getByRole("checkbox", { name: "Select " + id, exact: true });
  const status = bar.getByLabel("Bulk status");
  const assignment = bar.getByLabel("Bulk assignment");

  await checkbox(first.id).check();
  await checkbox(second.id).check();
  await status.selectOption("In Progress");
  await apply.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Apply update" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Cannot move In Progress to In Progress.",
  );
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(selectedCount(page)).toHaveText("2 selected");
  await expect(status).toHaveValue("In Progress");
  await expect(checkbox(first.id)).toBeChecked();
  await expect(checkbox(second.id)).toBeChecked();
  expect(
    (await savedCases(page, [first.id, second.id])).map(
      (record) => record.status,
    ),
  ).toEqual(["Assigned", "In Progress"]);

  await checkbox(second.id).uncheck();
  await checkbox(third.id).check();
  await apply.click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(selectedCount(page)).toHaveText("2 selected");
  await expect(status).toHaveValue("In Progress");
  await apply.click();
  await dialog.getByRole("button", { name: "Apply update" }).click();
  await expect(bar).toBeHidden();
  expect(
    (await savedCases(page, [first.id, third.id])).map(
      (record) => record.status,
    ),
  ).toEqual(["In Progress", "In Progress"]);

  await checkbox(first.id).check();
  await checkbox(third.id).check();
  await expect(status).toHaveValue("");
  await assignment.selectOption(assignee.id);
  await apply.click();
  await dialog.getByRole("button", { name: "Apply update" }).click();
  await expect(bar).toBeHidden();
  expect(await savedCases(page, [first.id, third.id])).toEqual(
    [first, third].map(({ id }) => ({
      id,
      status: "In Progress",
      agentId: assignee.id,
      departmentId: assignee.departmentId,
    })),
  );
});

test("the Cases table shows only the bulk operations each role can use", async ({
  page,
}) => {
  const state = makeSeed();
  state.permissions["CCR Supervisor"].cases = ["View", "Assign"];
  state.permissions.Management.cases = ["View"];
  await seedCases(page, state);
  await page.goto("/cases");

  const bar = bulkActions(page);
  const rows = caseCheckboxes(page);
  await rows.first().check();
  await expect(bar.getByLabel("Bulk status")).toBeVisible();
  await expect(bar.getByLabel("Bulk assignment")).toBeVisible();

  await switchRole(page, "CCR Supervisor");
  await expect(bar).toBeHidden();
  await rows.first().check();
  await expect(bar.getByLabel("Bulk status")).toHaveCount(0);
  await expect(bar.getByLabel("Bulk assignment")).toBeVisible();
  await bar.getByLabel("Bulk assignment").selectOption({ index: 1 });
  await bar.getByRole("button", { name: "Apply" }).click();
  await page
    .getByRole("alertdialog", { name: "Apply bulk update?" })
    .getByRole("button", { name: "Apply update" })
    .click();
  await expect(bar).toBeHidden();

  await switchRole(page, "CCR Agent");
  await rows.first().check();
  await expect(bar.getByLabel("Bulk status")).toBeVisible();
  await expect(bar.getByLabel("Bulk assignment")).toHaveCount(0);

  for (const role of ["Partner Office Staff", "Management"] as const) {
    await switchRole(page, role);
    await expect(page).toHaveURL(/\/cases$/);
    await expect(rows).toHaveCount(0);
    await expect(selectPage(page)).toHaveCount(0);
    await expect(bar).toBeHidden();
  }
});

test("the bar stays centered and leaves controls reachable across layouts and themes", async ({
  page,
}) => {
  await page.goto("/cases");
  await caseCheckboxes(page).first().check();
  const bar = bulkActions(page);
  const main = page.locator(".main-shell");
  async function expectPosition() {
    await expect(bar).toBeVisible();
    await expect
      .poll(async () => {
        const mainBox = (await main.boundingBox())!;
        const barBox = (await bar.boundingBox())!;
        const { width, height } = page.viewportSize()!;
        return Math.max(
          Math.abs(mainBox.x + mainBox.width / 2 - barBox.x - barBox.width / 2),
          Math.abs(height - barBox.y - barBox.height - 24),
          -barBox.x,
          barBox.x + barBox.width - width,
        );
      })
      .toBeLessThan(2);
  }

  await expectPosition();
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expectPosition();
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expectPosition();
  await page.getByRole("button", { name: "Columns" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  for (const width of [900, 320]) {
    await page.setViewportSize({ width, height: 680 });
    await expectPosition();
    await expect(selectedCount(page)).toHaveText("1 selected");
    const barBox = (await bar.boundingBox())!;
    for (const control of [
      selectedCount(page),
      bar.getByRole("button", { name: "Clear selection" }),
      bar.getByLabel("Bulk status"),
      bar.getByLabel("Bulk assignment"),
      bar.getByRole("button", { name: "Apply", exact: true }),
    ]) {
      const box = (await control.boundingBox())!;
      expect(
        Math.abs(box.y + box.height / 2 - barBox.y - barBox.height / 2),
      ).toBeLessThan(2);
      expect(box.x + box.width).toBeLessThanOrEqual(barBox.x + barBox.width);
    }
  }
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(bar).toBeHidden();
  await page.keyboard.press("Escape");
  await expectPosition();

  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  await expectPosition();
  const pager = page.getByRole("button", { name: "Next page" });
  await expect(pager).toBeInViewport({ ratio: 1 });
  const pagerBox = (await pager.boundingBox())!;
  const barBox = (await bar.boundingBox())!;
  expect(pagerBox.y + pagerBox.height).toBeLessThan(barBox.y);
  await pager.click();
  await expect(selectedCount(page)).toHaveText("1 selected");
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await expectPosition();
});
