import { test, expect, type Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";
async function ready(
  page: import("@playwright/test").Page,
  path = "/dashboard",
) {
  await page.goto(path);
  await expect(page.locator(".page-content h1")).toBeVisible();
}

test("Settings groups stay readable and switch panels on laptop, tablet, and mobile", async ({
  page,
}) => {
  await ready(page, "/settings");
  const nav = page.getByRole("navigation", { name: "Settings sections" });
  const headings = nav.getByRole("heading");
  const sidebarHeading = page.locator(".nav-group-label").first();
  const panel = page.locator(".settings-layout > .panel");
  const groups: [string, string[]][] = [
    ["General", ["General Settings", "Profile Settings"]],
    ["Organization", ["Departments and Partner Offices"]],
    [
      "Case Configuration",
      [
        "Case Categories",
        "Case Priorities",
        "Case Statuses",
        "Case Sources",
        "SLA Policies",
      ],
    ],
    ["Operational Configuration", ["Working Hours", "Workload Configuration"]],
    [
      "Preferences",
      ["Notification Preferences", "Report Configuration", "Appearance"],
    ],
  ];

  await expect(headings).toHaveText(groups.map(([name]) => name));
  expect(await headings.allInnerTexts()).toEqual(
    groups.map(([name]) => name.toUpperCase()),
  );
  for (const [index, [name, sections]] of groups.entries()) {
    const group = nav.getByRole("group", { name, exact: true });
    await expect(group.getByRole("button")).toHaveText(sections);
    if (index > 0) await expect(group).toHaveCSS("border-top-width", "1px");
  }
  await expect(nav.getByRole("button", { name: "Audit Logs" })).toHaveCount(0);
  await expect(page.getByPlaceholder("Search audit history…")).toHaveCount(0);

  const general = nav.getByRole("button", { name: "General Settings" });
  const profile = nav.getByRole("button", { name: "Profile Settings" });
  await expect(general).toHaveAttribute("aria-current", "true");
  await general.focus();
  await page.keyboard.press("Tab");
  await expect(profile).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(profile).toHaveAttribute("aria-current", "true");
  await expect(
    panel.getByRole("heading", { name: "Profile Settings" }),
  ).toBeVisible();
  await expect(profile).toHaveCSS("background-color", "rgb(237, 242, 255)");
  await general.hover();
  await expect(general).toHaveCSS("background-color", "rgb(237, 242, 255)");

  for (const width of [1366, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 768 });
    const mobile = width < 768;
    const divider = mobile ? "border-bottom" : "border-right";
    const lightColor = await nav.evaluate(
      (element, property) =>
        getComputedStyle(element).getPropertyValue(property),
      `${divider}-color`,
    );
    for (const theme of ["dark", "light"]) {
      await page
        .getByRole("button", { name: `Switch to ${theme} mode` })
        .click();
      if (theme === "dark")
        await expect(page.locator("html")).toHaveClass(/dark/);
      else await expect(page.locator("html")).not.toHaveClass(/dark/);
      const sidebarStyles = await sidebarHeading.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          "font-size": style.fontSize,
          "font-weight": style.fontWeight,
          "letter-spacing": style.letterSpacing,
          color: style.color,
          "padding-inline-start": style.paddingInlineStart,
        };
      });
      for (const [property, value] of Object.entries(sidebarStyles)) {
        await expect(headings.first()).toHaveCSS(property, value);
      }
      await expect(nav).toHaveCSS(`${divider}-width`, "1px");
      if (theme === "dark")
        await expect(nav).not.toHaveCSS(`${divider}-color`, lightColor);
      await expect(nav).toHaveCSS(
        mobile ? "border-right-width" : "border-bottom-width",
        "0px",
      );
      const navBounds = (await nav.boundingBox())!;
      const panelBounds = (await panel.boundingBox())!;
      expect(
        mobile
          ? panelBounds.y - navBounds.y - navBounds.height
          : panelBounds.x - navBounds.x - navBounds.width,
      ).toBeCloseTo(12, 0);
      expect(
        await nav.evaluate(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      ).toBe(true);
      const labelsFit = await nav.getByRole("button").evaluateAll((buttons) =>
        buttons.every((button) => {
          const text = document.createRange();
          text.selectNodeContents(button);
          const label = text.getBoundingClientRect();
          const bounds = button.getBoundingClientRect();
          return (
            label.left >= bounds.left &&
            label.right <= bounds.right &&
            label.top >= bounds.top &&
            label.bottom <= bounds.bottom
          );
        }),
      );
      expect(labelsFit).toBe(true);
    }

    if (mobile) {
      for (const section of groups.flatMap(([, sections]) => sections)) {
        const button = nav.getByRole("button", { name: section, exact: true });
        await button.click();
        await expect(button).toHaveAttribute("aria-current", "true");
        await expect(
          panel.getByRole("heading", { name: section, exact: true }),
        ).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
          section,
        ).toBeLessThanOrEqual(width);
      }
    }
  }
});

test("global search opens from the responsive button and both shortcuts", async ({
  page,
}) => {
  await ready(page);
  const search = page.getByRole("button", {
    name: "Search anything…",
    exact: true,
  });
  const dialog = page.getByRole("dialog", { name: "Search your workspace" });
  const query = dialog.getByRole("textbox", { name: "Global search" });
  const close = dialog.getByRole("button", { name: "Close", exact: true });

  for (const [width, searchWidth] of [
    [1366, 234],
    [820, 170],
    [390, 29],
  ]) {
    await page.setViewportSize({ width, height: 768 });
    await expect(search).toHaveCSS("width", `${searchWidth}px`);
    await expect(search.locator("svg")).toBeVisible();
    await expect(search.locator("kbd")).toHaveCount(0);
    if (width >= 768)
      await expect(search.getByText("Search anything…")).toBeVisible();
    else await expect(search.getByText("Search anything…")).toBeHidden();
    await search.click();
    await query.fill("Settings");
    await expect(
      dialog.getByRole("button", { name: "Settings", exact: true }),
    ).toBeVisible();
    await close.click();
    await expect(dialog).toBeHidden();
  }

  for (const shortcut of ["Control+k", "Meta+k"]) {
    await page.keyboard.press(shortcut);
    await expect(query).toBeFocused();
    await close.click();
    await expect(dialog).toBeHidden();
  }

  await search.click();
  await query.fill("Process Documentation");
  await expect(dialog.locator(".search-results button")).toHaveCount(0);
});

async function expectCircularAvatars(avatars: Locator) {
  const measure = () =>
    avatars.evaluateAll((elements) =>
      elements.map((element) => {
        const bounds = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          width: bounds.width,
          height: bounds.height,
          size: element.classList.contains("lg")
            ? 49
            : element.classList.contains("md")
              ? 33
              : 25,
          radius: style.borderRadius,
          grow: style.flexGrow,
          shrink: style.flexShrink,
          align: style.alignItems,
          justify: style.justifyContent,
          display: style.display,
        };
      }),
    );
  await expect
    .poll(async () => {
      const metrics = await measure();
      return (
        metrics.length > 0 &&
        metrics.every(
          (avatar) =>
            avatar.width === avatar.size && avatar.height === avatar.size,
        )
      );
    })
    .toBe(true);
  const metrics = await measure();
  expect(metrics.length).toBeGreaterThan(0);
  for (const avatar of metrics) {
    expect(avatar.width).toBe(avatar.size);
    expect(avatar.height).toBe(avatar.size);
    expect(avatar.radius).toBe("50%");
    expect(avatar.grow).toBe("0");
    expect(avatar.shrink).toBe("0");
    expect(avatar.align).toBe("center");
    expect(avatar.justify).toBe("center");
    expect(["flex", "inline-flex"]).toContain(avatar.display);
  }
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
    "users",
    "settings",
  ]) {
    await page.locator('.primary-nav a[href^="/' + path + '"]').click();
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
    page.getByRole("heading", { name: "Cases", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
test("Create case dropdown supports keyboard, dismissal and narrow screens", async ({
  page,
}) => {
  await ready(page, "/cases");
  const trigger = page.getByRole("button", {
    name: "Create case",
    exact: true,
  });
  const chevron = trigger.locator("svg").last();
  const menu = page.getByRole("menu", { name: "Create case", exact: true });
  const createNew = menu.getByRole("menuitem", {
    name: "Create new",
    exact: true,
  });
  const importCsv = menu.getByRole("menuitem", {
    name: "Import CSV",
    exact: true,
  });

  await expect(trigger).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Import CSV", exact: true }),
  ).toHaveCount(0);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(chevron).toHaveCSS("rotate", "none");
  await trigger.press("ArrowDown");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(chevron).toHaveCSS("rotate", "180deg");
  await expect(menu.getByRole("menuitem")).toHaveCount(2);
  await expect(createNew).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(importCsv).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(chevron).toHaveCSS("rotate", "none");

  await trigger.click();
  await expect
    .poll(async () => {
      const button = await trigger.boundingBox();
      const card = await menu.boundingBox();
      return button && card
        ? Math.abs(button.x + button.width - card.x - card.width)
        : Infinity;
    })
    .toBeLessThanOrEqual(1);
  await page.getByRole("heading", { name: "Cases", exact: true }).click();
  await expect(menu).toBeHidden();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  await trigger.press("ArrowDown");
  await expect(createNew).toBeFocused();
  await page.keyboard.press("Enter");
  const form = page.getByRole("dialog", { name: "Create a new case" });
  await expect(menu).toBeHidden();
  await expect(form.locator(":focus")).toHaveCount(1);
  await form.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.setViewportSize({ width: 320, height: 680 });
  for (const background of ["rgb(255, 255, 255)", "rgb(24, 34, 49)"]) {
    await trigger.click();
    await expect(menu).toHaveCSS("background-color", background);
    await expect(importCsv).toBeVisible();
    await expect
      .poll(() =>
        menu.evaluate((card) => {
          const bounds = card.getBoundingClientRect();
          return (
            bounds.left >= 0 &&
            bounds.right <= window.innerWidth &&
            document.documentElement.scrollWidth <= window.innerWidth
          );
        }),
      )
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    if (background === "rgb(255, 255, 255)") {
      await page.getByRole("button", { name: "Switch to dark mode" }).click();
    }
  }
});

test("case form, timeline, attachments, CSV and refresh persistence work", async ({
  page,
}) => {
  await ready(page, "/cases");
  await page.getByRole("button", { name: "Create case", exact: true }).click();
  await page.getByRole("menuitem", { name: "Create new", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Create a new case" });
  await dialog
    .getByRole("button", { name: "Create case", exact: true })
    .click();
  await expect(
    dialog.getByText("Use at least five characters.", { exact: true }),
  ).toBeVisible();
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
test("case lifecycle updates linked records and report history through the UI", async ({
  page,
}) => {
  const subject = "Browser lifecycle: unexpected billing charge";
  const followUp = "Verify the billing adjustment with the partner office";
  await ready(page, "/cases");
  await page.getByRole("button", { name: "Create case", exact: true }).click();
  await page.getByRole("menuitem", { name: "Create new", exact: true }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel(/Case subject/).fill(subject);
  await form
    .getByLabel(/^Description/)
    .fill("Review an unexpected charge and coordinate the billing adjustment.");
  await form.getByLabel(/Customer first name/).fill("Mika");
  await form.getByLabel(/Customer last name/).fill("Villanueva");
  await form.getByLabel(/Customer email/).fill("mika.lifecycle@example.com");
  await form.getByLabel(/Customer phone/).fill("09170001234");
  await form.getByLabel(/^Category/).selectOption("Billing Concern");
  await form.getByLabel(/^Department/).selectOption("d2");
  await form.getByRole("button", { name: "Create case", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: subject, exact: true }),
  ).toBeVisible();
  const caseId = await page
    .getByRole("dialog")
    .locator('[data-slot="dialog-title"]')
    .innerText();
  const detail = page.getByRole("dialog", { name: caseId, exact: true });
  await expect(
    detail
      .locator(".case-detail-head .badge")
      .filter({ hasText: /^Assigned$/ }),
  ).toBeVisible();
  await detail
    .locator(".panel")
    .filter({ hasText: "Move case forward" })
    .getByRole("combobox")
    .selectOption("In Progress");
  await detail
    .getByRole("button", { name: "Update status", exact: true })
    .click();
  await page
    .getByRole("alertdialog", { name: "Update case status?", exact: true })
    .getByRole("button", { name: "Move to in progress", exact: true })
    .click();
  await expect(
    detail
      .locator(".case-detail-head .badge")
      .filter({ hasText: /^In Progress$/ }),
  ).toBeVisible();

  await detail
    .getByRole("button", { name: "Add follow-up", exact: true })
    .click();
  const actionForm = page.getByRole("dialog", {
    name: "Schedule an action",
    exact: true,
  });
  await actionForm.getByLabel(/Action description/).fill(followUp);
  await actionForm
    .getByRole("button", { name: "Save action", exact: true })
    .click();
  await detail.getByRole("tab", { name: "Endorsements", exact: true }).click();
  await detail
    .getByRole("button", { name: "Endorse case", exact: true })
    .click();
  const endorsementForm = page.getByRole("dialog", {
    name: "Endorse a case",
    exact: true,
  });
  await endorsementForm.getByLabel(/Partner office/).selectOption("o1");
  await endorsementForm
    .getByLabel(/Endorsement reason/)
    .fill("Verify the unexpected charge and approve the adjustment.");
  await endorsementForm
    .getByRole("button", { name: "Create endorsement", exact: true })
    .click();
  await detail.getByRole("button", { name: "Close", exact: true }).click();

  await page.locator('.primary-nav a[href^="/actions"]').click();
  await page.getByRole("tab", { name: "Follow-ups", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Search actions and cases…", exact: true })
    .fill(followUp);
  const actionRow = page.locator("tbody tr").filter({ hasText: followUp });
  await expect(actionRow).toHaveCount(1);
  await expect(actionRow).toContainText(caseId);
  await actionRow.click();
  await detail.getByRole("tab", { name: "Endorsements", exact: true }).click();
  await detail
    .getByRole("button", { name: "Record response / update", exact: true })
    .click();
  const responseForm = page.getByRole("dialog", {
    name: "Update endorsement",
    exact: true,
  });
  await responseForm
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("Responded");
  await responseForm
    .getByLabel(/Office response/)
    .fill("Duplicate charge confirmed; the adjustment is approved.");
  await responseForm
    .getByRole("button", { name: "Save endorsement", exact: true })
    .click();
  await expect(
    detail.getByText(
      "Duplicate charge confirmed; the adjustment is approved.",
      { exact: true },
    ),
  ).toBeVisible();

  await detail.getByRole("tab", { name: "Resolution", exact: true }).click();
  await detail
    .getByLabel(/Resolution summary/)
    .fill("Duplicate charge reversed and customer informed.");
  await detail
    .getByLabel(/Root cause/)
    .fill("A duplicate adjustment was posted during reconciliation.");
  await detail
    .getByLabel(/Final action taken/)
    .fill("Billing reversed the charge and verified the balance.");
  await detail
    .getByLabel(/Closing notes/)
    .fill("The customer accepted the correction.");
  await detail
    .getByRole("button", { name: "Record resolution", exact: true })
    .click();
  await page
    .getByRole("alertdialog", { name: "Resolve case?" })
    .getByRole("button", { name: "Resolve case", exact: true })
    .click();
  await detail.getByRole("tab", { name: "Resolution", exact: true }).click();
  await detail.getByRole("button", { name: "Close case", exact: true }).click();
  await page
    .getByRole("alertdialog", { name: "Close case?", exact: true })
    .getByRole("button", { name: "Close case", exact: true })
    .click();
  await expect(
    detail.locator(".case-detail-head .badge").filter({ hasText: /^Closed$/ }),
  ).toBeVisible();
  await detail.getByRole("tab", { name: "Activity", exact: true }).click();
  await expect(detail.locator(".timeline")).toContainText("Closed");
  await detail.getByRole("button", { name: "Close", exact: true }).click();
  await page.locator('.primary-nav a[href="/reports"]').click();
  await page
    .getByRole("button", { name: "Save report snapshot", exact: true })
    .click();
  const report = page.getByRole("dialog");
  await expect(
    report.locator(".print-table tbody tr").filter({ hasText: caseId }),
  ).toContainText("Closed");
  const state = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("casetrack.demo.v1")!),
  );
  const c = state.cases.find((c: { id: string }) => c.id === caseId);
  expect(c.status).toBe("Closed");
  expect(
    state.endorsements.find((e: { caseId: string }) => e.caseId === c.id)
      .status,
  ).toBe("Responded");
  expect(
    state.actions.filter((a: { caseId: string }) => a.caseId === c.id).length,
  ).toBeGreaterThan(0);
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
  expect(
    state.events.filter((e: { caseId: string }) => e.caseId === c.id).length,
  ).toBeGreaterThan(6);
  await page.screenshot({
    path: "artifacts/case-lifecycle-complete.png",
    fullPage: true,
  });
});
test("circular avatars and profile controls work across themes and layouts", async ({
  page,
}) => {
  await ready(page);
  await expect(page.locator(".demo-card, .demo-guide")).toHaveCount(0);
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") {
      await page
        .getByRole("button", { name: "Switch to dark mode", exact: true })
        .click();
    }
    for (const width of [1366, 900, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expectCircularAvatars(page.locator(".profile-trigger .avatar"));
      if (width === 390) {
        await page
          .getByRole("button", { name: "Open navigation", exact: true })
          .click();
        await expectCircularAvatars(page.locator(".sidebar-user .avatar"));
        await page.keyboard.press("Escape");
      }
      await page.locator(".profile-trigger").click();
      const menu = page.getByRole("menu");
      const roles = menu
        .getByRole("menuitem")
        .filter({ has: page.locator(".avatar") });
      await expect(roles).toHaveCount(5);
      await expectCircularAvatars(roles.locator(".avatar"));
      await expect(roles.locator(":scope > svg")).toHaveCount(1);
      await expect(
        roles.filter({ hasText: "Administrator" }).locator(":scope > svg"),
      ).toBeVisible();
      await expect(
        menu.getByRole("menuitem", {
          name: "Guided demonstration",
          exact: true,
        }),
      ).toHaveCount(0);
      await expect(
        menu.getByRole("menuitem", { name: "Reset demo data", exact: true }),
      ).toHaveCount(0);
      await menu
        .getByRole("menuitem", { name: "Your profile", exact: true })
        .click();
      const profile = page.getByRole("dialog", {
        name: "Your demo profile",
        exact: true,
      });
      await expectCircularAvatars(profile.locator(".avatar"));
      await expect(
        profile.getByRole("combobox", {
          name: "Switch demo employee",
          exact: true,
        }),
      ).toBeVisible();
      await profile.getByRole("button", { name: "Close", exact: true }).click();
      await page.keyboard.press("Control+k");
      await page
        .getByRole("textbox", { name: "Global search", exact: true })
        .fill("Alex Rivera");
      await expect(page.locator(".search-results .avatar")).toHaveCount(1);
      await expectCircularAvatars(page.locator(".search-results .avatar"));
      await page
        .getByRole("dialog", { name: "Search your workspace", exact: true })
        .getByRole("button", { name: "Close", exact: true })
        .click();
    }
    await page.locator(".profile-trigger").click();
    await page.getByRole("menuitem").filter({ hasText: "Management" }).click();
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(page.locator(".profile-trigger")).toContainText("Management");
    await page.locator(".profile-trigger").click();
    await expect(
      page
        .getByRole("menuitem")
        .filter({ hasText: "Management" })
        .locator(":scope > svg"),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await page.goto("/cases");
    await expect(page).toHaveURL("/dashboard");
    await expect(
      page.getByRole("heading", { name: "Dashboard", exact: true }),
    ).toBeVisible();
    await page.locator(".profile-trigger").click();
    await page
      .getByRole("menuitem")
      .filter({ hasText: "Administrator" })
      .click();
    await page.goto("/cases");
    await expect(
      page.getByRole("heading", { name: "Cases", exact: true }),
    ).toBeVisible();
    await expectCircularAvatars(page.locator("tbody .avatar:visible"));
  }
  await page.goto("/settings");
  await page
    .getByRole("button", { name: "Reset demo data", exact: true })
    .click();
  const reset = page.getByRole("alertdialog", {
    name: "Reset all demo data?",
    exact: true,
  });
  await reset.getByRole("button", { name: "Cancel", exact: true }).click();
  await page
    .getByRole("button", { name: "Reset demo data", exact: true })
    .click();
  await reset.getByRole("button", { name: "Reset data", exact: true }).click();
  await expect(reset).toBeHidden();
  await expect(page.locator(".profile-trigger")).toContainText("Administrator");
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("casetrack.demo.v1")!).cases.length,
    ),
  ).toBe(360);
});

test("staffing example and role restrictions behave consistently", async ({
  page,
}) => {
  await ready(page, "/forecasting");
  await page
    .getByRole("tab", { name: "Manpower Capacity Planning", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Restore example", exact: true })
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
  await page.getByLabel("Scenario employees", { exact: true }).fill("11");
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
  await expect(page).toHaveURL("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Cases", exact: true }),
  ).toHaveCount(0);
});

test("CSV preview rejects invalid dates and imports valid rows", async ({
  page,
}) => {
  await ready(page, "/cases");
  await page.getByRole("button", { name: "Create case", exact: true }).click();
  await page.getByRole("menuitem", { name: "Import CSV", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Review CSV import" });
  await expect(page.getByRole("menu", { name: "Create case" })).toBeHidden();
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await expect(
    dialog.getByRole("button", { name: "Import valid rows" }),
  ).toBeDisabled();

  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download template" }).click();
  const template = await download;
  expect(template.suggestedFilename()).toBe("casetrack-import-template.csv");
  expect(await readFile((await template.path())!, "utf8")).toContain(
    "Billing adjustment review",
  );

  const csv =
    "Subject,Description,First Name,Last Name,Email,Phone,Category,Priority,Source,Department,Date Received\nCSV valid concern,Please review this fictional billing concern,Ari,Mercado,csv@example.com,09170009999,Billing Concern,Medium,Email,Billing Resolution,\nCSV invalid concern,Please review this fictional billing concern,Mika,Alonzo,csv2@example.com,09170008888,Billing Concern,Medium,Email,Billing Resolution,not-a-date";
  const fileChooser = page.waitForEvent("filechooser");
  await dialog.getByRole("button", { name: "Choose CSV" }).click();
  await (
    await fileChooser
  ).setFiles({
    name: "cases.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await expect(dialog).toContainText("1 valid · 1 rejected");
  await dialog
    .getByRole("button", { name: "Import valid rows", exact: true })
    .click();
  await page
    .getByRole("alertdialog", { name: "Import cases?" })
    .getByRole("button", { name: "Import cases", exact: true })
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
  await page
    .getByRole("button", { name: "Export preview Excel", exact: true })
    .click();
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
    .getByRole("button", { name: "Save report snapshot", exact: true })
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
    .getByRole("link", { name: "Create workflow", exact: true })
    .click();
  await expect(page).toHaveURL("/workflows/new");
  await expect(
    page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Workflows" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("Workflow name").fill("Browser branch workflow");
  await page.getByRole("button", { name: /condition case priority/i }).click();
  await page.getByLabel("Condition value").selectOption("High");
  await page.getByRole("button", { name: "Add action to TRUE" }).click();
  await page
    .getByRole("complementary", { name: "Step library" })
    .getByRole("button", { name: "Create action item", exact: true })
    .click();
  await page
    .getByLabel("Action title")
    .fill("Browser high-priority follow-through");
  await page
    .getByRole("button", { name: "Save workflow", exact: true })
    .click();
  await expect(page).toHaveURL("/workflows");
  await expect(
    page.getByRole("row").filter({ hasText: "Browser branch workflow" }),
  ).toContainText("Inactive");
  await page
    .getByRole("link", { name: "Edit Browser branch workflow" })
    .click();
  await expect(page).toHaveURL(/\/workflows\/[^/]+\/edit$/);
  await expect(page.getByLabel("Workflow name")).toHaveValue(
    "Browser branch workflow",
  );
  await page.getByRole("button", { name: "Add action to FALSE" }).click();
  await page
    .getByRole("complementary", { name: "Step library" })
    .getByRole("button", { name: "Create action item", exact: true })
    .click();
  await page
    .getByLabel("Action title")
    .fill("Browser alternate follow-through");
  await page
    .getByRole("button", { name: "Save workflow", exact: true })
    .click();
  await expect(page).toHaveURL("/workflows");
  await page
    .getByRole("tab", { name: "Testing & Simulation", exact: true })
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
    .getByRole("button", { name: "Run test", exact: true })
    .click();
  const runTest = page
    .getByRole("alertdialog", { name: "Run workflow test?" })
    .getByRole("button", { name: "Run test", exact: true });
  await runTest.click();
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
    .getByRole("button", { name: "Run test", exact: true })
    .click();
  await runTest.click();
  await expect(testModal.locator(".record-card")).toContainText("Success");
  const alternate = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("casetrack.demo.v1")!).actions.some(
      (a: { title: string }) => a.title === "Browser alternate follow-through",
    ),
  );
  expect(alternate).toBe(true);
});
