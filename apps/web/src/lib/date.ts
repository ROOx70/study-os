export const TIMEZONE_OPTIONS = [
  { value: "Asia/Shanghai", label: "中国标准时间 · 上海（UTC+8）" },
  { value: "Asia/Hong_Kong", label: "香港时间（UTC+8）" },
  { value: "Asia/Tokyo", label: "日本标准时间 · 东京（UTC+9）" },
  { value: "Europe/London", label: "英国时间 · 伦敦" },
  { value: "America/New_York", label: "美国东部时间 · 纽约" },
  { value: "UTC", label: "协调世界时（UTC）" },
] as const;

function safeTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("zh-CN", { timeZone }).format(new Date());
    return timeZone;
  } catch {
    return "Asia/Shanghai";
  }
}

function zonedParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "long",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    weekday: parts.weekday ?? "",
  };
}

export function getTodayParts(timeZone: string, now = new Date()) {
  return zonedParts(now, timeZone);
}

export function getGreeting(timeZone: string, now = new Date()) {
  const { hour } = zonedParts(now, timeZone);
  if (hour < 6) return "夜深了";
  if (hour < 11) return "早上好";
  if (hour < 13) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

export function pad2(value: number) {
  return String(value).padStart(2, "0");
}

export function formatTodayLong(timeZone: string, now = new Date()) {
  const { year, month, day, weekday } = zonedParts(now, timeZone);
  return `${year}年${month}月${day}日 · ${weekday}`;
}

export function formatTodayKicker(timeZone: string, now = new Date()) {
  const { year, month, day, weekday } = zonedParts(now, timeZone);
  return {
    monthDay: `${pad2(month)} / ${pad2(day)}`,
    year: String(year),
    weekday,
    full: `${year}年${month}月${day}日 · ${weekday}`,
  };
}

function dateOnlyToUtc(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [, year, month, day] = match;
  if (!year || !month || !day) return null;
  return Date.UTC(Number(year), Number(month) - 1, Number(day));
}

export function daysUntilExam(examDate: string, timeZone: string, now = new Date()) {
  const target = dateOnlyToUtc(examDate);
  if (target === null) return null;
  const today = zonedParts(now, timeZone);
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  return Math.round((target - todayUtc) / 86_400_000);
}

export function formatExamDate(examDate: string) {
  const target = dateOnlyToUtc(examDate);
  if (target === null) return "";
  const date = new Date(target);
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
    timeZone: "UTC",
  }).format(date);
}
