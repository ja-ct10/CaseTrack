import { expect, test, type Page } from "@playwright/test";
import { makeSeed } from "../src/lib/seed";
import type { Status } from "../src/lib/types";

const fixedNow = new Date("2026-12-07T01:00:00Z");
const card = (page: Page, id: string) =>
  page.locator(".kanban-card").filter({
    has: page.getByRole("button", { name: id, exact: true }),
  });
const move = (page: Page, id: string) =>
  page.getByRole("combobox", { name: "Move " + id, exact: true });
const view = (page: Page, name: "Kanban" | "Table") =>
  page.getByRole("button", { name: name + " view", exact: true }).click();
const column = (page: Page, status: Status) =>
  page.locator(".kanban-column").filter({
    has: page
      .locator("h3")
      .filter({ hasText: new RegExp(`^${status}\\s*\\d+$`) }),
  });

async function expectOrder(page: Page, status: Status, ids: string[]) {
  const group = column(page, status);
  await expect(group.locator(".case-id")).toHaveText(ids);
  await expect(group.locator("h3 b")).toHaveText(String(ids.length));
}

function fixture(...statuses: Status[]) {
  const state = makeSeed(fixedNow.getTime());
  state.cases = state.cases.slice(0, statuses.length).map((record, index) => ({
    ...record,
    status: statuses[index],
    agentId: statuses[index] === "New" ? "" : record.agentId,
    receivedAt: `2026-12-06T01:00:0${index + 1}.000Z`,
    dueAt: "2026-12-08T01:00:00.000Z",
  }));
  state.events = [];
  state.actions = [];
  state.endorsements = [];
  state.workflows = [];
  return state;
}

async function goToCases(page: Page, initial: ReturnType<typeof fixture>) {
  await page.clock.setFixedTime(fixedNow);
  await page.addInitScript((state) => {
    if (!localStorage.getItem("casetrack.demo.v1")) {
      localStorage.setItem("casetrack.demo.v1", JSON.stringify(state));
    }
  }, initial);
  await page.goto("/cases");
}

test("Kanban orders drops, dropdown moves and confirmed case details moves at the top", async ({
  page,
}) => {
  const state = fixture(
    "In Progress",
    "In Progress",
    "In Progress",
    "Pending",
    "Pending",
    "New",
  );
  const [first, second, third, older, newer, unassigned] = state.cases;
  await goToCases(page, state);
  await view(page, "Kanban");
  await expectOrder(page, "Pending", [newer.id, older.id]);

  await card(page, first.id).dragTo(card(page, older.id), {
    targetPosition: { x: 12, y: 60 },
  });
  await expectOrder(page, "Pending", [first.id, newer.id, older.id]);
  await move(page, second.id).selectOption("Pending");
  await expectOrder(page, "Pending", [second.id, first.id, newer.id, older.id]);

  await move(page, unassigned.id).selectOption("Assigned");
  await expect(page.getByText("Assign an agent first.")).toBeVisible();
  await expectOrder(page, "New", [unassigned.id]);
  await move(page, third.id).selectOption("Resolved");
  const detail = page.getByRole("dialog", { name: third.id, exact: true });
  await expect(detail).toBeVisible();
  await detail.getByRole("tab", { name: "Resolution" }).click();
  await detail.getByRole("button", { name: "Close", exact: true }).click();
  await expectOrder(page, "In Progress", [third.id]);
  await expectOrder(page, "Resolved", []);

  await card(page, third.id).getByRole("button", { name: third.id }).click();
  const startMove = async () => {
    await detail
      .locator(".panel")
      .filter({ hasText: "Move case forward" })
      .getByRole("combobox")
      .selectOption("Pending");
    await detail.getByRole("button", { name: "Update status" }).click();
  };
  const confirm = page.getByRole("alertdialog", {
    name: "Update case status?",
  });
  await startMove();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(detail.locator(".case-detail-head .badge").first()).toHaveText(
    "In Progress",
  );
  await startMove();
  await confirm.getByRole("button", { name: "Move to pending" }).click();
  await detail.getByRole("button", { name: "Close", exact: true }).click();
  const expected = [third.id, second.id, first.id, newer.id, older.id];
  await expectOrder(page, "Pending", expected);

  await view(page, "Table");
  await expect(page.getByRole("table").locator(".case-id")).toHaveText(
    state.cases.map(({ id }) => id),
  );
  await view(page, "Kanban");
  await expectOrder(page, "Pending", expected);
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await page.getByRole("link", { name: "Cases", exact: true }).click();
  await view(page, "Kanban");
  await expectOrder(page, "Pending", expected);
  await page.reload();
  await view(page, "Kanban");
  await expectOrder(page, "Pending", expected);
});

test("confirmed bulk changes appear above existing cards when switching back to Kanban", async ({
  page,
}) => {
  const state = fixture("In Progress", "In Progress", "Pending");
  const [first, second, existing] = state.cases;
  await goToCases(page, state);
  const select = (id: string) =>
    page.getByRole("checkbox", { name: "Select " + id, exact: true });
  const bulk = page.getByRole("group", { name: "Bulk case actions" });
  const apply = bulk.getByRole("button", { name: "Apply" });
  const confirm = page.getByRole("alertdialog", { name: "Apply bulk update?" });
  await select(first.id).check();
  await select(existing.id).check();
  await bulk
    .getByRole("combobox", { name: "Bulk status" })
    .selectOption("Pending");
  await apply.click();
  await confirm.getByRole("button", { name: "Apply update" }).click();
  await expect(confirm.getByRole("alert")).toHaveText(
    "Cannot move Pending to Pending.",
  );
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await view(page, "Kanban");
  await expectOrder(page, "Pending", [existing.id]);

  await view(page, "Table");
  await select(first.id).check();
  await select(second.id).check();
  await bulk
    .getByRole("combobox", { name: "Bulk status" })
    .selectOption("Pending");
  await apply.click();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(select(first.id)).toBeChecked();
  await apply.click();
  await confirm.getByRole("button", { name: "Apply update" }).click();
  await view(page, "Kanban");
  await expectOrder(page, "Pending", [second.id, first.id, existing.id]);
});

test("Kanban closes and reopens a case only after confirmation", async ({
  page,
}) => {
  const state = fixture("Resolved");
  const [record] = state.cases;
  await goToCases(page, state);
  await view(page, "Kanban");
  const close = page.getByRole("alertdialog", { name: "Close case?" });
  await move(page, record.id).selectOption("Closed");
  await expect(close).toHaveAccessibleDescription(/pending action items/);
  await close.getByRole("button", { name: "Cancel", exact: true }).click();
  await expectOrder(page, "Resolved", [record.id]);
  await move(page, record.id).selectOption("Closed");
  await close.getByRole("button", { name: "Close case", exact: true }).click();
  await expectOrder(page, "Closed", [record.id]);
  await move(page, record.id).selectOption("Reopened");
  await page
    .getByRole("alertdialog", { name: "Reopen case?" })
    .getByRole("button", { name: "Reopen case", exact: true })
    .click();
  await expectOrder(page, "Reopened", [record.id]);
});

test("event-driven workflow moves update Kanban and unrelated edits preserve received-date order", async ({
  page,
}) => {
  const state = fixture("In Progress", "Pending", "New", "New");
  const [automated, existing, older, newer] = state.cases;
  const [template] = makeSeed(fixedNow.getTime()).workflows;
  state.workflows = [
    {
      ...template,
      trigger: "Case priority changed",
      field: "Case status",
      operator: "eq",
      value: "In Progress",
      yes: [{ type: "Update case status", value: "Pending" }],
    },
  ];
  await goToCases(page, state);
  await view(page, "Kanban");
  const openEdit = async (id: string) => {
    await card(page, id).getByRole("button", { name: id }).click();
    await page.getByRole("button", { name: "Edit case" }).click();
    return page.getByRole("dialog", { name: "Edit case" });
  };
  const save = async (id: string) => {
    await page.getByRole("button", { name: "Save changes" }).click();
    await page
      .getByRole("dialog", { name: id, exact: true })
      .getByRole("button", { name: "Close", exact: true })
      .click();
  };

  await expectOrder(page, "New", [newer.id, older.id]);
  const ordinaryEdit = await openEdit(newer.id);
  await ordinaryEdit.getByLabel(/Case subject/).fill("Corrected subject");
  await save(newer.id);
  await expectOrder(page, "New", [newer.id, older.id]);

  const dateEdit = await openEdit(older.id);
  await dateEdit.getByLabel(/^Date received/).fill("2026-12-06T10:00");
  await save(older.id);
  await expectOrder(page, "New", [older.id, newer.id]);

  const priorityEdit = await openEdit(automated.id);
  await priorityEdit
    .getByLabel(/^Priority/)
    .selectOption(automated.priority === "High" ? "Medium" : "High");
  await save(automated.id);
  await expectOrder(page, "Pending", [automated.id, existing.id]);
});
