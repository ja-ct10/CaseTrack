import { expect, test, type Page } from "@playwright/test";
import { makeSeed } from "../src/lib/seed";
import type { AppState } from "../src/lib/types";

const storageKey = "casetrack.demo.v1";
const prompt = (page: Page, name: string) =>
  page.getByRole("alertdialog", { name, exact: true });
const discard = (page: Page) => prompt(page, "Discard unsaved changes?");
const decision = (page: Page, name: string, label: string) =>
  prompt(page, name).getByRole("button", { name: label, exact: true });
const saved = (page: Page) =>
  page.evaluate(
    (key): AppState => JSON.parse(localStorage.getItem(key)!),
    storageKey,
  );

async function seed(page: Page, state = makeSeed()) {
  await page.addInitScript(
    ({ key, data }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(data));
    },
    { key: storageKey, data: state },
  );
}

test("workflow deletion traps focus, handles storage failure, and preserves history on retry", async ({
  page,
}) => {
  const state = makeSeed();
  const workflow = state.workflows[0];
  const execution = {
    id: "confirmation-history",
    workflowId: workflow.id,
    caseId: state.cases[0].id,
    at: state.seededAt,
    trigger: workflow.trigger,
    result: "Success" as const,
    details: "Existing execution to retain",
    key: "confirmation-history",
    simulated: true,
  };
  state.executions.push(execution);
  await seed(page, state);
  await page.goto("/workflows");
  const remove = page.getByRole("button", {
    name: "Delete " + workflow.name,
    exact: true,
  });
  const dialog = prompt(page, "Delete workflow?");
  const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
  const confirm = dialog.getByRole("button", {
    name: "Delete workflow",
    exact: true,
  });
  await remove.click();
  await expect(dialog).toHaveAccessibleDescription(
    new RegExp(workflow.name + ".*execution history"),
  );
  await expect(dialog.locator(".confirmation-icon")).toHaveAttribute(
    "data-tone",
    "destructive",
  );
  await expect(confirm).toHaveAttribute("data-variant", "destructive-solid");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.mouse.click(2, 2);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(remove).toBeFocused();
  expect((await saved(page)).workflows).toContainEqual(workflow);

  await page.evaluate((key) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key && document.body.dataset.blockDemoWrite)
        throw new DOMException("Browser storage is full", "QuotaExceededError");
      write.call(this, name, value);
    };
    document.body.dataset.blockDemoWrite = "true";
  }, storageKey);
  await remove.click();
  await confirm.click();
  await expect(dialog.getByRole("alert")).toHaveText(
    /changes could not be saved/i,
  );
  expect((await saved(page)).workflows).toContainEqual(workflow);
  await page.evaluate(() => delete document.body.dataset.blockDemoWrite);
  await confirm.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(dialog).toBeHidden();
  const after = await saved(page);
  expect(after.workflows.some((w) => w.id === workflow.id)).toBe(false);
  expect(after.executions).toContainEqual(execution);
  expect(
    after.audit.filter((entry) => entry.text === "workflow · delete"),
  ).toHaveLength(1);
});

test("the reset dialog fits mobile, tablet, and desktop in both themes", async ({
  page,
}) => {
  await page.goto("/settings");
  for (const theme of ["light", "dark"]) {
    await page.setViewportSize({ width: 1366, height: 768 });
    if (theme === "dark")
      await page.getByRole("button", { name: "Switch to dark mode" }).click();
    for (const width of [320, 768, 1366]) {
      await page.setViewportSize({ width, height: 690 });
      await page
        .getByRole("button", { name: "Reset demo data", exact: true })
        .click();
      const dialog = prompt(page, "Reset all demo data?");
      await expect(dialog).toBeVisible();
      const bounds = (await dialog.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(15);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 15);
      expect(Math.abs(bounds.x + bounds.width / 2 - width / 2)).toBeLessThan(2);
      expect(Math.abs(bounds.y + bounds.height / 2 - 345)).toBeLessThan(2);
      expect(bounds.width).toBeLessThanOrEqual(420);
      expect(
        await dialog.evaluate(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      ).toBe(true);
      const cancel = dialog.getByRole("button", { name: "Cancel" });
      const action = dialog.getByRole("button", { name: "Reset data" });
      expect((await cancel.boundingBox())!.x).toBeLessThan(
        (await action.boundingBox())!.x,
      );
      await expect(action).toHaveCSS("color", "rgb(255, 255, 255)");
      await cancel.click();
    }
  }
});

test("recovery reset keeps unreadable data until reset is confirmed", async ({
  page,
}) => {
  const unreadable = "{incomplete demo data";
  await page.addInitScript(
    ({ key, unreadable }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, unreadable);
    },
    { key: storageKey, unreadable },
  );
  await page.goto("/");
  const reset = page.getByRole("button", {
    name: "Reset demo data",
    exact: true,
  });
  await reset.click();
  await expect(
    prompt(page, "Reset all demo data?"),
  ).toHaveAccessibleDescription(/download a backup/i);
  await decision(page, "Reset all demo data?", "Cancel").click();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), storageKey),
  ).toBe(unreadable);
  await reset.click();
  await decision(page, "Reset all demo data?", "Reset data").click();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  expect((await saved(page)).cases).toHaveLength(360);
});

test("retrying a partially failed CSV import does not import successful rows twice", async ({
  page,
}) => {
  await page.goto("/cases");
  await page.getByRole("button", { name: "Create case", exact: true }).click();
  await page.getByRole("menuitem", { name: "Import CSV", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "Review CSV import" });
  const pendingFile = page.waitForEvent("filechooser");
  await preview
    .getByRole("button", { name: "Choose CSV", exact: true })
    .click();
  const names = ["Imported on first attempt", "CSV row to retry"];
  await (
    await pendingFile
  ).setFiles({
    name: "confirmation-cases.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "Subject,Description,First Name,Last Name,Email,Phone,Category,Priority,Source,Department",
        ...names.map(
          (name) =>
            `${name},Please review this fictional billing concern,Ari,Mercado,csv@example.com,09170009999,Billing Concern,Medium,Email,Billing Resolution`,
        ),
      ].join("\n"),
    ),
  });
  await expect(preview).toContainText("2 valid");
  await page.evaluate(
    ({ key, subject }) => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (
          name === key &&
          document.body.dataset.blockCsvRetry &&
          value.includes(subject)
        )
          throw new DOMException(
            "Browser storage is full",
            "QuotaExceededError",
          );
        write.call(this, name, value);
      };
      document.body.dataset.blockCsvRetry = "true";
    },
    { key: storageKey, subject: names[1] },
  );
  await preview
    .getByRole("button", { name: "Import valid rows", exact: true })
    .click();
  const importCases = decision(page, "Import cases?", "Import cases");
  await importCases.click();
  await expect(prompt(page, "Import cases?").getByRole("alert")).toContainText(
    "1 row could not be imported.",
  );
  expect(
    (await saved(page)).cases
      .filter((record) => names.includes(record.subject))
      .map(({ subject }) => subject),
  ).toEqual([names[0]]);
  await page.evaluate(() => delete document.body.dataset.blockCsvRetry);
  await importCases.click();
  await expect(preview).toBeHidden();
  expect(
    (await saved(page)).cases
      .filter((record) => names.includes(record.subject))
      .map(({ subject }) => subject)
      .sort(),
  ).toEqual(names.sort());
});

test("search, notifications, and role switching keep a builder draft until discard", async ({
  page,
}) => {
  const state = makeSeed();
  state.notices.push({
    id: "draft-notice",
    userId: state.currentUserId,
    title: "Report ready for review",
    text: "Open the report workspace.",
    module: "reports",
    at: state.seededAt,
    read: false,
    category: "Reports",
  });
  await seed(page, state);
  await page.goto("/workflows/new");
  const workflowName = page.getByLabel("Workflow name");
  await workflowName.fill("Keep this workflow draft");
  const keepEditing = discard(page).getByRole("button", {
    name: "Keep editing",
  });

  await page.getByRole("button", { name: "Search anything…" }).click();
  const search = page.getByLabel("Global search");
  await search.fill("Cases");
  await page.getByRole("button", { name: "Cases", exact: true }).click();
  await keepEditing.click();
  await expect(search).toHaveValue("Cases");
  await page.keyboard.press("Escape");
  await expect(workflowName).toHaveValue("Keep this workflow draft");

  await page.locator(".profile-trigger").click();
  await page
    .getByRole("menuitem")
    .filter({ hasText: "CCR Supervisor" })
    .click();
  await keepEditing.click();
  expect((await saved(page)).currentUserId).toBe(state.currentUserId);
  await expect(workflowName).toHaveValue("Keep this workflow draft");

  await page
    .getByRole("button", { name: /^Notifications, \d+ unread$/ })
    .click();
  const notice = page.getByRole("button", { name: /Report ready for review/ });
  await notice.click();
  await keepEditing.click();
  await expect(notice).toBeVisible();
  expect(
    (await saved(page)).notices.find(({ id }) => id === "draft-notice")?.read,
  ).toBe(false);
  await notice.click();
  await discard(page).getByRole("button", { name: "Discard changes" }).click();
  await expect(page).toHaveURL("/reports");
  await expect(
    page.getByRole("heading", { name: "Reports & Analytics" }),
  ).toBeVisible();
  expect(
    (await saved(page)).notices.find(({ id }) => id === "draft-notice")?.read,
  ).toBe(true);
});

test("unsaved inline settings survive cancelled navigation and invoke native unload protection", async ({
  page,
}) => {
  await page.goto("/settings");
  const organization = page.getByLabel("Organization / department name");
  const original = await organization.inputValue();
  await organization.click();
  await organization.fill("Unsaved workspace name");
  const dashboard = page.getByRole("link", { name: "Dashboard", exact: true });
  await dashboard.click();
  await expect(discard(page)).toHaveAccessibleDescription(/workspace settings/);
  await page.keyboard.press("Escape");
  await expect(organization).toHaveValue("Unsaved workspace name");

  const nativePrompt = page.waitForEvent("dialog");
  await page.evaluate(() => setTimeout(() => location.reload(), 0));
  const unload = await nativePrompt;
  expect(unload.type()).toBe("beforeunload");
  await unload.dismiss();
  await expect(organization).toHaveValue("Unsaved workspace name");
  await dashboard.click();
  await discard(page).getByRole("button", { name: "Discard changes" }).click();
  await expect(page).toHaveURL("/dashboard");
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(organization).toHaveValue(original);
});

test("a select-only case edit is guarded above both open case dialogs", async ({
  page,
}) => {
  const state = makeSeed();
  const record = state.cases[0];
  const newPriority = record.priority === "Critical" ? "High" : "Critical";
  await seed(page, state);
  await page.goto("/cases");
  await page.getByRole("button", { name: record.id, exact: true }).click();
  const detail = page.getByRole("dialog", { name: record.id, exact: true });
  const form = page.getByRole("dialog", { name: "Edit case", exact: true });
  await detail.getByRole("tab", { name: "Activity", exact: true }).click();
  const note = detail.getByLabel("Internal note");
  await note.fill("Keep this note when opening the same case.");
  await page.keyboard.press("Control+k");
  await page.getByLabel("Global search").fill(record.id);
  await page.getByRole("button", { name: new RegExp(record.id) }).click();
  await expect(discard(page)).toBeHidden();
  await expect(note).toHaveValue("Keep this note when opening the same case.");
  await note.clear();
  await detail.getByRole("tab", { name: "Overview", exact: true }).click();
  await detail.getByRole("button", { name: "Edit case", exact: true }).click();
  const field = form.getByLabel("Priority");
  await field.selectOption(newPriority);
  const cancelForm = form.getByRole("button", { name: "Cancel", exact: true });
  await cancelForm.click();
  await expect(discard(page)).toHaveAccessibleDescription(
    new RegExp(record.id),
  );
  await expect(page.getByRole("alertdialog")).toHaveCount(1);
  await expect(
    discard(page).getByRole("button", { name: "Keep editing" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(field).toHaveValue(newPriority);
  await expect(cancelForm).toBeFocused();
  await form.getByRole("button", { name: "Close", exact: true }).click();
  await discard(page).getByRole("button", { name: "Discard changes" }).click();
  await expect(form).toBeHidden();
  await expect(detail).toBeVisible();
  expect(
    (await saved(page)).cases.find(({ id }) => id === record.id)?.priority,
  ).toBe(record.priority);
});

test("schedule activation and user deactivation use action-specific decisions", async ({
  page,
}) => {
  const state = makeSeed();
  const schedule = state.schedules.find((entry) => entry.active)!;
  const employee = state.employees.find(
    (entry) => entry.role === "CCR Agent" && entry.active,
  )!;
  await seed(page, state);
  await page.goto("/reports?tab=Report+Schedules");
  const row = page.getByRole("row").filter({ hasText: schedule.name });
  await row.getByRole("button", { name: "Pause", exact: true }).click();
  const pause = prompt(page, "Pause report schedule?");
  await expect(pause.locator(".confirmation-icon")).toHaveAttribute(
    "data-tone",
    "warning",
  );
  await expect(pause).toContainText(schedule.name);
  await pause
    .getByRole("button", { name: "Pause report schedule", exact: true })
    .click();
  await expect(row.getByText("Paused", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Activate", exact: true }).click();
  await expect(
    prompt(page, "Activate report schedule?").locator(".confirmation-icon"),
  ).toHaveAttribute("data-tone", "standard");
  await decision(
    page,
    "Activate report schedule?",
    "Activate report schedule",
  ).click();
  await expect(row.getByText("Active", { exact: true })).toBeVisible();

  await page
    .getByRole("link", { name: "User Management", exact: true })
    .click();
  await page
    .getByRole("row")
    .filter({ hasText: employee.email })
    .getByRole("button", { name: "Edit user", exact: true })
    .click();
  const edit = page.getByRole("dialog", {
    name: "Edit " + employee.name,
    exact: true,
  });
  await edit.getByLabel("Account active").uncheck();
  await edit.getByRole("button", { name: "Save user", exact: true }).click();
  await expect(prompt(page, "Deactivate user?")).toContainText(employee.name);
  await decision(page, "Deactivate user?", "Cancel").click();
  await expect(edit.getByLabel("Account active")).not.toBeChecked();
  expect(
    (await saved(page)).employees.find(({ id }) => id === employee.id)?.active,
  ).toBe(true);
  await edit.getByRole("button", { name: "Save user", exact: true }).click();
  await decision(page, "Deactivate user?", "Deactivate user").click();
  await expect(edit).toBeHidden();
  expect(
    (await saved(page)).employees.find(({ id }) => id === employee.id)?.active,
  ).toBe(false);
});

test("team reassignment and overdue escalation preserve their staged inputs on cancellation", async ({
  page,
}) => {
  const state = makeSeed();
  state.workflows = [];
  const record = state.cases.find((entry) => entry.status === "In Progress")!;
  record.dueAt = new Date(Date.now() - 86_400_000).toISOString();
  const assignee = state.employees.find(
    (entry) =>
      entry.active && entry.role === "CCR Agent" && entry.id !== record.agentId,
  )!;
  await seed(page, state);
  await page.goto("/team");
  await page
    .getByRole("button", { name: "Reassign case", exact: true })
    .click();
  const preview = page.getByRole("dialog", {
    name: "Preview case reassignment",
  });
  await preview.getByLabel("Active case").selectOption(record.id);
  await preview.getByLabel("Destination agent").selectOption(assignee.id);
  const review = preview.getByRole("button", { name: "Review assignment" });
  await review.click();
  await expect(prompt(page, "Assign case?")).toHaveAccessibleDescription(
    new RegExp(record.id + ".*" + assignee.name),
  );
  await decision(page, "Assign case?", "Cancel").click();
  await expect(preview.getByLabel("Destination agent")).toHaveValue(
    assignee.id,
  );
  expect(
    (await saved(page)).cases.find(({ id }) => id === record.id)?.agentId,
  ).toBe(record.agentId);
  await review.click();
  await decision(page, "Assign case?", "Assign case").click();
  await expect(preview).toBeHidden();
  expect(
    (await saved(page)).cases.find(({ id }) => id === record.id)?.agentId,
  ).toBe(assignee.id);

  await page.getByRole("link", { name: /^Action Center/ }).click();
  const search = page.getByRole("textbox", {
    name: "Search actions and cases…",
  });
  await search.fill(record.id);
  const row = page.getByRole("row").filter({ hasText: record.id });
  const escalate = row.getByRole("button", { name: "Escalate", exact: true });
  await escalate.click();
  await decision(page, "Escalate case?", "Cancel").click();
  expect(
    (await saved(page)).actions.some(
      (action) => action.caseId === record.id && action.type === "Escalation",
    ),
  ).toBe(false);
  await escalate.click();
  await decision(page, "Escalate case?", "Escalate case").click();
  await expect(escalate).toBeDisabled();
  expect(
    (await saved(page)).actions.some(
      (action) =>
        action.caseId === record.id &&
        action.type === "Escalation" &&
        action.agentId === assignee.id,
    ),
  ).toBe(true);
});
