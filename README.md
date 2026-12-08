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

The first visit creates 360 cases across seven months, 12 employee identities, four departments, five partner offices, 30 endorsements, 25 follow-ups, 20 pending tasks, six workflows, and ten historical reports. Dates are anchored at first initialization and remain stable after refresh.

## Demonstrate the application

Start with the Administrator demo identity. Create a case from Cases, then use its detail panel to manage assignment, investigation, endorsements, follow-ups, office responses, resolution, and closure. Review linked actions in Action Center, generate reports in Reports & Analytics, and explore staffing in Forecasting & Capacity.

The profile menu switches between all five roles. The profile dialog can switch to any active employee, including individual agents. Cases and endorsements remain scoped to the selected agent or partner office. These checks demonstrate UI behavior; they are not production authorization.

The workspace has 10 modules grouped by function. Each role sees the modules it can view.

| Navigation group | Modules |
| --- | --- |
| Workspace | Dashboard, Cases, Action Center |
| Operations | Endorsements, Team Management, Forecasting & Capacity |
| Automation & Insights | Workflows, Reports & Analytics |
| Administration | User Management, Settings |

Cases support table and Kanban views, advanced filters, sorting, columns, pagination, validated creation/editing, bulk updates, a six-tab case panel, notes, files, resolution, and reopening. Other modules use the same case state and activity history.

**Reset Demo Data** is available only in Administrator Settings. It requires confirmation and replaces all local edits, reports, attachments, scenarios, and settings. A JSON backup can be downloaded before resetting. Unreadable storage also offers confirmed recovery.

The header's **Your profile** and Settings reuse the same self-profile editor. Every role may update its own name and email without account-management access. User Management owns account roles, activation, departments, and office assignments; Team Management owns availability, capacity, and operational schedules.

## Calculations and persistence

- Receipt and resolution event counts use the selected reporting period. Resolution counts include a case once even if multiple resolutions occur in the period.
- Pending, aging, status distribution, and overdue counts use state reconstructed at the cutoff. Current ranges stop at the current time; historical ranges stop at period end.
- Resolution rate is the percentage of cases received during the period that are resolved or closed by the cutoff. It is a cohort measure, distinct from period resolution throughput.
- Average resolution time is elapsed calendar time from receipt to the latest resolution event within the period.
- SLA compliance excludes cases with no applicable policy. Policies are snapshotted on case creation. Calendar and configured business weekdays are supported; holidays are not integrated.
- Workload is active assigned cases divided by configured daily case capacity. It represents current case load, not a timesheet.
- Forecasting uses a trailing daily moving average, including zero-volume days. Historical rolling MAE measures error when sufficient history exists. This is not AI or machine learning.
- Staffing follows the brief's productive-minute, backlog-clearance, utilization, and rounded-up headcount formulas. The included example yields 14.4 cases per employee, 72 team capacity, 11 required employees, and a shortage of six.
- Staffing scenarios initialize from the current forecast, backlog, configured working time, and available active agents. **Restore example** loads the original example above. Editing or saving a scenario never changes employee records; configured daily employee capacity is shown separately.
- Dashboard reporting and case drill-downs share historical populations and retain date, department, and employee filters. The compact Action Center always shows current obligations, independently of historical reporting dates. Management drill-downs open authorized Reports views.
- Action Center distinguishes derived case/endorsement reminders from stored scheduled actions. Case-count cards select only case reminders. Approaching deadlines use the configured hour threshold; Upcoming covers the complete next seven days. The sidebar badge counts distinct current overdue cases.

The versioned `casetrack.demo.v1` local-storage key contains the shared dataset, identity, preferences, reports, and settings. Browser storage failure is surfaced without discarding in-memory changes. Invalid saved data offers backup and reset recovery. Use a consistent local host/port: `localhost` and `127.0.0.1` have separate browser storage.

On the first successful load of a workspace that contains retired Process Documentation data, CaseTrack archives the process records, improvement and revision history, and former role grants in `casetrack.demo.v1.processes-backup`. It then removes those fields from the active dataset. Old `/processes` bookmarks open the first module the current role can view. If migration fails, use **Download backup** to save the original dataset before retrying.

To export the archive, open the browser's developer tools for the CaseTrack tab. Find the site's **Local Storage** under **Application** or **Storage**, copy the full value of `casetrack.demo.v1.processes-backup`, and save it as `casetrack-processes-backup.json`. The JSON contains an array of snapshots with the original seed date, process records when available, and retired grants by role. Export the archive before clearing site data or switching browsers.

## Imports, exports, and automation

CSV import is available from Cases. Preview valid and rejected rows before importing. A template is available in the preview dialog. Supported headers are `Subject`, `Description`, `First Name`, `Last Name`, `Email`, `Phone`, `Category`, `Priority`, `Source`, `Department`, `Agent`, `Date Received`, and `Deadline`. Department/agent names or IDs are accepted; date values should be ISO timestamps. Import at most 1,000 rows at a time.

Cases, forecasts, staffing results, and reports support CSV export. Reports additionally support actual XLSX downloads and browser **Print / Save as PDF**. PDF uses the browser print dialog and includes the full report table. Historical reports preserve their generated data snapshot.

Attachments support PNG, JPEG, GIF, WebP, PDF, and plain text. The browser-only cap is 512 KiB per file and 2 MiB total. Contents persist locally; images and PDFs can be previewed.

Active event workflows change sample records when their triggering case command succeeds. The separate **Testing & Simulation** tab contains **Run Test**, which changes the selected fictional record, and **Run due workflows**, which accepts a Manila timestamp. Due runs simulate deadline rules, each pending follow-up, weekly workflows, and daily/weekly/monthly report schedules once per occurrence. Reports owns report timing and formats; scheduled workflow report actions reference those schedules and share occurrence deduplication. Older scheduled-report rules are linked to matching schedules or preserved as new schedule references without resetting storage. Scheduled reports cover the preceding completed calendar period. No work runs while the browser is closed. Notifications are in-app only; no emails are sent.

In Reports, **Save report snapshot** preserves a frozen history record; **Export preview** downloads the configured preview without adding history. Module quick exports include all searched and filtered records across pages. Scoped roles cannot open legacy report snapshots whose source scope cannot be verified; those snapshots remain stored for authorized broader roles.

## Validation

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Domain tests cover seed requirements, historical states, dates, lifecycle rules, linked-case effects, permissions, simulation deduplication, forecasting, and staffing. Browser acceptance tests cover module navigation, responsive layouts, themes, circular profile avatars, case creation, notes, attachments, persistence, CSV export, the case lifecycle through endorsement and reporting, staffing inputs, and role restrictions. Browser screenshots are written to `artifacts/`; Playwright failures retain traces in `test-results/`.

## Structure

- `src/lib/`: typed data model, connected seed, Manila dates, calculations, transactional commands, workflow engine, persistence, and exports.
- `src/components/`: application shell, shared controls, forms, and module views.
- `src/components/ui/`: owned shadcn/ui Radix components.
- `src/app/`: shared Next.js layout and routes; state and operations execute in the browser.
- `e2e/`: Playwright acceptance scenarios.

Built with Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, Lucide, Recharts, TanStack Table, React Hook Form, Zod, Papa Parse, and write-excel-file. The initial build uses no real customer data or external operational services.
