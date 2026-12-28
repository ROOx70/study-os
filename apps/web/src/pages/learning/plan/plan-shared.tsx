import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../../lib/cn";
import type {
  PlanStatus,
  StudyPlan,
  StudyTask,
  TaskPriority,
  TaskStatus,
} from "../../../lib/planning-api";

/* -------------------------------------------------------------------------- */
/* Display vocabulary                                                         */
/* -------------------------------------------------------------------------- */

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  active: "进行中",
  archived: "已归档",
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "待办",
  in_progress: "进行中",
  completed: "已完成",
};

export const TASK_STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "todo", label: "待办" },
  { value: "in_progress", label: "进行中" },
  { value: "completed", label: "已完成" },
];

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "低",
  medium: "中",
  high: "高",
};

export const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: "high", label: "高优先级" },
  { value: "medium", label: "中优先级" },
  { value: "low", label: "低优先级" },
];

const TASK_STATUS_BADGE: Record<TaskStatus, string> = {
  todo: "border border-line bg-paper text-muted",
  in_progress: "bg-clay-wash text-clay",
  completed: "bg-success-wash text-success",
};

const PRIORITY_TEXT: Record<TaskPriority, string> = {
  high: "text-clay",
  medium: "text-ink-soft",
  low: "text-muted",
};

const SUBJECT_DOT_TONES: Record<string, string> = {
  clay: "bg-clay",
  pine: "bg-success",
  ochre: "bg-highlight",
  slate: "bg-muted",
};

export function subjectDotClass(color: string): string {
  return SUBJECT_DOT_TONES[color] ?? "bg-line-strong";
}

export function priorityTextClass(priority: TaskPriority): string {
  return PRIORITY_TEXT[priority] ?? "text-muted";
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[0.62rem] font-semibold leading-5",
        TASK_STATUS_BADGE[status],
      )}
    >
      {TASK_STATUS_LABELS[status]}
    </span>
  );
}

export function PlanStatusBadge({ status }: { status: PlanStatus }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.64rem] font-semibold",
        status === "active" ? "bg-success-wash text-success" : "border border-line bg-paper text-muted",
      )}
    >
      {status === "active" ? <span className="size-1.5 rounded-full bg-success" aria-hidden="true" /> : null}
      {PLAN_STATUS_LABELS[status]}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Local-date helpers (the API exchanges calendar dates, never UTC instants)  */
/* -------------------------------------------------------------------------- */

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function localDateString(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

type DateParts = { year: number; month: number; day: number };

export function parseDateParts(value: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match || !match[1] || !match[2] || !match[3]) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(year, month - 1, day);
  if (probe.getFullYear() !== year || probe.getMonth() !== month - 1 || probe.getDate() !== day) return null;
  return { year, month, day };
}

export function isValidDateString(value: string): boolean {
  return parseDateParts(value) !== null;
}

export function addDays(base: Date, amount: number): Date {
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  next.setDate(next.getDate() + amount);
  return next;
}

/** Monday–Sunday range (local calendar) containing `base`. */
export function getWeekRange(base = new Date()): { from: string; to: string } {
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const weekday = start.getDay();
  const offset = weekday === 0 ? -6 : 1 - weekday;
  start.setDate(start.getDate() + offset);
  const end = addDays(start, 6);
  return { from: localDateString(start), to: localDateString(end) };
}

/** Whole-day difference `value - reference`, or null when either date is invalid. */
export function dayDifference(value: string, reference: string): number | null {
  const a = parseDateParts(value);
  const b = parseDateParts(reference);
  if (!a || !b) return null;
  const aUtc = Date.UTC(a.year, a.month - 1, a.day);
  const bUtc = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((aUtc - bUtc) / 86_400_000);
}

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

export function weekdayLabel(value: string): string {
  const parts = parseDateParts(value);
  if (!parts) return "";
  return WEEKDAYS[new Date(parts.year, parts.month - 1, parts.day).getDay()] ?? "";
}

export function formatDateCn(value: string, options: { year?: boolean; weekday?: boolean } = {}): string {
  const parts = parseDateParts(value);
  if (!parts) return value || "—";
  const { year = true, weekday = false } = options;
  const date = `${year ? `${parts.year}年` : ""}${parts.month}月${parts.day}日`;
  return weekday ? `${date} · ${weekdayLabel(value)}` : date;
}

export function formatDotDate(value: string): string {
  const parts = parseDateParts(value);
  if (!parts) return value || "—";
  return `${parts.year}.${pad2(parts.month)}.${pad2(parts.day)}`;
}

/** Local `MM-DD HH:mm` for server ISO instants. */
export function formatLocalDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Local `HH:mm` for server ISO instants. */
export function formatLocalTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatPlannedMinutes(minutes: number): string {
  const safe = Number.isFinite(minutes) ? Math.max(0, Math.floor(minutes)) : 0;
  if (safe === 0) return "0 分钟";
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  if (hours === 0) return `${rest} 分钟`;
  return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分钟`;
}

export function planDurationDays(startDate: string, endDate: string): number {
  const difference = dayDifference(endDate, startDate);
  return difference === null ? 0 : Math.max(1, difference + 1);
}

export function planProgress(plan: Pick<StudyPlan, "taskCount" | "completedTaskCount">): {
  total: number;
  completed: number;
  remaining: number;
  percent: number;
} {
  const total = Math.max(0, plan.taskCount);
  const completed = Math.min(total, Math.max(0, plan.completedTaskCount));
  return {
    total,
    completed,
    remaining: Math.max(0, total - completed),
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
  };
}

/* -------------------------------------------------------------------------- */
/* Task filters / ordering / due labels                                       */
/* -------------------------------------------------------------------------- */

export type TaskFilters = {
  from: string;
  to: string;
  status: TaskStatus | "";
  subjectId: string;
  planId: string;
};

/** Default task scope: the current local Monday–Sunday week. */
export function createDefaultTaskFilters(base = new Date()): TaskFilters {
  const week = getWeekRange(base);
  return { from: week.from, to: week.to, status: "", subjectId: "", planId: "" };
}

const STATUS_ORDER: Record<TaskStatus, number> = { in_progress: 0, todo: 1, completed: 2 };
const PRIORITY_ORDER: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

/** Due date first, then open work before finished work, then priority and title. */
export function sortTasksForDisplay(tasks: StudyTask[]): StudyTask[] {
  return [...tasks].sort((a, b) => {
    const byDate = a.dueDate.localeCompare(b.dueDate);
    if (byDate !== 0) return byDate;
    const order = { morning: 0, afternoon: 1, evening: 2 };
    const byPeriod = (a.period ? order[a.period] : 3) - (b.period ? order[b.period] : 3);
    if (byPeriod !== 0) return byPeriod;
    const bySubject = (a.subject?.name ?? "").localeCompare(b.subject?.name ?? "", "zh-CN");
    if (bySubject !== 0) return bySubject;
    const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (byStatus !== 0) return byStatus;
    const byPriority = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    if (byPriority !== 0) return byPriority;
    return a.title.localeCompare(b.title, "zh-CN");
  });
}

export function groupTasksByDate(tasks: StudyTask[]): { date: string; tasks: StudyTask[] }[] {
  const groups: { date: string; tasks: StudyTask[] }[] = [];
  for (const task of sortTasksForDisplay(tasks)) {
    const last = groups[groups.length - 1];
    if (last && last.date === task.dueDate) last.tasks.push(task);
    else groups.push({ date: task.dueDate, tasks: [task] });
  }
  return groups;
}

export type DueLabel = { text: string; tone: "overdue" | "today" };

/** Overdue is only shown for work that is still open. Based on the local date. */
export function dueLabelFor(task: Pick<StudyTask, "dueDate" | "status">, today: string): DueLabel | null {
  const difference = dayDifference(task.dueDate, today);
  if (difference === null) return null;
  if (difference < 0 && task.status !== "completed") {
    return { text: `已逾期 ${Math.abs(difference)} 天`, tone: "overdue" };
  }
  if (difference === 0) return { text: "今天截止", tone: "today" };
  return null;
}

/** Friendly relative name for a date-group heading ("今天" / "明天" / "昨天"). */
export function relativeDayLabel(value: string, today: string): string {
  const difference = dayDifference(value, today);
  if (difference === 0) return "今天";
  if (difference === 1) return "明天";
  if (difference === -1) return "昨天";
  return "";
}

/* -------------------------------------------------------------------------- */
/* Shared small components                                                    */
/* -------------------------------------------------------------------------- */

export function PlanAlert({
  children,
  tone = "error",
  className,
}: {
  children: ReactNode;
  tone?: "error" | "warning" | "info" | "success";
  className?: string;
}) {
  return (
    <div
      role={tone === "error" || tone === "warning" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-[12px] border px-3.5 py-3 text-[0.78rem] leading-6",
        tone === "error" && "border-clay/35 bg-clay-wash text-clay",
        tone === "warning" && "border-accent/30 bg-clay-wash text-clay",
        tone === "info" && "border-line bg-paper text-ink-soft",
        tone === "success" && "border-success/30 bg-success-wash text-ink",
        className,
      )}
    >
      {tone === "error" || tone === "warning" ? (
        <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
      ) : null}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
