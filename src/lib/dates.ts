import type { DateRange, ReceivedDatePreset, SlaPolicy } from "./types";
export const TZ = "Asia/Manila";
export const DAY = 86400000;
export function validRange(from: string, to: string) {
  const validDay = (day: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day;
  return validDay(from) && validDay(to) && from <= to;
}
export const iso = (date: Date | number | string = Date.now()) =>
  new Date(date).toISOString();
const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const localDay = (date: Date | number | string = Date.now()) =>
  dayFormatter.format(new Date(date));
export const dateLabel = (
  date?: string | number,
  options?: Intl.DateTimeFormatOptions,
) =>
  date
    ? new Intl.DateTimeFormat("en-PH", {
        timeZone: TZ,
        month: "short",
        day: "numeric",
        year: "numeric",
        ...options,
      }).format(new Date(date))
    : "—";
export const dateTime = (date?: string) =>
  date
    ? new Intl.DateTimeFormat("en-PH", {
        timeZone: TZ,
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(date))
    : "—";
export const startOfDay = (day: string) =>
  new Date(day.slice(0, 10) + "T00:00:00+08:00").toISOString();
export const endOfDay = (day: string) =>
  new Date(day.slice(0, 10) + "T23:59:59.999+08:00").toISOString();
export const datetimeInput = (at?: string) =>
  at
    ? new Date(new Date(at).getTime() + 8 * 3600000).toISOString().slice(0, 16)
    : "";
export const fromInput = (value: string) =>
  value
    ? new Date(
        value.length === 10 ? value + "T17:00:00+08:00" : value + ":00+08:00",
      ).toISOString()
    : "";
export function addDays(at: string, days: number) {
  return iso(new Date(at).getTime() + days * DAY);
}
export function slaDeadline(
  at: string,
  policy: SlaPolicy,
  workingDays = [1, 2, 3, 4, 5],
) {
  if (policy.mode === "calendar") return addDays(at, policy.days);
  let result = at,
    remaining = policy.days;
  if (!workingDays.length) throw new Error("Select at least one working day.");
  while (remaining > 0) {
    result = addDays(result, 1);
    const weekday = new Date(localDay(result) + "T12:00:00+08:00").getUTCDay();
    if (workingDays.includes(weekday)) remaining--;
  }
  return result;
}
export function periodRange(period: string, now = Date.now()) {
  const today = localDay(now);
  const d = new Date(today + "T00:00:00+08:00");
  let from = today;
  if (period === "Weekly") {
    const day = new Date(today + "T12:00:00+08:00").getUTCDay();
    from = localDay(d.getTime() - ((day + 6) % 7) * DAY);
  }
  if (period === "Monthly") from = today.slice(0, 7) + "-01";
  if (period === "Yearly") from = today.slice(0, 4) + "-01-01";
  return { from, to: today };
}
export function receivedDateRange(
  preset: ReceivedDatePreset,
  custom: DateRange,
  now: number,
): DateRange | undefined {
  switch (preset) {
    case "today":
      return periodRange("Daily", now);
    case "yesterday": {
      const day = localDay(now - DAY);
      return { from: day, to: day };
    }
    case "week":
      return periodRange("Weekly", now);
    case "month":
      return periodRange("Monthly", now);
    case "year":
      return periodRange("Yearly", now);
    case "custom":
      return validRange(custom.from, custom.to) ? custom : undefined;
  }
}
export function timeLeft(at: string, now = Date.now()) {
  const minutes = Math.round((new Date(at).getTime() - now) / 60000);
  const absolute = Math.abs(minutes);
  const text =
    absolute >= 1440
      ? Math.floor(absolute / 1440) + "d"
      : absolute >= 60
        ? Math.floor(absolute / 60) + "h"
        : absolute + "m";
  return minutes < 0 ? text + " overdue" : text + " remaining";
}
export const daysOld = (at: string, now = Date.now()) =>
  Math.max(0, Math.floor((now - new Date(at).getTime()) / DAY));
export const inRange = (at: string, from: string, to: string) =>
  at >= startOfDay(from) && at <= endOfDay(to);
export const number = (value: number, digits = 0) =>
  new Intl.NumberFormat("en-PH", { maximumFractionDigits: digits }).format(
    value,
  );
