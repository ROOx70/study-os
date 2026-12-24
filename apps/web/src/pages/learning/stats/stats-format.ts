import type { StatsDailyPoint } from "../../../lib/stats-api";

/* -------------------------------------------------------------------------- */
/* Numbers & durations                                                        */
/* -------------------------------------------------------------------------- */

export function nonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function splitDuration(totalSeconds: number): { hours: number; minutes: number; seconds: number } {
  const total = Math.floor(nonNegative(totalSeconds));
  return {
    hours: Math.floor(total / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

/** "2 小时 15 分钟" / "45 分钟" / "30 秒" / "0 分钟" */
export function formatDuration(totalSeconds: number): string {
  const { hours, minutes, seconds } = splitDuration(totalSeconds);
  if (hours > 0) return minutes > 0 ? `${hours} 小时 ${minutes} 分钟` : `${hours} 小时`;
  if (minutes > 0) return `${minutes} 分钟`;
  if (seconds > 0) return `${seconds} 秒`;
  return "0 分钟";
}

export type DurationSegment = { value: number; unit: "小时" | "分钟" | "秒" };

/** Split a duration into the largest one or two units, for the hero figure. */
export function formatDurationSegments(totalSeconds: number): DurationSegment[] {
  const { hours, minutes, seconds } = splitDuration(totalSeconds);
  if (hours > 0) {
    return minutes > 0
      ? [
          { value: hours, unit: "小时" },
          { value: minutes, unit: "分钟" },
        ]
      : [{ value: hours, unit: "小时" }];
  }
  if (minutes > 0) return [{ value: minutes, unit: "分钟" }];
  if (seconds > 0) return [{ value: seconds, unit: "秒" }];
  return [{ value: 0, unit: "分钟" }];
}

/** Compact y-axis label: "30 分" / "1 时" / "1.5 时" / "0". */
export function formatAxisTick(totalSeconds: number): string {
  const value = nonNegative(totalSeconds);
  if (value === 0) return "0";
  if (value < 3600) return `${Math.round(value / 60)} 分`;
  const hours = value / 3600;
  return Number.isInteger(hours) ? `${hours} 时` : `${hours.toFixed(1)} 时`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "暂无记录";
  return `${Math.round(value * 10) / 10}%`;
}

export function clampPercent(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

/* -------------------------------------------------------------------------- */
/* Dates                                                                      */
/* -------------------------------------------------------------------------- */

export function parseDayKey(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function formatDayLabel(value: string): string {
  const parsed = parseDayKey(value);
  return parsed ? `${parsed.month}月${parsed.day}日` : value;
}

export function formatDayTick(value: string): string {
  const parsed = parseDayKey(value);
  return parsed ? `${parsed.month}/${parsed.day}` : value;
}

export function formatDayWithWeekday(value: string): string {
  const parsed = parseDayKey(value);
  if (!parsed) return value;
  const date = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  if (Number.isNaN(date.getTime())) return formatDayLabel(value);
  const weekday = new Intl.DateTimeFormat("zh-CN", { weekday: "short", timeZone: "UTC" }).format(date);
  return `${parsed.month}月${parsed.day}日 ${weekday}`;
}

export function formatUpdatedAt(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "刚刚";
  const options: Intl.DateTimeFormatOptions = {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  };
  try {
    return new Intl.DateTimeFormat("zh-CN", { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat("zh-CN", options).format(date);
  }
}

/* -------------------------------------------------------------------------- */
/* Labels & tones                                                             */
/* -------------------------------------------------------------------------- */

const QUESTION_TYPE_LABELS: Record<string, string> = {
  single_choice: "单选题",
  multiple_choice: "多选题",
  true_false: "判断题",
  fill_blank: "填空题",
  short_answer: "简答题",
};

export function questionTypeLabel(type: string): string {
  const key = type.trim().toLowerCase();
  const label = QUESTION_TYPE_LABELS[key];
  if (label) return label;
  return type.trim() || "其他题型";
}

const SUBJECT_BAR_TONES: Record<string, string> = {
  clay: "bg-clay",
  pine: "bg-success",
  ochre: "bg-highlight",
  slate: "bg-muted",
};

/** Subject colors are semantic token names (pine / clay / ochre / slate), not hex values. */
export function subjectToneClass(color: string): string {
  return SUBJECT_BAR_TONES[color] ?? "bg-line-strong";
}

export function statsErrorMessage(error: unknown, fallback = "学习统计暂时没有加载出来，请稍后重试。"): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

/* -------------------------------------------------------------------------- */
/* Chart helpers                                                              */
/* -------------------------------------------------------------------------- */

export type ChartAxis = { maxSeconds: number; stepSeconds: number; ticks: number[] };

const AXIS_STEPS_SECONDS = [5, 10, 15, 30, 60, 120, 180, 240, 360, 480, 600, 720, 960, 1440].map(
  (minutes) => minutes * 60,
);

/** Four grid divisions, choosing the smallest round step that covers the busiest day. */
export function buildDailyAxis(maxStudySeconds: number): ChartAxis {
  const max = nonNegative(maxStudySeconds);
  let step = AXIS_STEPS_SECONDS[0] ?? 300;
  for (const candidate of AXIS_STEPS_SECONDS) {
    step = candidate;
    if (max <= candidate * 4) break;
  }
  while (max > step * 4) step *= 2;
  return {
    maxSeconds: step * 4,
    stepSeconds: step,
    ticks: [4, 3, 2, 1, 0].map((multiplier) => multiplier * step),
  };
}

/** Evenly spaced x-axis labels, including the first and last day. */
export function buildDailyTickIndices(count: number): number[] {
  if (count <= 0) return [];
  const target = count <= 7 ? 4 : count <= 14 ? 5 : 6;
  if (count <= target) return Array.from({ length: count }, (_, index) => index);
  const indices = new Set<number>();
  for (let step = 0; step < target; step += 1) {
    indices.add(Math.round((step * (count - 1)) / (target - 1)));
  }
  return [...indices].sort((a, b) => a - b);
}

export function dailyTotals(daily: StatsDailyPoint[]): {
  studySeconds: number;
  practiceCount: number;
  examCount: number;
} {
  return daily.reduce(
    (totals, day) => ({
      studySeconds: totals.studySeconds + nonNegative(day.studySeconds),
      practiceCount: totals.practiceCount + nonNegative(day.practiceCount),
      examCount: totals.examCount + nonNegative(day.examCount),
    }),
    { studySeconds: 0, practiceCount: 0, examCount: 0 },
  );
}
