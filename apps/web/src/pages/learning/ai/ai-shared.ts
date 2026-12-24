import { formatPercent } from "../stats/stats-format";

/** Compact timestamp for conversation rows: today shows time, then month/day. */
export function formatConversationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "刚刚";
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return new Intl.DateTimeFormat("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  }
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

/** Only http(s) links are rendered as clickable citations. */
export function safeHttpUrl(value: string): string | null {
  if (!value.trim()) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Only internal /app/... paths returned by the analysis rules become links. */
export function safeActionPath(value: string | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith("/app/") || value.startsWith("//")) return null;
  return value;
}

/** Analysis percentages use "暂无" for missing values instead of a fake zero. */
export function formatOptionalPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "暂无";
  return formatPercent(value);
}
