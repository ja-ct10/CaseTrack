import { reportData } from "./selectors";
import {
  CATEGORIES,
  MODULES,
  PERMISSIONS,
  ROLES,
  SOURCES,
  type AppState,
  type CaseEvent,
  type CaseRecord,
  type Employee,
  type Status,
} from "./types";
import { DAY, addDays, iso, localDay, slaDeadline } from "./dates";
export function makeSeed(now = Date.now()): AppState {
  let seed = 727;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const departments = [
    { id: "d1", name: "Customer Advocacy", color: "#2563eb" },
    { id: "d2", name: "Billing Resolution", color: "#7c3aed" },
    { id: "d3", name: "Technical Services", color: "#0891b2" },
    { id: "d4", name: "Account Services", color: "#d97706" },
  ];
  const names = [
    "Alex Rivera",
    "Sofia Mendoza",
    "Miguel Santos",
    "Isabel Cruz",
    "Daniel Reyes",
    "Amara Castillo",
    "Gabriel Ramos",
    "Lia Navarro",
    "Rafael Torres",
    "Elena Flores",
    "Nico Garcia",
    "Celine Aquino",
  ];
  const employees: Employee[] = names.map((name, i) => ({
    id: "u" + (i + 1),
    name,
    email: name.toLowerCase().replace(" ", ".") + "@casetrack.example",
    role:
      i === 0
        ? "Administrator"
        : i === 1
          ? "CCR Supervisor"
          : i === 10
            ? "Partner Office Staff"
            : i === 11
              ? "Management"
              : "CCR Agent",
    departmentId: "d" + ((i % 4) + 1),
    officeId: i === 10 ? "o1" : undefined,
    availability: i === 7 ? "On Leave" : i === 5 ? "Busy" : "Available",
    capacity: 8 + (i % 5),
    active: true,
    schedule: "Monday–Friday, 08:00–17:00",
  }));
  const offices = [
    "Billing Operations",
    "Network Operations",
    "Customer Accounts",
    "Field Services",
    "Compliance Office",
  ].map((name, i) => ({
    id: "o" + (i + 1),
    name,
    contact: [
      "Nico Garcia",
      "Bea Valdez",
      "Paolo Lim",
      "Mara Tan",
      "Adrian Sy",
    ][i],
    email: "office" + (i + 1) + "@partner.example",
    phone: "09XX XXX 10" + (10 + i),
  }));
  const policies = CATEGORIES.flatMap((category, i) =>
    (["Low", "Medium", "High", "Critical"] as const).map((priority, j) => ({
      id: `sla-${i}-${j}`,
      category,
      priority,
      days: [7, 5, 3, 1][j],
      mode: i % 3 === 0 ? ("business" as const) : ("calendar" as const),
      enabled: true,
    })),
  );
  const permissions = Object.fromEntries(
    ROLES.map((role) => [
      role,
      Object.fromEntries(
        MODULES.map((module) => {
          let allowed: readonly string[] = [];
          if (role === "Administrator") allowed = PERMISSIONS;
          if (role === "CCR Supervisor")
            allowed = ["users", "settings"].includes(module) ? [] : PERMISSIONS;
          if (role === "CCR Agent")
            allowed = [
              "dashboard",
              "cases",
              "actions",
              "endorsements",
            ].includes(module)
              ? ["View", "Create", "Edit", "Export"]
              : [];
          if (role === "Partner Office Staff")
            allowed = ["cases", "endorsements"].includes(module)
              ? ["View", "Edit"]
              : [];
          if (role === "Management")
            allowed = [
              "dashboard",
              "team",
              "forecasting",
              "reports",
              "processes",
            ].includes(module)
              ? ["View", "Export"]
              : [];
          return [module, allowed];
        }),
      ),
    ]),
  ) as AppState["permissions"];
  const first = [
    "Ari",
    "Camille",
    "Ethan",
    "Mika",
    "Enzo",
    "Dara",
    "Lucas",
    "Tala",
    "Noel",
    "Sam",
    "Iris",
    "Jules",
    "Kian",
    "Luna",
    "Marco",
    "Thea",
  ];
  const last = [
    "Dela Rosa",
    "Villanueva",
    "Mercado",
    "Alonzo",
    "Bautista",
    "Pascual",
    "Salazar",
    "Domingo",
    "Velasco",
    "Soriano",
    "Agustin",
    "Rosales",
  ];
  const subjects = [
    "Unexpected adjustment on monthly bill",
    "Intermittent service during evening hours",
    "Connection needs technical inspection",
    "Update registered account information",
    "Follow-up on unresolved service concern",
    "Payment not reflected in account",
    "Request for service relocation",
    "Clarification on account coverage",
    "Request for supporting documentation",
  ];
  const cases: CaseRecord[] = [];
  const events: CaseEvent[] = [];
  function event(
    c: CaseRecord,
    at: string,
    kind: string,
    text: string,
    status: Status,
  ) {
    events.push({
      id: "ev" + (events.length + 1),
      caseId: c.id,
      at,
      actorId: c.agentId || "u2",
      kind,
      text,
      snapshot: {
        status,
        agentId: status === "New" ? "" : c.agentId,
        departmentId: c.departmentId,
        priority: c.priority,
      },
    });
  }
  for (let i = 0; i < 360; i++) {
    const age =
      i < 260 ? 31 + Math.floor(random() * 181) : Math.floor(random() * 30);
    const receivedAt = iso(
      now - age * DAY - (1 + Math.floor(random() * 6)) * 3600000,
    );
    const category = CATEGORIES[i % 9];
    const priority = (["Low", "Medium", "High", "Critical"] as const)[
      i % 13 === 0 ? 3 : i % 4
    ];
    const departmentId = "d" + ((i % 4) + 1);
    const eligible = employees.filter(
      (u) => u.role === "CCR Agent" && u.departmentId === departmentId,
    );
    const agent =
      eligible[Math.floor(random() * eligible.length)] || employees[2];
    let status: Status =
      age > 30
        ? random() > 0.12
          ? i % 3
            ? "Closed"
            : "Resolved"
          : (["Pending", "In Progress", "Endorsed"][i % 3] as Status)
        : (
            [
              "New",
              "Assigned",
              "In Progress",
              "Pending",
              "Endorsed",
              "Resolved",
              "Closed",
              "Reopened",
            ] as const
          )[i % 8];
    if (age === 0 && ["Resolved", "Closed", "Reopened"].includes(status))
      status = "In Progress";
    const sla = policies.find(
      (p) => p.category === category && p.priority === priority,
    )!;
    const c: CaseRecord = {
      id: `CCR-${new Date(receivedAt).getFullYear()}-${String(i + 1).padStart(4, "0")}`,
      subject:
        subjects[i % 9] + (i % 4 === 0 ? " · reference " + (1000 + i) : ""),
      description:
        "The customer reported this concern through " +
        SOURCES[i % 5].toLowerCase() +
        ". Review the account history, coordinate with the responsible team, and provide a clear update on the corrective action.",
      firstName: first[i % first.length],
      lastName: last[(i * 7) % last.length],
      email: `customer${i + 1}@example.com`,
      phone: "09XX XXX " + String(1000 + i),
      category,
      source: SOURCES[i % 5],
      priority,
      status,
      agentId: status === "New" ? "" : agent.id,
      departmentId,
      receivedAt,
      dueAt: slaDeadline(receivedAt, sla),
      sla: i % 19 === 0 ? null : { ...sla },
      createdBy: "u2",
    };
    event(c, receivedAt, "created", "Case received via " + c.source, "New");
    if (status !== "New")
      event(
        c,
        iso(new Date(receivedAt).getTime() + 600000),
        "assigned",
        "Assigned to " + agent.name,
        "Assigned",
      );
    if (!["New", "Assigned"].includes(status))
      event(
        c,
        iso(new Date(receivedAt).getTime() + 1200000),
        "status",
        "Investigation started",
        "In Progress",
      );
    if (["Resolved", "Closed", "Reopened"].includes(status)) {
      c.resolvedAt = iso(
        Math.min(
          now - 3600000,
          new Date(receivedAt).getTime() + (1 + random() * 6) * DAY,
        ),
      );
      c.resolution = {
        summary:
          "Concern verified and corrective action completed with the responsible office.",
        rootCause:
          i % 2 ? "Account posting delay" : "Service configuration mismatch",
        finalAction:
          "Updated records and confirmed the outcome with the customer.",
        closingNotes: "Customer informed of the resolution.",
      };
      event(c, c.resolvedAt, "resolved", c.resolution.summary, "Resolved");
      if (status === "Closed") {
        c.closedAt = iso(
          Math.min(now, new Date(c.resolvedAt).getTime() + 3600000),
        );
        event(
          c,
          c.closedAt,
          "closed",
          "Resolution confirmed; case closed",
          "Closed",
        );
      }
      if (status === "Reopened")
        event(
          c,
          iso(Math.min(now, new Date(c.resolvedAt).getTime() + 1800000)),
          "reopened",
          "Customer requested additional review",
          "Reopened",
        );
    } else if (["Pending", "Endorsed"].includes(status))
      event(
        c,
        iso(new Date(receivedAt).getTime() + 1800000),
        "status",
        status === "Pending"
          ? "Awaiting customer clarification"
          : "Referred to partner office",
        status,
      );
    cases.push(c);
  }
  const active = cases.filter(
    (c) => !["Resolved", "Closed"].includes(c.status),
  );
  const endorsements: AppState["endorsements"] = Array.from(
    { length: 30 },
    (_, i) => {
      const endorsedFirst = [
        ...active.filter((c) => c.status === "Endorsed"),
        ...active.filter((c) => c.status !== "Endorsed"),
      ];
      const c = endorsedFirst[i % endorsedFirst.length];
      const createdAt = iso(
        Math.min(now, new Date(c.receivedAt).getTime() + 3600000),
      );
      const status = (
        [
          "Pending",
          "Acknowledged",
          "In Progress",
          "Responded",
          "Completed",
        ] as const
      )[i % 5];
      if (["Pending", "Acknowledged", "In Progress"].includes(status)) {
        c.status = "Endorsed";
        event(
          c,
          createdAt,
          "status",
          "Partner endorsement created",
          "Endorsed",
        );
      }
      return {
        id: "END-" + String(i + 1).padStart(4, "0"),
        caseId: c.id,
        officeId: "o" + ((i % 5) + 1),
        endorsedBy: "u2",
        reason:
          "Please verify the underlying records and recommend the corrective action.",
        createdAt,
        dueAt: addDays(createdAt, 3),
        lastFollowUp:
          i % 2
            ? iso(Math.min(now, new Date(createdAt).getTime() + DAY))
            : undefined,
        status,
        response: ["Responded", "Completed"].includes(status)
          ? "Records verified. Adjustment is approved for processing."
          : "",
        respondedAt: ["Responded", "Completed"].includes(status)
          ? iso(Math.min(now, new Date(createdAt).getTime() + 2 * DAY))
          : undefined,
      };
    },
  );
  const actions: AppState["actions"] = Array.from({ length: 53 }, (_, i) => {
    const c = active[(i * 3) % active.length];
    return {
      id: "ACT-" + String(i + 1).padStart(4, "0"),
      caseId: c.id,
      title:
        i < 25
          ? "Follow up with the responsible office"
          : i < 45
            ? "Review records and update customer"
            : "Confirm resolution outcome",
      type: i < 25 ? "Follow-up" : i < 49 ? "Task" : "Escalation",
      agentId: c.agentId || "u3",
      departmentId: c.departmentId,
      priority: c.priority,
      dueAt: iso(now + ((i % 9) - 3) * DAY + (i % 4) * 3600000),
      status: i >= 45 ? "Completed" : "Pending",
      completedAt: i >= 45 ? iso(now - DAY) : undefined,
      notes: "",
    };
  });
  const workflows: AppState["workflows"] = [
    {
      id: "w1",
      name: "Workload-based assignment",
      description:
        "Assign new cases to an available employee in the responsible department.",
      trigger: "New case received",
      field: "Department",
      operator: "is",
      value: "Any",
      yes: [{ type: "Assign case to agent", value: "Suggested agent" }],
      no: [],
      active: true,
      createdBy: "u2",
      schedule: "",
    },
    {
      id: "w2",
      name: "Overdue case escalation",
      description:
        "Bring unresolved, overdue cases to the supervisor’s attention.",
      trigger: "Case becomes overdue",
      field: "SLA status",
      operator: "equals",
      value: "Overdue",
      yes: [
        { type: "Escalate case", value: "" },
        { type: "Notify supervisor", value: "Overdue case needs attention" },
      ],
      no: [],
      active: true,
      createdBy: "u2",
      schedule: "",
    },
    {
      id: "w3",
      name: "Follow-up reminder",
      description: "Remind employees when an incomplete follow-up becomes due.",
      trigger: "Follow-up date reached",
      field: "Case status",
      operator: "is",
      value: "Unresolved",
      yes: [
        {
          type: "Notify assigned employee",
          value: "A scheduled follow-up is due",
        },
      ],
      no: [],
      active: true,
      createdBy: "u2",
      schedule: "",
    },
    {
      id: "w4",
      name: "Weekly operational report",
      description:
        "Generate last week’s operational summary. Scheduling is simulated.",
      trigger: "Scheduled time reached",
      field: "Department",
      operator: "is",
      value: "Any",
      yes: [
        {
          type: "Generate operational report",
          value: "Weekly Performance Report",
        },
      ],
      no: [],
      active: true,
      createdBy: "u2",
      schedule: "Monday 08:00",
    },
    {
      id: "w5",
      name: "Critical case alert",
      description: "Notify the supervisor when a critical case is received.",
      trigger: "New case received",
      field: "Case priority",
      operator: "equals",
      value: "Critical",
      yes: [{ type: "Notify supervisor", value: "Critical case received" }],
      no: [],
      active: true,
      createdBy: "u2",
      schedule: "",
    },
    {
      id: "w6",
      name: "Partner response follow-through",
      description: "Create a review action when a partner office responds.",
      trigger: "Endorsement response received",
      field: "Case status",
      operator: "is",
      value: "Unresolved",
      yes: [
        {
          type: "Create action item",
          value: "Review partner response and record resolution",
        },
      ],
      no: [],
      active: true,
      createdBy: "u2",
      schedule: "",
    },
  ];
  const processes: AppState["processes"] = [
    "Customer Concern Intake",
    "Billing Concern Resolution",
    "Partner Office Endorsement",
    "Case Escalation and Follow-up",
    "Operational Report Preparation",
  ].map((name, i) => ({
    id: "p" + (i + 1),
    name,
    departmentId: "d" + ((i % 4) + 1),
    ownerId: "u" + (i + 2),
    description:
      "Standardize " +
      name.toLowerCase() +
      " to improve turnaround, accountability, and visibility.",
    status: i === 0 ? "Improved" : i % 2 ? "Under Review" : "Documented",
    reviewedAt: iso(now - (i + 1) * 7 * DAY),
    asIs: [
      "Customer concern received",
      "Manual recording",
      "Manual assignment",
      "Manual follow-up",
      "Case resolution",
      "Manual report preparation",
    ],
    toBe: [
      "Customer concern received",
      "Centralized case recording",
      "Workload-based assignment",
      "Automated monitoring and follow-up",
      "Case resolution",
      "Automated reporting",
    ],
    documents: "Case intake form, supporting account records, partner response",
    manual:
      "Copying case details between spreadsheets and sending follow-up emails.",
    problems: "No shared view of ownership or outstanding partner responses.",
    redundant: "Re-entering case details during weekly consolidation.",
    improvements: [
      {
        id: "imp" + i,
        gap: "Repeated manual consolidation",
        solution: "Use the shared case dataset and scheduled report preview",
        ownerId: "u2",
        priority: i % 2 ? "High" : "Medium",
        dueAt: iso(now + (i + 1) * 5 * DAY),
        status: i === 0 ? "Implemented" : i % 2 ? "In Progress" : "Planned",
      },
    ],
    revisions: [
      {
        at: iso(now - (i + 1) * 7 * DAY),
        by: "u2",
        text: "Initial review and process mapping completed.",
      },
    ],
  }));
  const state: AppState = {
    version: 1,
    seededAt: iso(now),
    currentUserId: "u1",
    theme: "light",
    departments,
    offices,
    employees,
    cases,
    events,
    actions,
    endorsements,
    files: [],
    workflows,
    executions: [],
    notices: [],
    reports: [],
    schedules: [
      {
        id: "sch1",
        name: "Monday operations briefing",
        type: "Weekly Performance Report",
        frequency: "Weekly",
        day: "Monday",
        time: "08:00",
        recipients: "supervisor@casetrack.example",
        format: "CSV",
        active: true,
      },
    ],
    processes,
    policies,
    categories: [...CATEGORIES],
    sources: [...SOURCES],
    permissions,
    settings: {
      organization: "Customer Advocacy & Case Resolution",
      timezone: "Asia/Manila",
      workingDays: [1, 2, 3, 4, 5],
      hours: 6,
      productive: 80,
      thresholds: [60, 85, 100],
      approachingHours: 24,
      notifications: {
        Assignments: true,
        Deadlines: true,
        Endorsements: true,
        Workflows: true,
        Reports: true,
      },
      reportFooter: "CaseTrack • Fictional demonstration data • Asia/Manila",
    },
    scenarios: [],
    audit: [],
  };
  state.notices = active.slice(-12).map((c, i) => ({
    id: "n" + i,
    userId: i % 2 ? "u1" : c.agentId || "u1",
    title:
      i % 3 === 0
        ? "Case requires attention"
        : i % 3 === 1
          ? "Upcoming follow-up"
          : "Partner response recorded",
    text: c.subject,
    caseId: c.id,
    at: iso(now - i * 3600000),
    read: i > 7,
    category: i % 3 === 2 ? "Endorsements" : "Deadlines",
  }));
  state.reports = Array.from({ length: 10 }, (_, i) => {
    const selected = cases.filter(
      (c) =>
        c.receivedAt >= addDays(iso(now), -(i + 1) * 7) &&
        c.receivedAt <= addDays(iso(now), -i * 7),
    );
    return {
      id: "r" + i,
      config: {
        name: "Weekly operations · " + localDay(now - i * 7 * DAY),
        type: "Weekly Performance Report",
        from: localDay(now - (i + 1) * 7 * DAY),
        to: localDay(now - i * 7 * DAY),
        departmentId: "",
        agentId: "",
        category: "",
        status: "",
        priority: "",
        columns: ["Case ID", "Subject", "Status", "Priority", "Department"],
        charts: true,
      },
      at: iso(now - i * 7 * DAY),
      by: "u2",
      format: "CSV",
      status: "Ready",
      rows: selected.map((c) => ({
        "Case ID": c.id,
        Subject: c.subject,
        Status: c.status,
        Priority: c.priority,
        Department: departments.find((d) => d.id === c.departmentId)!.name,
      })),
      metrics: {
        "Incoming cases": selected.length,
        "Resolved cases": selected.filter((c) =>
          ["Resolved", "Closed"].includes(c.status),
        ).length,
      },
    };
  });
  state.reports = state.reports.map((report) => ({
    ...report,
    ...reportData(state, report.config),
  }));
  state.audit = [
    {
      id: "seed",
      at: iso(now),
      by: "u1",
      text: "Fictional demonstration dataset initialized.",
    },
  ];
  return state;
}
