import { expect, test, type Page } from "@playwright/test";
import { makeSeed } from "../src/lib/seed";
import { MODULES, type AppState, type Role } from "../src/lib/types";

const labels: Record<string, string> = {
  dashboard: "Dashboard",
  cases: "Cases",
  actions: "Action Center",
  endorsements: "Endorsements",
  team: "Team Management",
  forecasting: "Forecasting & Capacity",
  workflows: "Workflows",
  reports: "Reports & Analytics",
  processes: "Process Documentation",
  users: "User Management",
  settings: "Settings",
};
const roleModules: Record<Role, readonly string[]> = {
  Administrator: MODULES,
  "CCR Supervisor": MODULES.filter((id) => !["users", "settings"].includes(id)),
  "CCR Agent": ["dashboard", "cases", "actions", "endorsements"],
  "Partner Office Staff": ["cases", "endorsements"],
  Management: ["dashboard", "team", "forecasting", "reports", "processes"],
};
const groups = [
  { label: "Workspace", modules: ["dashboard", "cases", "actions"] },
  { label: "Operations", modules: ["endorsements", "team", "forecasting"] },
  {
    label: "Automation & Insights",
    modules: ["workflows", "reports", "processes"],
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

async function grantSupervisorAdministration(page: Page) {
  await page.goto("/users");
  await matrix(page);
  for (const permission of ["View", "Manage"])
    await page
      .getByLabel("CCR Supervisor users " + permission, { exact: true })
      .check();
  await page
    .getByRole("button", { name: "Save permissions", exact: true })
    .click();
  await switchRole(page, "CCR Supervisor");
  await matrix(page);
}

async function seed(page: Page, state: AppState) {
  await page.addInitScript((initial) => {
    if (!localStorage.getItem("casetrack.demo.v1"))
      localStorage.setItem("casetrack.demo.v1", JSON.stringify(initial));
  }, state);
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

test("saved View grants and revocations immediately update navigation and redirect the current module", async ({
  page,
}) => {
  await grantSupervisorAdministration(page);
  const cases = page.getByLabel("CCR Supervisor cases View", { exact: true });
  await cases.uncheck();
  await page
    .getByRole("button", { name: "Save permissions", exact: true })
    .click();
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
  await page
    .getByRole("button", { name: "Save permissions", exact: true })
    .click();
  await expect(page.locator('.primary-nav a[href="/cases"]')).toBeVisible();
  await page.getByLabel("CCR Supervisor users View", { exact: true }).uncheck();
  await page
    .getByRole("button", { name: "Save permissions", exact: true })
    .click();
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
  await page
    .getByRole("button", { name: "Save permissions", exact: true })
    .click();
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
  await page
    .getByRole("button", { name: "Save permissions", exact: true })
    .click();
  await expect(page.locator("a.brand")).toHaveAttribute("href", "/users");
  await page.getByLabel("CCR Supervisor users View", { exact: true }).uncheck();
  await page
    .getByRole("button", { name: "Save permissions", exact: true })
    .click();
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
  await page.goto("/cases");
  await expect(
    page.getByRole("heading", { name: "No modules available", exact: true }),
  ).toBeVisible();
  await switchRole(page, "Administrator");
  await expect(
    page.getByRole("heading", { name: "Cases", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".primary-nav .nav-item")).toHaveCount(11);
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
