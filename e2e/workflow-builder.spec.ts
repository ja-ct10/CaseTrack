import { expect, test } from "@playwright/test";
import { makeSeed } from "../src/lib/seed";

const WORKFLOW_STORAGE = "casetrack.demo.v1";

test("drag, reorder, duplicate, undo, redo and zoom on the workflow canvas", async ({
  page,
}, testInfo) => {
  await page.goto("/workflows/new");
  await expect(
    page.getByRole("heading", { name: "New workflow" }),
  ).toBeVisible();
  const library = page.getByRole("complementary", { name: "Step library" });
  const yes = page.getByRole("region", { name: "TRUE branch" });
  const no = page.getByRole("region", { name: "FALSE branch" });
  const inspector = page.getByRole("complementary", {
    name: "Step configuration",
  });
  await library.getByRole("button", { name: "Actions", exact: true }).click();
  await library
    .getByRole("searchbox", { name: "Search steps" })
    .fill("priority");
  await expect(
    library.getByRole("button", { name: "Notify supervisor" }),
  ).toHaveCount(0);
  await library
    .getByRole("button", { name: "Change case priority" })
    .dragTo(yes.getByRole("button", { name: "Add action to TRUE" }));
  await expect(
    inspector.getByRole("combobox", { name: "Priority", exact: true }),
  ).toBeVisible();
  await inspector
    .getByRole("combobox", { name: "Priority", exact: true })
    .selectOption("Critical");

  await library.getByRole("searchbox", { name: "Search steps" }).clear();
  await library
    .getByRole("button", { name: "Notify supervisor" })
    .dragTo(yes.getByRole("button", { name: "Add action to TRUE" }));
  await expect(yes.locator(".workflow-node-card")).toHaveCount(2);
  await yes
    .locator(".workflow-node-card")
    .last()
    .locator(".workflow-drag-grip")
    .dragTo(yes.getByRole("button", { name: "Insert action in TRUE at 1" }));
  await expect(yes.locator(".workflow-node-card").first()).toContainText(
    "Notify supervisor",
  );

  await inspector.getByRole("button", { name: "Move down" }).click();
  await expect(yes.locator(".workflow-node-card").last()).toContainText(
    "Notify supervisor",
  );
  await inspector.getByRole("button", { name: "Duplicate" }).click();
  await expect(yes.locator(".workflow-node-card")).toHaveCount(3);
  await inspector.getByRole("button", { name: "Remove" }).click();
  await expect(yes.locator(".workflow-node-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(yes.locator(".workflow-node-card")).toHaveCount(3);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(yes.locator(".workflow-node-card")).toHaveCount(2);
  await yes
    .locator(".workflow-node-card")
    .first()
    .locator(".workflow-drag-grip")
    .dragTo(no.getByRole("button", { name: "Add action to FALSE" }));
  await expect(no.locator(".workflow-node-card")).toHaveCount(0);

  const zoom = page.getByLabel("Canvas zoom");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(zoom).toHaveText("110%");
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await expect(zoom).toHaveText("100%");
  await page.getByRole("button", { name: "Fit workflow to view" }).click();
  await expect(zoom).not.toHaveText("100%");
  const canvasControls = page.getByRole("group", { name: "Canvas controls" });
  await expect
    .poll(async () => {
      const [graphBox, controlsBox] = await Promise.all([
        page.locator(".workflow-graph").boundingBox(),
        canvasControls.boundingBox(),
      ]);
      return (
        !!graphBox &&
        !!controlsBox &&
        graphBox.y + graphBox.height <= controlsBox.y
      );
    })
    .toBe(true);
  await page.getByRole("button", { name: "Reset and center canvas" }).click();
  await expect(zoom).toHaveText("100%");
  const viewport = page.getByLabel("Scrollable workflow graph");
  const bounds = (await viewport.boundingBox())!;
  await page.mouse.move(bounds.x + 20, bounds.y + 220);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 20, bounds.y + 130, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(() => viewport.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Reset and center canvas" }).click();
  await library
    .getByRole("button", { name: "Notify assigned employee" })
    .click();
  const destination = library.getByRole("group", {
    name: "Choose an action branch",
  });
  await expect(
    destination.getByRole("button", { name: "Add to TRUE" }),
  ).toBeFocused();
  await destination.getByRole("button", { name: "Add to FALSE" }).click();
  await expect(no.locator(".workflow-node-card")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Workflow details", exact: true })
    .click();
  await inspector.getByLabel("Workflow name").fill("Priority follow-through");
  await page.screenshot({
    path: testInfo.outputPath("workflow-builder-desktop.png"),
  });
});

test("validates scheduled workflows without execution and preserves the draft on storage failure", async ({
  page,
}) => {
  await page.goto("/workflows/new");
  await page.getByLabel("Workflow name").fill("Scheduled builder check");
  const yes = page.getByRole("region", { name: "TRUE branch" });
  const library = page.getByRole("complementary", { name: "Step library" });
  const inspector = page.getByRole("complementary", {
    name: "Step configuration",
  });
  await yes.getByRole("button", { name: "Add action to TRUE" }).click();
  await library.getByRole("button", { name: "Notify supervisor" }).click();
  await page
    .getByRole("button", { name: /trigger new case received/i })
    .click();
  await inspector
    .getByLabel("Trigger type")
    .selectOption("Scheduled time reached");
  await expect(inspector.getByLabel("Workflow time")).toHaveValue("08:00");
  await inspector.getByLabel("Day of week").selectOption("Friday");
  const stored = await page.evaluate(
    (key) => localStorage.getItem(key),
    WORKFLOW_STORAGE,
  );
  await page.getByRole("button", { name: "Validate", exact: true }).click();
  await expect(
    inspector.getByText(
      "Scheduled TRUE actions must generate an operational report.",
    ),
  ).toBeVisible();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), WORKFLOW_STORAGE),
  ).toBe(stored);
  await inspector.getByRole("button", { name: "Remove" }).click();
  await yes.getByRole("button", { name: "Add action to TRUE" }).click();
  await expect(
    library.getByRole("button", { name: "Notify supervisor" }),
  ).toHaveCount(0);
  await library
    .getByRole("button", { name: "Generate operational report" })
    .click();
  await page.getByRole("button", { name: "Save workflow" }).click();
  await expect(inspector.getByLabel("Report schedule")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await inspector.getByLabel("Report schedule").selectOption("sch1");
  await page.getByRole("button", { name: "Validate", exact: true }).click();
  await expect(
    page.getByText("Workflow configuration is valid."),
  ).toBeVisible();

  await page.evaluate((key) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key)
        throw new DOMException("Test storage failure", "QuotaExceededError");
      return write.call(this, name, value);
    };
  }, WORKFLOW_STORAGE);
  await page.getByRole("button", { name: "Save workflow" }).click();
  await expect(
    page.getByText(
      "Browser storage is full or unavailable. The workflow could not be saved.",
    ),
  ).toBeVisible();
  await expect(page).toHaveURL("/workflows/new");
  await expect(
    page.getByRole("heading", { name: "Scheduled builder check" }),
  ).toBeVisible();
  await expect(inspector.getByLabel("Report schedule")).toHaveValue("sch1");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), WORKFLOW_STORAGE),
  ).toBe(stored);
});

test("leaving a dirty builder prompts and allows cancellation", async ({
  page,
}) => {
  await page.goto("/workflows");
  await page.getByRole("link", { name: "Create workflow" }).click();
  await page.getByLabel("Workflow name").fill("Unsaved name");
  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toMatch(/unsaved workflow/);
    await dialog.dismiss();
  });
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Dashboard" })
    .click();
  await expect(page).toHaveURL("/workflows/new");
  await expect(page.getByLabel("Workflow name")).toHaveValue("Unsaved name");

  const canceled = page.waitForEvent("dialog").then(async (dialog) => {
    expect(dialog.message()).toMatch(/unsaved workflow/);
    await dialog.dismiss();
  });
  await page.evaluate(() => history.back());
  await canceled;
  await expect(page).toHaveURL("/workflows/new");
  await expect(page.getByLabel("Workflow name")).toHaveValue("Unsaved name");

  page.once("dialog", async (dialog) => {
    await dialog.accept();
  });
  await page.getByRole("button", { name: "Back to Workflows" }).click();
  await expect(page).toHaveURL("/workflows");
});

test("builder respects separate permissions, missing records and identity switches", async ({
  page,
}) => {
  const state = makeSeed();
  state.currentUserId = "u2";
  state.permissions["CCR Supervisor"].workflows = ["View", "Create"];
  state.permissions.Management.workflows = ["View", "Edit"];
  await page.addInitScript(
    ({ key, initial }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(initial));
    },
    { key: WORKFLOW_STORAGE, initial: state },
  );
  await page.goto("/workflows/w1/edit");
  await expect(
    page.getByRole("heading", { name: "Workflow access is restricted" }),
  ).toBeVisible();
  await expect(page.getByText("Workload-based assignment")).toHaveCount(0);
  await page.goto("/workflows?tab=Testing%20%26%20Simulation");
  await expect(
    page.getByRole("tab", { name: "Testing & Simulation" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Test", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Edit Workload-based assignment" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Delete Workload-based assignment" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Create workflow" }).click();
  await expect(
    page.getByRole("heading", { name: "New workflow" }),
  ).toBeVisible();

  await page.locator(".profile-trigger").click();
  await page.getByRole("menuitem").filter({ hasText: "Administrator" }).click();
  await page.goto("/workflows/missing-workflow/edit");
  await expect(
    page.getByRole("heading", { name: "Workflow not found" }),
  ).toBeVisible();

  await page.goto("/workflows/w1/edit");
  await expect(page.getByLabel("Workflow name")).toHaveValue(
    "Workload-based assignment",
  );
  await page.locator(".profile-trigger").click();
  await page
    .getByRole("menuitem")
    .filter({ hasText: "CCR Supervisor" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Workflow access is restricted" }),
  ).toBeVisible();
  await expect(page.getByLabel("Workflow name")).toHaveCount(0);
  await expect(page.getByRole("menu")).toBeHidden();
  await page.locator(".profile-trigger").press("Enter");
  await page.getByRole("menuitem").filter({ hasText: "Management" }).click();
  await expect(page.getByLabel("Workflow name")).toHaveValue(
    "Workload-based assignment",
  );
  await page.goto("/workflows/new");
  await expect(
    page.getByRole("heading", { name: "Workflow access is restricted" }),
  ).toBeVisible();
  await page.goto("/workflows");
  await expect(page.getByRole("link", { name: "Create workflow" })).toHaveCount(
    0,
  );
});

test.describe("touch-capable builder", () => {
  test.use({ hasTouch: true });
  test("active records and responsive dark-mode drawers stay usable", async ({
    page,
  }, testInfo) => {
    await page.goto("/workflows/w1/edit");
    await expect(page.getByLabel("Activate this workflow")).toBeChecked();
    await page.getByLabel("Description").fill("Reviewed in workflow builder");
    await page.getByRole("button", { name: "Save workflow" }).click();
    await expect(page).toHaveURL("/workflows");
    const saved = await page.evaluate(
      (key) =>
        JSON.parse(localStorage.getItem(key)!).workflows.find(
          (workflow: { id: string }) => workflow.id === "w1",
        ),
      WORKFLOW_STORAGE,
    );
    expect(saved).toMatchObject({
      id: "w1",
      active: true,
      createdBy: "u2",
      description: "Reviewed in workflow builder",
      yes: [{ type: "Assign case to agent", value: "Suggested agent" }],
    });
    await page
      .getByRole("link", { name: "Edit Workload-based assignment" })
      .click();
    await page.getByRole("button", { name: "Switch to dark mode" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.setViewportSize({ width: 820, height: 900 });
    await expect(
      page.getByRole("complementary", { name: "Step library" }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Workflow details", exact: true })
      .click();
    await expect(
      page.getByRole("dialog", { name: "Workflow details" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    const no = page.getByRole("region", { name: "FALSE branch" });
    await no.getByRole("button", { name: "Add action to FALSE" }).tap();
    await page
      .getByRole("dialog", { name: "Step library" })
      .getByRole("button", { name: "Notify assigned employee" })
      .click();
    const drawer = page.getByRole("dialog", { name: "Action configuration" });
    await drawer
      .getByLabel("Notification message")
      .fill("Check the assigned case");
    await drawer.getByRole("button", { name: "Duplicate" }).click();
    await expect(drawer.getByRole("button", { name: "Move up" })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(no.locator(".workflow-node-card")).toHaveCount(2);
    await expect(
      page.getByRole("button", { name: "Save workflow" }),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("workflow-builder-mobile-dark.png"),
    });
  });
});
