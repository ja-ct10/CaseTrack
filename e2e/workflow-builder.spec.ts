import { expect, test } from "@playwright/test";
import { makeSeed } from "../src/lib/seed";

const WORKFLOW_STORAGE = "casetrack.demo.v1";

for (const width of [320, 360, 375, 390, 414, 768, 1024, 1366, 1920]) {
  const compact = width < 1170;
  test.describe(`builder at ${width}px`, () => {
    test.use({ viewport: { width, height: 642 }, hasTouch: compact });

    test("fits the controls, graph and library on both routes", async ({
      page,
    }) => {
      const longName = "Workflow " + "LongUnbrokenName".repeat(6);
      const state = makeSeed();
      state.workflows[0].name = longName;
      await page.addInitScript(
        ({ key, initial }) => {
          if (!localStorage.getItem(key))
            localStorage.setItem(key, JSON.stringify(initial));
        },
        { key: WORKFLOW_STORAGE, initial: state },
      );

      for (const [route, name] of [
        ["/workflows/new", "New workflow"],
        ["/workflows/w1/edit", longName],
      ]) {
        await page.goto(route);
        const heading = page.getByRole("heading", { name, exact: true });
        await expect(heading).toBeVisible();
        const back = page.getByRole("button", {
          name: "Back to Workflows",
          exact: true,
        });
        await expect(back).toHaveText("");
        await expect(back.locator("svg")).toBeVisible();
        await expect(back).toHaveCSS("width", compact ? "44px" : "32px");
        const viewport = page.getByLabel("Scrollable workflow graph");
        await expect(page.getByLabel("Canvas zoom")).toHaveText("100%");
        await expect(
          page.getByRole("region", { name: "TRUE branch" }),
        ).toBeVisible();
        await expect(
          page.getByRole("region", { name: "FALSE branch" }),
        ).toBeVisible();
        expect(
          await viewport.evaluate(
            (element) => element.scrollWidth - element.clientWidth,
          ),
        ).toBeLessThanOrEqual(1);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        const verifyButton = page.getByRole("button", {
          name: "Validate",
          exact: true,
        });
        const saveButton = page.getByRole("button", {
          name: "Save workflow",
          exact: true,
        });
        const validateBox = (await verifyButton.boundingBox())!;
        const saveBox = (await saveButton.boundingBox())!;
        expect(validateBox.x + validateBox.width).toBeLessThan(saveBox.x);
        expect(saveBox.x + saveBox.width).toBeLessThanOrEqual(width);
        const zoom = (await page
          .getByRole("group", { name: "Canvas controls" })
          .boundingBox())!;
        const canvas = (await viewport.boundingBox())!;
        expect(
          Math.abs(zoom.x + zoom.width / 2 - (canvas.x + canvas.width / 2)),
        ).toBeLessThan(2);

        const details = page.getByRole("button", {
          name: "Workflow details",
          exact: true,
        });
        if (compact) {
          expect(zoom.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
          const builder = page.getByRole("button", {
            name: "Builder",
            exact: true,
          });
          const add = page.getByRole("button", {
            name: "Add steps",
            exact: true,
          });
          const undo = page.getByRole("button", { name: "Undo", exact: true });
          const redo = page.getByRole("button", { name: "Redo", exact: true });
          await expect(
            page.getByText("Tap each step to configure it.", { exact: false }),
          ).toBeVisible();
          const [builderBox, detailsBox, undoBox, redoBox, addBox] =
            await Promise.all(
              [builder, details, undo, redo, add].map((button) =>
                button.boundingBox(),
              ),
            );
          expect(validateBox.height).toBeGreaterThanOrEqual(44);
          expect(saveBox.width).toBeCloseTo(validateBox.width, 0);
          expect(saveBox.y).toBe(validateBox.y);
          expect(builderBox!.x + builderBox!.width).toBeLessThan(detailsBox!.x);
          expect(builderBox!.y + builderBox!.height).toBeLessThan(undoBox!.y);
          expect(undoBox!.x + undoBox!.width).toBeLessThan(redoBox!.x);
          expect(undoBox!.y + undoBox!.height).toBeLessThan(addBox!.y);
          await builder.tap();
          await expect(viewport).toBeFocused();
          await details.tap();
          await expect(
            page.getByRole("dialog", { name: "Workflow details" }),
          ).toBeVisible();
          await page.keyboard.press("Escape");
          await add.tap();
        } else {
          await expect(
            page.getByRole("complementary", { name: "Step configuration" }),
          ).toBeVisible();
          await expect(
            page.getByRole("button", { name: "Add steps", exact: true }),
          ).toHaveCount(0);
        }
        const library = page.getByRole(compact ? "dialog" : "complementary", {
          name: "Step library",
        });
        const search = library.getByRole("searchbox", { name: "Search steps" });
        const categories = library.getByRole("group", {
          name: "Step categories",
        });
        await expect(categories).toBeVisible();
        const tabs = await categories
          .getByRole("button")
          .evaluateAll((buttons) =>
            buttons.map((button) => {
              const range = document.createRange();
              range.selectNodeContents(button);
              const label = range.getBoundingClientRect();
              const bounds = button.getBoundingClientRect();
              return {
                width: bounds.width,
                labelInset: Math.min(
                  label.left - bounds.left,
                  bounds.right - label.right,
                ),
              };
            }),
          );
        expect(tabs).toHaveLength(3);
        for (const tab of tabs) {
          expect(Math.abs(tab.width - tabs[0].width)).toBeLessThan(1);
          expect(tab.labelInset).toBeGreaterThanOrEqual(4);
        }
        await categories.getByRole("button", { name: "Actions" }).click();
        const lastCard = library.getByRole("button", {
          name: "Generate operational report",
        });
        await lastCard.scrollIntoViewIfNeeded();
        await expect(lastCard).toBeInViewport();
        await expect(lastCard).toHaveAttribute("draggable", String(!compact));
        await expect(search).toBeInViewport();
        await expect(categories).toBeInViewport();
      }
    });
  });
}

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

test("condition controls and summaries follow field changes, library clicks and drops", async ({
  page,
}) => {
  await page.goto("/workflows/w1/edit");
  const canvas = page.getByLabel("Scrollable workflow graph");
  const node = canvas.getByRole("button", { name: /^condition /i });
  const inspector = page.getByRole("complementary", {
    name: "Step configuration",
  });
  const library = page.getByRole("complementary", { name: "Step library" });
  const field = inspector.getByLabel("Condition field");
  const operator = inspector.getByLabel("Condition operator");
  const value = inspector.getByLabel("Condition value");
  const numericLabels = [
    "is equal to",
    "is greater than",
    "is less than",
    "is at least",
    "is at most",
  ];

  await expect(node).toContainText("matches every case");
  await node.click();
  await field.selectOption("Case priority");
  await expect(operator.locator("option")).toHaveText(["is", "is not"]);
  await expect(operator).toHaveValue("eq");
  await operator.selectOption({ label: "is not" });
  await value.selectOption("Critical");
  await expect(node).toContainText("is not Critical");

  await field.selectOption("Assigned agent");
  await expect(operator).toHaveValue("neq");
  await expect(value).toHaveValue("");
  await operator.selectOption({ label: "is" });
  await value.selectOption({ label: "Miguel Santos" });
  await expect(node).toContainText("is Miguel Santos");

  await library
    .getByRole("button", { name: "Conditions", exact: true })
    .click();
  await library.getByRole("button", { name: "Case age", exact: true }).click();
  await expect(field).toHaveValue("Case age");
  await expect(operator.locator("option")).toHaveText(numericLabels);
  await expect(operator).toHaveValue("num_eq");
  await expect(value).toHaveValue("");
  await expect(value).toHaveAttribute("type", "number");
  await expect(value).toHaveAttribute("min", "0");
  await expect(value).toHaveAttribute("step", "1");
  await expect(inspector.getByText("days", { exact: true })).toBeVisible();
  await value.fill("7.5");
  await page.getByRole("button", { name: "Validate", exact: true }).click();
  await expect(value).toHaveAttribute("aria-invalid", "true");
  await expect(
    inspector.getByText("Enter a non-negative whole number of days."),
  ).toBeVisible();
  await value.fill("7");
  await operator.selectOption({ label: "is greater than" });
  await expect(node).toContainText("is greater than 7 days");

  await library
    .getByRole("button", { name: "Employee workload", exact: true })
    .dragTo(node);
  await expect(field).toHaveValue("Employee workload");
  await expect(operator).toHaveValue("gt");
  await expect(value).toHaveValue("");
  await expect(value).toHaveAttribute("step", "any");
  await expect(inspector.getByText("%", { exact: true })).toBeVisible();
  await operator.selectOption({ label: "is at least" });
  await value.fill("125.5");
  await expect(node).toContainText("is at least 125.5%");
  await page.getByRole("button", { name: "Validate", exact: true }).click();
  await expect(
    page.getByText("Workflow configuration is valid."),
  ).toBeVisible();

  await field.selectOption("Department");
  await expect(operator).toHaveValue("eq");
  await expect(value).toHaveValue("");
  await value.selectOption({ label: "Customer Advocacy" });
  await expect(node).toContainText("is Customer Advocacy");
});

test("flags an incompatible saved condition and persists an explicit correction", async ({
  page,
}) => {
  const state = makeSeed();
  const legacy = state.workflows[0];
  legacy.operator = "greater than";
  legacy.active = false;
  await page.addInitScript(
    ({ key, initial }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(initial));
    },
    { key: WORKFLOW_STORAGE, initial: state },
  );
  const getStored = () =>
    page.evaluate(
      ({ key, id }) => {
        const data = JSON.parse(localStorage.getItem(key)!);
        return data.workflows.find(
          (workflow: { id: string }) => workflow.id === id,
        );
      },
      { key: WORKFLOW_STORAGE, id: legacy.id },
    );

  await page.goto("/workflows");
  const row = page.getByRole("row", { name: /workload-based assignment/i });
  await expect(row.getByText(/condition needs correction/i)).toBeVisible();
  const activate = page.getByRole("alertdialog", {
    name: "Activate workflow?",
  });
  await row.getByRole("button", { name: "Activate", exact: true }).click();
  await activate
    .getByRole("button", { name: "Activate workflow", exact: true })
    .click();
  await expect(activate.getByRole("alert")).toHaveText(
    "Choose a compatible operator for this condition.",
  );
  expect(await getStored()).toMatchObject({
    active: false,
    operator: "greater than",
    value: "Any",
  });
  await activate.getByRole("button", { name: "Cancel", exact: true }).click();

  await row
    .getByRole("link", { name: "Edit Workload-based assignment" })
    .click();
  const save = page.getByRole("button", { name: "Save workflow" });
  const inspector = page.getByRole("complementary", {
    name: "Step configuration",
  });
  const node = page
    .getByLabel("Scrollable workflow graph")
    .getByRole("button", { name: /^condition /i });
  await expect(node).toContainText("Needs attention");
  await node.click();
  await expect(inspector.getByLabel("Condition operator")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await save.click();
  await expect(page).toHaveURL(/\/workflows\/w1\/edit$/);
  expect(await getStored()).toMatchObject({
    active: false,
    operator: "greater than",
  });

  await inspector
    .getByLabel("Condition operator")
    .selectOption({ label: "is not" });
  await expect(node).toContainText("matches no cases");
  await save.click();
  await expect(page).toHaveURL(/\/workflows$/);
  expect(await getStored()).toMatchObject({
    active: false,
    operator: "neq",
    value: "Any",
  });
  await row.getByRole("button", { name: "Activate", exact: true }).click();
  await activate
    .getByRole("button", { name: "Activate workflow", exact: true })
    .click();
  await expect(
    row.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await page.goto("/workflows/w1/edit");
  await expect(node).toContainText("matches no cases");
  await node.click();
  await expect(inspector.getByLabel("Condition operator")).toHaveValue("neq");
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
  const discard = page.getByRole("alertdialog", {
    name: "Discard unsaved changes?",
  });
  const keepEditing = discard.getByRole("button", { name: "Keep editing" });
  const discardChanges = discard.getByRole("button", {
    name: "Discard changes",
  });
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Dashboard" })
    .click();
  await expect(discard).toContainText("the workflow");
  await expect(keepEditing).toBeFocused();
  await keepEditing.click();
  await expect(page).toHaveURL("/workflows/new");
  await expect(page.getByLabel("Workflow name")).toHaveValue("Unsaved name");

  await page.evaluate(() => history.back());
  await expect(discard).toBeVisible();
  await keepEditing.click();
  await expect(page).toHaveURL("/workflows/new");
  await expect(page.getByLabel("Workflow name")).toHaveValue("Unsaved name");

  await page.getByRole("button", { name: "Back to Workflows" }).click();
  await expect(discard).toBeVisible();
  await keepEditing.click();
  await expect(page.getByLabel("Workflow name")).toHaveValue("Unsaved name");
  await page.evaluate(() => history.back());
  await discardChanges.click();
  await expect(page).toHaveURL("/workflows");
  await page.evaluate(() => history.forward());
  await expect(page).toHaveURL("/workflows/new");
  await expect(page.getByLabel("Workflow name")).toHaveValue("");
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
    const yes = page.getByRole("region", { name: "TRUE branch" });
    const no = page.getByRole("region", { name: "FALSE branch" });
    const library = page.getByRole("dialog", { name: "Step library" });
    const drawer = page.getByRole("dialog", { name: "Action configuration" });
    await page.getByRole("button", { name: "Add steps" }).tap();
    await library.getByRole("button", { name: "Actions", exact: true }).tap();
    await library.getByRole("button", { name: "Change case priority" }).tap();
    await library.getByRole("button", { name: "Add to TRUE" }).tap();
    await drawer.getByLabel("Priority").selectOption("Critical");
    await page.keyboard.press("Escape");
    await yes
      .getByRole("button", { name: /action change case priority/i })
      .tap();
    await expect(drawer.getByLabel("Priority")).toHaveValue("Critical");
    await page.keyboard.press("Escape");

    await no.getByRole("button", { name: "Add action to FALSE" }).tap();
    await library
      .getByRole("button", { name: "Notify assigned employee" })
      .tap();
    await drawer
      .getByLabel("Notification message")
      .fill("Check the assigned case");
    await drawer.getByRole("button", { name: "Duplicate" }).click();
    await drawer.getByRole("button", { name: "Move up" }).tap();
    await expect(
      drawer.getByRole("button", { name: "Move up" }),
    ).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(no.locator(".workflow-node-card")).toHaveCount(2);
    await expect(
      page.getByRole("button", { name: "Save workflow" }),
    ).toBeVisible();
    const zoom = page.getByLabel("Canvas zoom");
    await page.getByRole("button", { name: "Zoom in", exact: true }).tap();
    await expect(zoom).toHaveText("110%");
    await page.getByRole("button", { name: "Fit workflow to view" }).tap();
    await expect(zoom).not.toHaveText("110%");
    await page.getByRole("button", { name: "Reset and center canvas" }).tap();
    await expect(zoom).toHaveText("100%");
    await page.screenshot({
      path: testInfo.outputPath("workflow-builder-mobile-dark.png"),
    });
  });
});
