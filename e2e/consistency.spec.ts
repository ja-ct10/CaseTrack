import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("dashboard drill-downs retain scope and use authorized destinations", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Case volume trend", exact: true }),
  ).toHaveCount(0);
  await page
    .getByLabel("Department filter", { exact: true })
    .selectOption("d3");
  await page.getByLabel("Agent filter", { exact: true }).selectOption("u3");
  const incoming = await page
    .locator(".metric")
    .filter({ hasText: "Incoming Cases" })
    .locator(".metric-value")
    .innerText();
  await page
    .getByRole("button", { name: "View Incoming Cases", exact: true })
    .click();
  await expect(page).toHaveURL(/department=d3&agent=u3&bucket=incoming/);
  await expect(page.locator(".record-count")).toHaveText(incoming + " records");
  await expect(page.getByLabel("Case department", { exact: true })).toHaveValue(
    "d3",
  );

  await page.goto("/dashboard");
  await page
    .getByLabel("Department filter", { exact: true })
    .selectOption("d3");
  await page.getByLabel("Agent filter", { exact: true }).selectOption("u3");
  const currentOverdue = await page
    .locator(".action-summary button")
    .filter({ hasText: "Overdue cases" })
    .locator("strong")
    .innerText();
  await page.getByRole("button", { name: "Custom", exact: true }).click();
  await page.getByLabel("Start date", { exact: true }).fill("2026-11-01");
  await page.getByLabel("End date", { exact: true }).fill("2026-11-30");
  await expect(
    page
      .locator(".action-summary button")
      .filter({ hasText: "Overdue cases" })
      .locator("strong"),
  ).toHaveText(currentOverdue);
  await page
    .locator(".action-summary button")
    .filter({ hasText: "Overdue cases" })
    .click();
  await expect(page).toHaveURL(
    /actions\?department=d3&agent=u3&tab=Overdue\+Cases/,
  );
  await expect(page.locator(".record-count")).toHaveText(
    currentOverdue + " records",
  );

  await page.locator(".profile-trigger").click();
  await page.getByRole("menuitem").filter({ hasText: "Management" }).click();
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "View Incoming Cases", exact: true })
    .click();
  await expect(page).toHaveURL(/reports\?.*bucket=incoming/);
  await expect(
    page.getByRole("heading", { name: "Reports & Analytics", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("This module is restricted for your demo role", {
      exact: true,
    }),
  ).toHaveCount(0);
});

test("queue cards match records and completion persists across modules", async ({
  page,
}) => {
  await page.goto("/actions");
  await expect(
    page.getByRole("heading", { name: "Action Center", exact: true }),
  ).toBeVisible();
  for (const label of [
    "Overdue Cases",
    "Cases Due Today",
    "Upcoming Case Deadlines",
    "Pending Follow-ups",
    "Pending Endorsements",
    "Unassigned Cases",
  ]) {
    const metric = page.locator(".metric").filter({ hasText: label });
    const count = await metric.locator(".metric-value").innerText();
    await metric
      .getByRole("button", { name: "View " + label, exact: true })
      .click();
    await expect(page.locator(".record-count")).toHaveText(count + " records");
  }
  await page.getByRole("tab", { name: "Follow-ups", exact: true }).click();
  const first = page.locator("tbody tr").first();
  const title = await first.locator(".subject-cell strong").first().innerText();
  const caseId = await first.locator(".case-id").innerText();
  await first
    .getByRole("button", { name: "Complete " + title, exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Search actions and cases…", exact: true })
    .fill(caseId);
  await expect(
    page
      .locator("tbody tr")
      .filter({ hasText: caseId })
      .filter({ hasText: title }),
  ).toHaveCount(0);
  await page.getByRole("tab", { name: "Completed", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Search actions and cases…", exact: true })
    .fill(caseId);
  await page
    .locator("tbody tr")
    .filter({ hasText: title })
    .getByRole("button", { name: caseId, exact: true })
    .click();
  const detail = page.getByRole("dialog");
  await detail.getByRole("tab", { name: "Action Items", exact: true }).click();
  await expect(
    detail.locator(".record-card").filter({ hasText: title }),
  ).toContainText("Completed");
  await page.reload();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("casetrack.demo.v1")!),
  );
  expect(
    saved.actions.find(
      (a: { title: string; caseId: string }) =>
        a.title === title && a.caseId === caseId,
    ).status,
  ).toBe("Completed");
});

test("all five roles retain module restrictions and can edit only their profile identity", async ({
  page,
}) => {
  test.setTimeout(180000);
  const modules = [
    "dashboard",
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
  ];
  const roles: Record<string, string[]> = {
    Administrator: modules,
    "CCR Supervisor": modules.filter(
      (name) => !["users", "settings"].includes(name),
    ),
    "CCR Agent": ["dashboard", "cases", "actions", "endorsements"],
    "Partner Office Staff": ["cases", "endorsements"],
    Management: ["dashboard", "team", "forecasting", "reports", "processes"],
  };
  await page.goto("/dashboard");
  let index = 0;
  for (const [role, allowed] of Object.entries(roles)) {
    await expect(page.locator(".profile-trigger")).toBeVisible();
    await page.locator(".profile-trigger").click();
    await page.getByRole("menuitem").filter({ hasText: role }).click();
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(page.locator(".profile-trigger")).toContainText(role);
    await expect(page.locator(".primary-nav .nav-item")).toHaveCount(
      allowed.length,
    );
    expect(
      await page
        .locator(".primary-nav .nav-item")
        .evaluateAll((items) =>
          items.map((item) =>
            new URL((item as HTMLAnchorElement).href).pathname.slice(1),
          ),
        ),
    ).toEqual(allowed);
    await expect(
      page.locator(".primary-nav button, .primary-nav .locked"),
    ).toHaveCount(0);
    for (const moduleName of modules) {
      await page.goto("/" + moduleName);
      await expect(page).toHaveURL(
        "/" + (allowed.includes(moduleName) ? moduleName : allowed[0]),
      );
      await expect(page.locator(".page-content h1")).toBeVisible();
    }
    await page.locator(".profile-trigger").click();
    await expect(
      page.getByRole("menuitem", { name: "Reset demo data", exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole("menuitem", { name: "Your profile", exact: true })
      .click();
    const profile = page.getByRole("dialog", {
      name: "Your demo profile",
      exact: true,
    });
    await profile
      .getByLabel("Full name", { exact: false })
      .fill("Profile identity " + index);
    await profile
      .getByLabel("Email", { exact: false })
      .fill("profile-" + index + "@example.com");
    await expect(profile.getByLabel("Role", { exact: true })).toHaveCount(0);
    await profile
      .getByRole("button", { name: "Save profile", exact: true })
      .click();
    await expect(page.locator(".profile-trigger")).toContainText(
      "Profile identity " + index,
    );
    const saved = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem("casetrack.demo.v1")!);
      return state.employees.find(
        (u: { id: string }) => u.id === state.currentUserId,
      );
    });
    expect(saved.role).toBe(role);
    await profile.getByRole("button", { name: "Close", exact: true }).click();
    index++;
  }
});

test("scheduled reports are generated once and scenario changes preserve employees", async ({
  page,
}) => {
  await page.goto("/forecasting");
  await page
    .getByRole("combobox", { name: "Moving average window", exact: true })
    .selectOption("60");
  await expect(
    page
      .locator(".metric")
      .filter({ hasText: "Expected Volume Change" })
      .locator(".metric-value"),
  ).toHaveText("N/A");
  await page
    .getByRole("tab", { name: "Manpower Capacity Planning", exact: true })
    .click();
  const employeesBefore = await page.evaluate(
    () => JSON.parse(localStorage.getItem("casetrack.demo.v1")!).employees,
  );
  await page.getByLabel("Scenario employees", { exact: true }).fill("22");
  await page.getByLabel("Expected daily cases", { exact: true }).fill("250");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("casetrack.demo.v1")!).employees,
    ),
  ).toEqual(employeesBefore);
  await page.goto("/workflows");
  await expect(
    page.getByRole("button", { name: "Run due workflows", exact: true }),
  ).toHaveCount(0);
  const before = await page.evaluate(
    () => JSON.parse(localStorage.getItem("casetrack.demo.v1")!).reports.length,
  );
  for (const time of ["2026-12-07T09:00", "2026-12-07T10:00"]) {
    await page
      .getByRole("tab", { name: "Testing & Simulation", exact: true })
      .click();
    await page.getByLabel("Simulation time", { exact: true }).fill(time);
    await page
      .getByRole("button", { name: "Run due workflows", exact: true })
      .click();
    await expect(
      page.getByRole("tab", { name: "Execution Logs", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      await page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("casetrack.demo.v1")!).reports.length,
      ),
    ).toBe(before + 1);
  }
  await page.goto("/reports?tab=Report+Schedules");
  await expect(
    page.getByRole("heading", { name: "Reports & Analytics", exact: true }),
  ).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);
});

test("quick case export includes the search results across pages", async ({
  page,
}) => {
  await page.goto("/cases");
  await page
    .getByRole("textbox", {
      name: "Search cases, customers, agents…",
      exact: true,
    })
    .fill("Unexpected adjustment");
  const count = Number(
    (await page.locator(".record-count").innerText()).split(" ")[0],
  );
  expect(count).toBeGreaterThan(10);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const file = await pending;
  const csv = await readFile((await file.path())!, "utf8");
  expect(csv.trim().split(/\r?\n/)).toHaveLength(count + 1);
  expect(csv).toContain("Unexpected adjustment");
  expect(csv).not.toContain("Intermittent service during evening hours");
  await page
    .getByRole("checkbox", { name: /^Select CCR-/ })
    .first()
    .check();
  const bulkActions = page.getByRole("group", { name: "Bulk case actions" });
  await expect(bulkActions).toContainText("1 selected");
  await page.getByRole("button", { name: /^All cases/ }).click();
  await expect(bulkActions).toBeHidden();
  await expect(
    page.getByRole("textbox", {
      name: "Search cases, customers, agents…",
      exact: true,
    }),
  ).toHaveValue("");
  await expect(page.locator(".record-count")).toHaveText("360 records");
  await page.goto("/reports");
  await page.getByLabel("From", { exact: true }).fill("");
  await expect(
    page.getByText("Choose valid start and end dates.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save report snapshot", exact: true }),
  ).toBeDisabled();
});

test("all modules fit desktop tablet and mobile in both themes", async ({
  page,
}) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/dashboard");
  for (const theme of ["light", "dark"]) {
    if (theme === "dark")
      await page
        .getByRole("button", { name: "Switch to dark mode", exact: true })
        .click();
    for (const viewport of [
      { width: 1366, height: 768 },
      { width: 900, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      for (const moduleName of [
        "dashboard",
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
        await page.goto("/" + moduleName);
        await expect(page.locator(".page-content h1")).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 1,
          ),
          `${moduleName} ${theme} ${viewport.width}`,
        ).toBe(true);
      }
    }
  }
  expect(errors).toEqual([]);
});
