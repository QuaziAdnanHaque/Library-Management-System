const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseLocalDate(isoDate: string): Date {
  const parts = isoDate.split("-").map(Number);
  const year = parts[0] ?? 1970;
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  return new Date(year, month, day);
}

function startOfToday(now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function formatShortDate(isoDateOrTimestamp: string | null): string {
  if (!isoDateOrTimestamp) return "—";
  const date = isoDateOrTimestamp.length === 10
    ? parseLocalDate(isoDateOrTimestamp)
    : new Date(isoDateOrTimestamp);
  if (Number.isNaN(date.getTime())) return isoDateOrTimestamp;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function formatShortDateTime(isoTimestamp: string | null): string {
  if (!isoTimestamp) return "—";
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  const dayPart = date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const timePart = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${dayPart}, ${timePart}`;
}

export function formatDueDate(isoDate: string | null, now: Date = new Date()): string {
  if (!isoDate) return "—";
  const target = parseLocalDate(isoDate);
  if (Number.isNaN(target.getTime())) return isoDate;
  const today = startOfToday(now);
  const diffDays = Math.round((target.getTime() - today.getTime()) / MS_PER_DAY);
  const shortDate = formatShortDate(isoDate);

  if (diffDays === 0) return `Due today (${shortDate})`;
  if (diffDays === 1) return `Due tomorrow (${shortDate})`;
  if (diffDays > 1) return `Due in ${diffDays} days (${shortDate})`;
  const late = Math.abs(diffDays);
  return `${late} ${late === 1 ? "day" : "days"} overdue (${shortDate})`;
}

export function formatHoldDeadline(isoTimestamp: string | null, now: Date = new Date()): string {
  if (!isoTimestamp) return "—";
  const target = new Date(isoTimestamp);
  if (Number.isNaN(target.getTime())) return isoTimestamp;
  const diffMs = target.getTime() - now.getTime();
  const shortWhen = formatShortDateTime(isoTimestamp);
  if (diffMs <= 0) return `Expired (${shortWhen})`;
  const diffHours = Math.ceil(diffMs / (60 * 60 * 1000));
  if (diffHours <= 24) return `${diffHours} ${diffHours === 1 ? "hr" : "hrs"} left (${shortWhen})`;
  const diffDays = Math.ceil(diffHours / 24);
  return `${diffDays} ${diffDays === 1 ? "day" : "days"} left (${shortWhen})`;
}
