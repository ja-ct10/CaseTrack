import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { makeSeed } from "../src/lib/seed";
import {
  MODULES,
  PERMISSIONS,
  ROLES,
  type AppState,
  type Role,
} from "../src/lib/types";

const STORAGE_KEY = "casetrack.demo.v1";
const PROCESS_BACKUP_KEY = `${STORAGE_KEY}.processes-backup`;

const labels: Record<string, string> = {
  dashboard: "Dashboard",
  cases: "Cases",
  actions: "Action Center",
  endorsements: "Endorsements",
  team: "Team Management",
  forecasting: "Forecasting & Capacity",
  workflows: "Workflows",
  reports: "Reports & Analytics",
  users: "User Management",
  settings: "Settings",
};
const roleModules: Record<Role, readonly string[]> = {
  Administrator: MODULES,
  "CCR Supervisor": MODULES.filter((id) => !["users", "settings"].includes(id)),
  "CCR Agent": ["dashboard", "cases", "actions", "endorsements"],
  "Partner Office Staff": ["cases", "endorsements"],
  Management: ["dashboard", "team", "forecasting", "reports"],
};
const groups = [
  { label: "Workspace", modules: ["dashboard", "cases", "actions"] },
  { label: "Operations", modules: ["endorsements", "team", "forecasting"] },
  {
    label: "Automation & Insights",
    modules: ["workflows", "reports"],
  },
  { label: "Administration", modules: ["users", "settings"] },
];

async function switchRole(page: Page, role: Role) {
  await page.locator(".profile-trigger").click();
  await page.getByRole("menuitem").filter({ hasText: role }).click();
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(page.locator(".profile-trigger")).toContainText(role);
}

async function matrix(page: Page) {
  await page
    .getByRole("tab", { name: "Permissions Matrix", exact: true })
    .click();
  await page
    .getByLabel("Permission role", { exact: true })
    .selectOption("CCR Supervisor");
}

async function savePermissions(page: Page) {
  await page
    .getByRole("button", { name: "Save permissions", exact: true })
    .click();
  await page
    .getByRole("alertdialog", { name: "Update role permissions?" })
    .getByRole("button", { name: "Update permissions", exact: true })
    .click();
}

async function grantSupervisorAdministration(page: Page) {
  await page.goto("/users");
  await matrix(page);
  for (const permission of ["View", "Manage"])
    await page
      .getByLabel("CCR Supervisor users " + permission, { exact: true })
      .check();
  await savePermissions(page);
  await switchRole(page, "CCR Supervisor");
  await matrix(page);
}

async function seed(page: Page, state: AppState) {
  await page.addInitScript(
    ({ key, initial }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(initial));
    },
    { key: STORAGE_KEY, initial: state },
  );
}

test("Cases hides the Create case dropdown without Create permission", async ({
  page,
}) => {
  const state = makeSeed();
  state.currentUserId = "u2";
  state.permissions["CCR Supervisor"].cases = ["View", "Export"];
  await seed(page, state);
  await page.goto("/cases");

  await expect(
    page.getByRole("heading", { name: "Cases", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Refresh cases", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Export", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create case", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Import CSV", exact: true }),
  ).toHaveCount(0);
});

test("Settings honors Manage permission and still records administrative changes", async ({
  page,
}) => {
  const state = makeSeed();
  state.currentUserId = "u2";
  state.permissions["CCR Supervisor"].settings = ["View"];
  await seed(page, state);
  await page.goto("/settings");

  const nav = page.getByRole("navigation", { name: "Settings sections" });
  const organization = page.getByRole("textbox", {
    name: "Organization / department name",
  });
  const saveSettings = page.getByRole("button", {
    name: "Save settings",
    exact: true,
  });
  await expect(organization).toBeDisabled();
  await expect(saveSettings).toBeDisabled();
  await nav.getByRole("button", { name: "SLA Policies" }).click();
  await expect(page.getByRole("button", { name: "New policy" })).toBeDisabled();

  const profile = nav.getByRole("button", { name: "Profile Settings" });
  await profile.click();
  const name = page.getByRole("textbox", { name: "Full name" });
  await name.fill("Settings Test Supervisor");
  await page.getByRole("button", { name: "Save profile" }).click();
  await nav.getByRole("button", { name: "Appearance" }).click();
  await page
    .getByRole("button", { name: "Dark Comfortable in low light" })
    .click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await profile.click();
  await expect(name).toHaveValue("Settings Test Supervisor");

  await switchRole(page, "Administrator");
  await nav.getByRole("button", { name: "General Settings" }).click();
  await expect(saveSettings).toBeEnabled();
  await organization.fill("Settings Test Office");
  await saveSettings.click();
  await page.reload();
  await expect(organization).toHaveValue("Settings Test Office");
  const audit = await page.evaluate(() => {
    const saved: AppState = JSON.parse(
      localStorage.getItem("casetrack.demo.v1")!,
    );
    return saved.audit;
  });
  expect(audit[0]).toMatchObject({ text: "settings · save" });
  expect(audit[1]).toMatchObject({ text: "profile · update" });
  expect(audit.slice(2)).toEqual(state.audit);
});

test("all five roles show only authorized modules and groups in every sidebar layout and search", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/dashboard");
  for (const [role, modules] of Object.entries(roleModules)) {
    await switchRole(page, role as Role);
    const expectedGroups = groups
      .filter((g) => g.modules.some((id) => modules.includes(id)))
      .map((g) => g.label);
    for (const layout of ["expanded", "collapsed", "mobile"]) {
      await page.setViewportSize({
        width: layout === "mobile" ? 390 : 1366,
        height: 844,
      });
      if (layout === "collapsed")
        await page.getByLabel("Collapse sidebar", { exact: true }).click();
      if (layout === "mobile")
        await page.getByLabel("Open navigation", { exact: true }).click();
      await expect(page.locator(".primary-nav .nav-item > span")).toHaveText(
        modules.map((id) => labels[id]),
      );
      await expect(page.locator(".nav-group-label")).toHaveText(expectedGroups);
      await expect(
        page.locator(
          ".primary-nav button, .primary-nav .locked, .primary-nav .lucide-lock-keyhole",
        ),
      ).toHaveCount(0);
      for (const item of await page.locator(".primary-nav .nav-item").all())
        await expect(item).toBeVisible();
      if (layout === "collapsed")
        await page.getByLabel("Collapse sidebar", { exact: true }).click();
      if (layout === "mobile") {
        await page.locator(".primary-nav .nav-item").first().click();
        await expect(page.locator(".app-shell")).not.toHaveClass(/mobile-open/);
      }
    }
    await page.keyboard.press("Control+k");
    await expect(page.locator(".search-results button strong")).toHaveText(
      modules.map((id) => labels[id]),
    );
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1366, height: 844 });
  }
});

test("the retired route redirects to the first module the user can view", async ({
  page,
}) => {
  await page.goto("/processes?tab=library");
  await expect(page).toHaveURL("/dashboard");
  const automation = page.locator(".nav-group").filter({
    has: page.getByText("Automation & Insights", { exact: true }),
  });
  await expect(automation.getByRole("link")).toHaveText([
    "Workflows",
    "Reports & Analytics",
  ]);
  await expect(page.locator('.primary-nav a[href="/processes"]')).toHaveCount(0);

  await switchRole(page, "Partner Office Staff");
  await page.goto("/processes");
  await expect(page).toHaveURL("/cases");
  await expect(
    page.getByRole("heading", { name: "Cases", exact: true }),
  ).toBeVisible();
});

test("legacy process records are archived and the rest of the saved workspace is preserved", async ({
  page,
}) => {
  const state = makeSeed();
  const at = state.seededAt;
  state.cases[0].subject = "Edited case before upgrade";
  state.workflows[0].name = "Custom saved workflow";
  state.executions.push({
    id: "legacy-run",
    workflowId: state.workflows[0].id,
    caseId: state.cases[0].id,
    at,
    trigger: state.workflows[0].trigger,
    result: "Success",
    details: "Saved workflow execution",
    key: "legacy-run",
    simulated: false,
  });
  state.reports[0].config.name = "Saved monthly report";
  state.employees[1].name = "Saved Supervisor";
  state.settings.organization = "Saved organization";
  state.audit.push({ id: "legacy-audit", at, by: "u1", text: "process · save" });
  state.permissions["CCR Supervisor"].cases = ["View", "Export"];
  const processes = [{
    id: "p-custom",
    name: "Saved intake process",
    departmentId: "d1",
    ownerId: "u2",
    description: "Intake review and handoff",
    status: "Under Review",
    reviewedAt: at,
    asIs: ["Review incoming email"],
    toBe: ["Review assigned case"],
    documents: "Intake form",
    manual: "Copy case details",
    problems: "Manual handoff",
    redundant: "Duplicate review",
    improvements: [{
      id: "imp-custom",
      gap: "Missing handoff",
      solution: "Assign a reviewer",
      ownerId: "u2",
      priority: "High",
      dueAt: at,
      status: "In Progress",
    }],
    revisions: [{ at, by: "u2", text: "Updated process steps" }],
  }];
  const grants = {
    Administrator: [...PERMISSIONS],
    "CCR Supervisor": ["View", "Edit"],
    "CCR Agent": [],
    "Partner Office Staff": [],
    Management: ["View", "Export"],
  };
  const permissions = { ...state.permissions };
  for (const role of ROLES) {
    const legacyGrants = { ...permissions[role], processes: grants[role] };
    permissions[role] = legacyGrants;
  }
  const legacy = { ...state, processes, permissions };
  await seed(page, legacy);
  await page.goto("/users");
  await matrix(page);
  await expect(page.locator(".permission-matrix tbody tr")).toHaveCount(10);
  await expect(
    page.getByRole("cell", { name: "Processes", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("CCR Supervisor cases View", { exact: true }),
  ).toBeChecked();
  await expect(
    page.getByLabel("CCR Supervisor cases Create", { exact: true }),
  ).not.toBeChecked();

  const expectedState = JSON.parse(JSON.stringify(state));
  const savedState = () => page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    STORAGE_KEY,
  );
  const archive = () => page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    PROCESS_BACKUP_KEY,
  );
  expect(await savedState()).toEqual(expectedState);
  expect(await archive()).toEqual([{ seededAt: at, processes, permissions: grants }]);

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "User Management", exact: true }),
  ).toBeVisible();
  expect(await savedState()).toEqual(expectedState);
  expect(await archive()).toHaveLength(1);
});

for (const [step, blockedKey] of [
  ["archive", PROCESS_BACKUP_KEY],
  ["active data", STORAGE_KEY],
]) {
  test(`a failed ${step} write leaves the original dataset recoverable`, async ({ page }) => {
    const state = makeSeed();
    const legacy = JSON.stringify({ ...state, processes: [] });
    await page.addInitScript(
      ({ activeKey, blockedKey, legacy }) => {
        if (!localStorage.getItem(activeKey)) localStorage.setItem(activeKey, legacy);
        if (sessionStorage.getItem("retry-migration")) return;
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (this === localStorage && key === blockedKey)
            throw new DOMException("Browser storage is full", "QuotaExceededError");
          setItem.call(this, key, value);
        };
      },
      { activeKey: STORAGE_KEY, blockedKey, legacy },
    );
    await page.goto("/dashboard");
    await expect(page.getByText(/Saved data could not be migrated/)).toBeVisible();
    const original = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    expect(original).toBe(legacy);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download backup", exact: true }).click();
    expect(await readFile(await (await download).path(), "utf8")).toBe(legacy);

    await page.evaluate(() => sessionStorage.setItem("retry-migration", "true"));
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Dashboard", exact: true }),
    ).toBeVisible();
    const stored = await page.evaluate(
      ({ activeKey, archiveKey }) => ({
        active: JSON.parse(localStorage.getItem(activeKey)!),
        archive: JSON.parse(localStorage.getItem(archiveKey)!),
      }),
      { activeKey: STORAGE_KEY, archiveKey: PROCESS_BACKUP_KEY },
    );
    expect(stored.active).toEqual(JSON.parse(JSON.stringify(state)));
    expect(stored.archive).toEqual([
      { seededAt: state.seededAt, processes: [], permissions: {} },
    ]);
  });
}

test("saved View grants and revocations immediately update navigation and redirect the current module", async ({
  page,
}) => {
  await grantSupervisorAdministration(page);
  const cases = page.getByLabel("CCR Supervisor cases View", { exact: true });
  await cases.uncheck();
  await savePermissions(page);
  await expect(page.locator('.primary-nav a[href="/cases"]')).toHaveCount(0);
  await expect(page).toHaveURL("/users");
  await expect(
    page.locator(".nav-group-label").filter({ hasText: "Administration" }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByLabel("Global search", { exact: true }).fill("Cases");
  await expect(page.locator(".search-results button")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await cases.check();
  await savePermissions(page);
  await expect(page.locator('.primary-nav a[href="/cases"]')).toBeVisible();
  await page.getByLabel("CCR Supervisor users View", { exact: true }).uncheck();
  await savePermissions(page);
  await expect(page).toHaveURL("/dashboard");
  await expect(
    page.getByRole("heading", { name: "User Management", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.locator(".nav-group-label").filter({ hasText: "Administration" }),
  ).toHaveCount(0);
  await page.goto("/cases?status=New");
  await switchRole(page, "CCR Agent");
  await expect(page).toHaveURL("/cases?status=New");
});

test("fallback follows sidebar order and zero View permissions retain a usable shell", async ({
  page,
}) => {
  await page.goto("/users");
  await matrix(page);
  for (const id of MODULES)
    await page
      .getByLabel("CCR Supervisor " + id + " View", { exact: true })
      .setChecked(["actions", "users"].includes(id));
  await page.getByLabel("CCR Supervisor users Manage", { exact: true }).check();
  await savePermissions(page);
  await switchRole(page, "CCR Supervisor");
  await expect(page).toHaveURL("/users");
  await expect(page.locator("a.brand")).toHaveAttribute(
    "href",
    "/actions?tab=Overdue+Cases",
  );
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/actions?tab=Overdue+Cases");
  await page.locator('.primary-nav a[href="/users"]').click();
  await matrix(page);
  await page
    .getByLabel("CCR Supervisor actions View", { exact: true })
    .uncheck();
  await savePermissions(page);
  await expect(page.locator("a.brand")).toHaveAttribute("href", "/users");
  await page.getByLabel("CCR Supervisor users View", { exact: true }).uncheck();
  await savePermissions(page);
  await expect(
    page.getByRole("heading", { name: "No modules available", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".nav-group, .primary-nav .nav-item, a.brand"),
  ).toHaveCount(0);
  await expect(page).toHaveURL("/users");
  await page.keyboard.press("Control+k");
  await expect(page.locator(".search-results button")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto("/processes");
  await expect(
    page.getByRole("heading", { name: "No modules available", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL("/processes");
  await page.goto("/cases");
  await expect(
    page.getByRole("heading", { name: "No modules available", exact: true }),
  ).toBeVisible();
  await switchRole(page, "Administrator");
  await expect(
    page.getByRole("heading", { name: "Cases", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".primary-nav .nav-item")).toHaveCount(10);
});

test("editing the current user's role in User Management applies access immediately", async ({
  page,
}) => {
  const state = makeSeed();
  state.currentUserId = "u2";
  state.permissions["CCR Supervisor"].users = ["View", "Edit"];
  await seed(page, state);
  await page.goto("/users");
  await page
    .locator("tbody tr")
    .filter({ hasText: "sofia.mendoza@casetrack.example" })
    .getByRole("button", { name: "Edit user", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Edit Sofia Mendoza",
    exact: true,
  });
  await dialog
    .getByRole("combobox", { name: /^Role/ })
    .selectOption("CCR Agent");
  await dialog.getByRole("button", { name: "Save user", exact: true }).click();
  await page
    .getByRole("alertdialog", { name: "Update user access?" })
    .getByRole("button", { name: "Update user access", exact: true })
    .click();
  await expect(page).toHaveURL("/dashboard");
  await expect(page.locator(".profile-trigger")).toContainText("CCR Agent");
  await expect(page.locator(".primary-nav .nav-item > span")).toHaveText(
    roleModules["CCR Agent"].map((id) => labels[id]),
  );
});

test("contextual case and report links respect View permission and restricted notices stay readable", async ({
  page,
}) => {
  const state = makeSeed();
  state.currentUserId = "u2";
  state.permissions["CCR Supervisor"].cases = ["Edit"];
  state.permissions["CCR Supervisor"].reports = ["Edit"];
  state.executions = [
    {
      id: "restricted-case-log",
      workflowId: "w1",
      caseId: state.cases[0].id,
      at: state.seededAt,
      trigger: "New case received",
      result: "Success",
      details: "Existing workflow history",
      key: "restricted-case-log",
      simulated: true,
    },
  ];
  state.notices = [
    {
      id: "restricted-case",
      userId: "u2",
      title: "Restricted case",
      text: "Case notification history",
      caseId: state.cases[0].id,
      at: state.seededAt,
      read: false,
      category: "Assignments",
    },
    {
      id: "restricted-module",
      userId: "u2",
      title: "Restricted settings",
      text: "Module notification history",
      module: "settings",
      at: state.seededAt,
      read: false,
      category: "Workflows",
    },
    {
      id: "allowed-module",
      userId: "u2",
      title: "Allowed workflows",
      text: "Open workflows",
      module: "workflows",
      at: state.seededAt,
      read: false,
      category: "Workflows",
    },
  ];
  await seed(page, state);
  await page.goto("/endorsements");
  await expect(page.locator("tbody .case-id").first()).toBeDisabled();
  await page.locator("tbody tr").first().locator("td").nth(1).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  for (const title of ["Restricted case", "Restricted settings"]) {
    await page.locator(".notification-button").click();
    await page.getByRole("button").filter({ hasText: title }).click();
    await expect(page).toHaveURL("/endorsements");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.locator(".notification-button").click();
  await expect(page.locator(".notification-card")).toHaveCount(3);
  await expect(page.locator(".notification-card.unread")).toHaveCount(1);
  await page
    .getByRole("button")
    .filter({ hasText: "Allowed workflows" })
    .click();
  await expect(page).toHaveURL("/workflows");
  await page.getByRole("tab", { name: "Execution Logs", exact: true }).click();
  await expect(page.locator("tbody .case-id")).toBeDisabled();
  await page.getByRole("tab", { name: "Workflows", exact: true }).click();
  await page
    .getByRole("link", {
      name: "Edit Weekly operational report",
      exact: true,
    })
    .click();
  await expect(page).toHaveURL("/workflows/w4/edit");
  await page
    .getByRole("region", { name: "TRUE branch" })
    .getByRole("button", { name: /Generate operational report/ })
    .click();
  const inspector = page.getByRole("complementary", {
    name: "Step configuration",
  });
  await expect(
    inspector.getByRole("combobox", { name: "Report schedule", exact: true }),
  ).toHaveValue("sch1");
  await expect(
    inspector.getByRole("link", { name: "Configure in Reports", exact: true }),
  ).toHaveCount(0);
});

test("report links require workflow View even when Edit remains enabled", async ({
  page,
}) => {
  const state = makeSeed();
  state.currentUserId = "u2";
  state.permissions["CCR Supervisor"].workflows = ["Edit"];
  await seed(page, state);
  await page.goto("/reports?tab=Report+Schedules");
  await expect(
    page.getByRole("heading", { name: "Reports & Analytics", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Schedules and recipient delivery are simulated.", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open Testing & Simulation", exact: true }),
  ).toHaveCount(0);
});
