import type { AppState, ReportSchedule } from "./types";
import { DAY, iso, localDay, periodRange, startOfDay } from "./dates";

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

// Add references to old version-1 records without replacing their IDs or history.
export function normalizeReportSchedules(s: AppState) {
  for (const w of s.workflows) {
    if (w.trigger !== "Scheduled time reached") continue;
    for (const [branch, actions] of [
      ["yes", w.yes],
      ["no", w.no],
    ] as const) {
      actions.forEach((action, index) => {
        if (
          action.type !== "Generate operational report" ||
          action.reportScheduleId
        )
          return;
        const [day = "Monday", time = "08:00"] = w.schedule.split(" ");
        let schedule = s.schedules.find(
          (r) =>
            r.type === (action.value || "Weekly Performance Report") &&
            r.frequency === "Weekly" &&
            r.day === day &&
            r.time === time,
        );
        if (!schedule) {
          schedule = {
            id: `report-${w.id}-${branch}-${index}`,
            name: w.name,
            type: action.value || "Weekly Performance Report",
            frequency: "Weekly",
            day,
            time,
            recipients:
              s.employees.find((u) => u.id === w.createdBy)?.email ||
              "supervisor@casetrack.example",
            format: "CSV",
            active: w.active,
          };
          s.schedules.push(schedule);
        }
        action.reportScheduleId = schedule.id;
      });
    }
  }
  return s;
}

export function scheduleOccurrence(schedule: ReportSchedule, time: string) {
  const today = localDay(time);
  let day = today;
  if (schedule.frequency === "Weekly") {
    const weekday = new Date(today + "T12:00:00+08:00").getUTCDay();
    day = localDay(
      Date.parse(startOfDay(today)) -
        ((weekday - WEEKDAYS.indexOf(schedule.day) + 7) % 7) * DAY,
    );
  } else if (schedule.frequency === "Monthly") {
    day = today.slice(0, 8) + String(Number(schedule.day)).padStart(2, "0");
  }
  let at = iso(day + "T" + schedule.time + ":00+08:00");
  if (at > time) {
    if (schedule.frequency === "Monthly") {
      const date = new Date(day + "T12:00:00+08:00");
      date.setUTCMonth(date.getUTCMonth() - 1);
      day = localDay(date.getTime());
    } else
      day = localDay(
        Date.parse(startOfDay(day)) -
          (schedule.frequency === "Weekly" ? 7 : 1) * DAY,
      );
    at = iso(day + "T" + schedule.time + ":00+08:00");
  }
  let range = periodRange("Today", Date.parse(at) - DAY);
  if (schedule.frequency === "Weekly") {
    const monday = periodRange("Weekly", Date.parse(at)).from;
    range = {
      from: localDay(Date.parse(startOfDay(monday)) - 7 * DAY),
      to: localDay(Date.parse(startOfDay(monday)) - DAY),
    };
  }
  if (schedule.frequency === "Monthly") {
    const previousEnd = Date.parse(startOfDay(day.slice(0, 8) + "01")) - DAY;
    range = periodRange("Monthly", previousEnd);
  }
  return {
    at,
    day,
    key: "report-schedule:" + schedule.id + ":" + at,
    ...range,
  };
}
