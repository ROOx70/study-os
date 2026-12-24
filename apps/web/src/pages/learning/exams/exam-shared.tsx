import { CircleAlert, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../../../components/ui/Button";
import { ApiError } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import {
  EXAM_QUESTION_TYPES,
  type ExamAnswerValue,
  type ExamAssemblyMode,
  type ExamQuestionType,
  type ExamSessionStatus,
} from "../../../lib/exams-api";

export const EXAM_TYPE_LABELS: Record<ExamQuestionType, string> = {
  single_choice: "单选题",
  multiple_choice: "多选题",
  true_false: "判断题",
  fill_blank: "填空题",
  short_answer: "简答题",
};

export const EXAM_TYPE_OPTIONS: { value: ExamQuestionType; label: string }[] = EXAM_QUESTION_TYPES.map((value) => ({
  value,
  label: EXAM_TYPE_LABELS[value],
}));

export const ASSEMBLY_MODE_LABELS: Record<ExamAssemblyMode, string> = {
  auto: "自动组卷",
  manual: "手动选题",
};

export const ASSEMBLY_MODE_DESCRIPTIONS: Record<ExamAssemblyMode, string> = {
  auto: "按科目和题型从题库随机抽题，几秒钟组成一份卷子。",
  manual: "逐题挑选并设定每题分值，适合有针对性地检验。",
};

export const SESSION_STATUS_LABELS: Record<ExamSessionStatus, string> = {
  in_progress: "考试进行中",
  partially_graded: "待人工评分",
  graded: "已完成",
};

export function examTypeLabel(type: string): string {
  return EXAM_TYPE_LABELS[type as ExamQuestionType] ?? type;
}

export function assemblyModeLabel(mode: string): string {
  return ASSEMBLY_MODE_LABELS[mode as ExamAssemblyMode] ?? mode;
}

export function sessionStatusLabel(status: string): string {
  return SESSION_STATUS_LABELS[status as ExamSessionStatus] ?? status;
}

export function examErrorMessage(error: unknown, fallback = "操作失败，请稍后再试。"): string {
  if (error instanceof ApiError) return error.message || fallback;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/** Local-time `YYYY/MM/DD HH:mm` formatting with a graceful fallback for invalid input. */
export function formatExamDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(1).replace(/\.0$/, "");
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** mm:ss (minutes are not capped at two digits for long exams). */
export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/** Mirrors the server's "answered" definition, while treating whitespace-only text as empty. */
export function answerIsAnswered(value: ExamAnswerValue | undefined): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.some((item) => typeof item === "string" && item.trim().length > 0);
  return false;
}

/** Normalises either API representation (array or bare string) into option keys. */
export function answerKeys(value: ExamAnswerValue | undefined): string[] {
  if (value === null || value === undefined) return [];
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.length > 0).map((item) => item.toUpperCase());
  }
  return value.length > 0 ? [value.toUpperCase()] : [];
}

export function answerText(value: ExamAnswerValue | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  return value.join(" / ");
}

/**
 * Converts the in-page answer into the shape the PATCH endpoint accepts.
 * Empty text/choices are sent as `null`, because the API rejects empty strings.
 */
export function normalizeAnswerForSave(type: ExamQuestionType, value: ExamAnswerValue): ExamAnswerValue {
  if (type === "single_choice" || type === "multiple_choice" || type === "true_false") {
    const unique = [...new Set(answerKeys(value).filter((key) => key.length > 0))].sort();
    if (unique.length === 0) return null;
    if (type === "multiple_choice") return unique;
    const first = unique[0];
    return first ? [first] : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(value)) {
    const joined = value.join("").trim();
    return joined.length > 0 ? joined : null;
  }
  return null;
}

export function choiceOptions(question: { type: ExamQuestionType; options: { key: string; content: string }[] }) {
  if (question.type === "true_false" && question.options.length === 0) {
    return [
      { key: "A", content: "正确" },
      { key: "B", content: "错误" },
    ];
  }
  return question.options;
}

export function ExamAlert({
  children,
  tone = "error",
  className,
}: {
  children: ReactNode;
  tone?: "error" | "warning" | "info";
  className?: string;
}) {
  return (
    <div
      role={tone === "info" ? "status" : "alert"}
      className={cn(
        "flex items-start gap-2.5 rounded-[12px] border px-3.5 py-3 text-[0.78rem] leading-6",
        tone === "error" && "border-clay/35 bg-clay-wash text-clay",
        tone === "warning" && "border-accent/30 bg-clay-wash text-clay",
        tone === "info" && "border-line bg-paper text-ink-soft",
        className,
      )}
    >
      {tone === "info" ? null : <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function ExamErrorPanel({
  title = "这一页暂时没有加载出来",
  message,
  onRetry,
  children,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  children?: ReactNode;
}) {
  return (
    <section role="alert" className="paper-panel mx-auto w-full max-w-xl rounded-[24px] px-6 py-9 text-center sm:px-9">
      <span className="mx-auto grid size-11 place-items-center rounded-full bg-clay-wash text-clay" aria-hidden="true">
        <CircleAlert className="size-5" />
      </span>
      <h2 className="mt-4 font-serif text-[1.5rem] font-semibold tracking-[-0.03em] text-ink">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-[0.8rem] leading-7 text-muted">{message}</p>
      {onRetry || children ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {onRetry ? (
            <Button variant="primary" size="sm" onClick={onRetry}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              重新加载
            </Button>
          ) : null}
          {children}
        </div>
      ) : null}
    </section>
  );
}
