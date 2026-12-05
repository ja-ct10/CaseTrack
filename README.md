# CaseTrack

A fully interactive, browser-only demonstration of customer advocacy and case resolution operations. Every record is fictional. No API keys, database, sign-in service, or production backend is required.

## Run locally

Requires Node.js 22.19+ and npm.

```powershell
npm install
npm run dev
```

Open http://localhost:3000. For a production-mode local run:

```powershell
npm run build
npm start
```

The first visit creates 360 cases across seven months, 12 employee identities, four departments, five partner offices, 30 endorsements, 25 follow-ups, 20 pending tasks, six workflows, ten historical reports, and five documented processes. Dates are anchored at first initialization and remain stable after refresh.

## Demonstrate the application

Start with the Administrator demo identity. Use **Explore the full case journey** in the sidebar to walk through a billing concern, assignment, investigation, endorsement, follow-up, office response, resolution, closure, dashboard updates, report generation, and forecasting. Close the case panel after reviewing it to continue the guide.

The profile menu switches between all five roles. The profile dialog can switch to any active employee, including individual agents. Cases and endorsements remain scoped to the selected agent or partner office. These checks demonstrate UI behavior; they are not production authorization.

All 11 navigation modules are functional. Cases support table and Kanban views, advanced filters, sorting, columns, pagination, validated creation/editing, bulk updates, a six-tab case panel, notes, files, resolution, and reopening. Other modules use the same case state and activity history.

**Reset Demo Data** is available in Settings and the Administrator profile menu. It requires confirmation and replaces all local edits, reports, attachments, scenarios, and settings. A JSON backup can be downloaded before resetting.

## Calculations and persistence

- Receipt and resolution event counts use the selected reporting period. Resolution counts include a case once even if multiple resolutions occur in the period.
- Pending, aging, status distribution, and overdue counts use state reconstructed at the cutoff. Current ranges stop at the current time; historical ranges stop at period end.
- Resolution rate is the percentage of cases received during the period that are resolved or closed by the cutoff. It is a cohort measure, distinct from period resolution throughput.
- Average resolution time is elapsed calendar time from receipt to the latest resolution event within the period.
- SLA compliance excludes cases with no applicable policy. Policies are snapshotted on case creation. Calendar and configured business weekdays are supported; holidays are not integrated.
- Workload is active assigned cases divided by configured daily case capacity. It represents current case load, not a timesheet.
- Forecasting uses a trailing daily moving average, including zero-volume days. Historical rolling MAE measures error when sufficient history exists. This is not AI or machine learning.
- Staffing follows the brief's productive-minute, backlog-clearance, utilization, and rounded-up headcount formulas. The default example yields 14.4 cases per employee, 72 team capacity, 11 required employees, and a shortage of six.

The versioned `casetrack.demo.v1` local-storage key contains the shared dataset, identity, preferences, reports, and settings. Browser storage failure is surfaced without discarding in-memory changes. Invalid saved data offers backup and reset recovery. Use a consistent local host/port: `localhost` and `127.0.0.1` have separate browser storage.

## Imports, exports, and automation

CSV import is available from Cases. Preview valid and rejected rows before importing. A template is available in the preview dialog. Supported headers are `Subject`, `Description`, `First Name`, `Last Name`, `Email`, `Phone`, `Category`, `Priority`, `Source`, `Department`, `Agent`, `Date Received`, and `Deadline`. Department/agent names or IDs are accepted; date values should be ISO timestamps. Import at most 1,000 rows at a time.

Cases, forecasts, staffing results, and reports support CSV export. Reports additionally support actual XLSX downloads and browser **Print / Save as PDF**. PDF uses the browser print dialog and includes the full report table. Historical reports preserve their generated data snapshot.

Attachments support PNG, JPEG, GIF, WebP, PDF, and plain text. The browser-only cap is 512 KiB per file and 2 MiB total. Contents persist locally; images and PDFs can be previewed.

Active event workflows change sample records when their triggering case command succeeds. **Run Test** changes the selected fictional record and records success, failure, or skip details. **Run due workflows** accepts a Manila timestamp and simulates deadline rules, follow-ups, weekly workflows, and daily/weekly/monthly report schedules once per occurrence. No work runs while the browser is closed. Notifications are in-app only; no emails are sent.

## Validation

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Domain tests cover seed requirements, historical states, dates, lifecycle rules, linked-case effects, permissions, simulation deduplication, forecasting, and staffing. Browser acceptance tests cover module navigation, laptop/mobile containment, themes, case creation, notes, attachments, persistence, CSV export, the guided billing journey, staffing inputs, and role restrictions. Browser screenshots are written to `artifacts/`; Playwright failures retain traces in `test-results/`.

## Structure

- `src/lib/`: typed data model, connected seed, Manila dates, calculations, transactional commands, workflow engine, persistence, and exports.
- `src/components/`: application shell, shared controls, forms, and module views.
- `src/components/ui/`: owned shadcn/ui Radix components.
- `src/app/`: shared Next.js layout and routes; state and operations execute in the browser.
- `e2e/`: Playwright acceptance scenarios.

Built with Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, Lucide, Recharts, TanStack Table, React Hook Form, Zod, Papa Parse, and write-excel-file. The initial build uses no real customer data or external operational services.
