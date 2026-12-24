import {
  ArrowLeft,
  Atom,
  BarChart3,
  Book,
  BookOpen,
  Calculator,
  CircleAlert,
  CircleCheck,
  Code,
  FlaskConical,
  Globe,
  Info,
  Languages,
  Landmark,
  LoaderCircle,
  Monitor,
  Music,
  NotebookPen,
  Palette,
  RefreshCw,
  Scale,
  Sigma,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import { Modal } from "../../../components/ui/Modal";
import { cn } from "../../../lib/cn";
import type { Mastery, QuestionType } from "../../../lib/content-api";

/* -------------------------------------------------------------------------- */
/* Display vocabulary                                                         */
/* -------------------------------------------------------------------------- */

export const TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: "单选题",
  multiple_choice: "多选题",
  true_false: "判断题",
  fill_blank: "填空题",
  short_answer: "简答题",
};

export const TYPE_SHORT_LABELS: Record<QuestionType, string> = {
  single_choice: "单选",
  multiple_choice: "多选",
  true_false: "判断",
  fill_blank: "填空",
  short_answer: "简答",
};

export const TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: "single_choice", label: "单选题" },
  { value: "multiple_choice", label: "多选题" },
  { value: "true_false", label: "判断题" },
  { value: "fill_blank", label: "填空题" },
  { value: "short_answer", label: "简答题" },
];

export const DIFFICULTY_OPTIONS: { value: number; label: string }[] = [
  { value: 1, label: "1 · 基础" },
  { value: 2, label: "2 · 较易" },
  { value: 3, label: "3 · 中等" },
  { value: 4, label: "4 · 较难" },
  { value: 5, label: "5 · 挑战" },
];

export const MASTERY_LABELS: Record<Mastery, string> = {
  not_started: "未开始",
  learning: "学习中",
  mastered: "已掌握",
};

export const MASTERY_OPTIONS: { value: Mastery; label: string }[] = [
  { value: "not_started", label: "未开始" },
  { value: "learning", label: "学习中" },
  { value: "mastered", label: "已掌握" },
];

export const OPTION_KEYS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;

export const TRUE_FALSE_OPTIONS: { key: string; content: string }[] = [
  { key: "A", content: "正确" },
  { key: "B", content: "错误" },
];

export const SUBJECT_ICON_OPTIONS: { value: string; label: string }[] = [
  { value: "book-open", label: "翻开的书页" },
  { value: "sigma", label: "数学符号 Σ" },
  { value: "languages", label: "语言与文字" },
  { value: "monitor", label: "电脑屏幕" },
  { value: "book", label: "合上的书本" },
  { value: "notebook", label: "笔记本" },
  { value: "globe", label: "地球仪" },
  { value: "flask", label: "实验烧瓶" },
  { value: "code", label: "代码" },
  { value: "palette", label: "调色板" },
  { value: "music", label: "音符" },
  { value: "chart", label: "统计图表" },
  { value: "atom", label: "原子" },
  { value: "scale", label: "天平" },
  { value: "calculator", label: "计算器" },
  { value: "landmark", label: "建筑与历史" },
];

export const SUBJECT_COLOR_OPTIONS: { value: string; label: string; swatchClass: string }[] = [
  { value: "pine", label: "松绿", swatchClass: "bg-success" },
  { value: "clay", label: "陶土", swatchClass: "bg-clay" },
  { value: "ochre", label: "赭橙", swatchClass: "bg-highlight" },
  { value: "slate", label: "石板", swatchClass: "bg-muted" },
];

const SUBJECT_ICONS: Record<string, LucideIcon> = {
  "book-open": BookOpen,
  sigma: Sigma,
  languages: Languages,
  monitor: Monitor,
  book: Book,
  notebook: NotebookPen,
  globe: Globe,
  flask: FlaskConical,
  code: Code,
  palette: Palette,
  music: Music,
  chart: BarChart3,
  atom: Atom,
  scale: Scale,
  calculator: Calculator,
  landmark: Landmark,
};

const SUBJECT_GLYPH_TONES: Record<string, string> = {
  clay: "bg-clay-wash text-clay",
  pine: "bg-success-wash text-success",
  ochre: "bg-highlight/15 text-accent",
  slate: "bg-ink/[0.07] text-ink-soft",
  default: "bg-paper text-ink-soft",
};

const SUBJECT_BAR_TONES: Record<string, string> = {
  clay: "bg-clay",
  pine: "bg-success",
  ochre: "bg-highlight",
  slate: "bg-muted",
  default: "bg-line-strong",
};

const TYPE_TONES: Record<QuestionType, string> = {
  single_choice: "bg-success-wash text-success",
  multiple_choice: "bg-clay-wash text-clay",
  true_false: "bg-ink/[0.06] text-ink-soft",
  fill_blank: "bg-highlight/15 text-accent",
  short_answer: "border border-line bg-surface-raised text-ink-soft",
};

const MASTERY_TONES: Record<Mastery, string> = {
  not_started: "border-line bg-surface-raised text-muted",
  learning: "border-clay/25 bg-clay-wash text-clay",
  mastered: "border-success/25 bg-success-wash text-success",
};

export function subjectBarClass(color: string): string {
  return SUBJECT_BAR_TONES[color] ?? SUBJECT_BAR_TONES.default ?? "bg-line-strong";
}

/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                         */
/* -------------------------------------------------------------------------- */

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function formatAccuracy(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value}%`;
}

export type AnswerLike = {
  type: string;
  correctKeys?: string[] | null;
  acceptedAnswers?: string[] | null;
  referenceAnswer?: string | null;
};

export function formatAnswerText(question: AnswerLike): string {
  const correctKeys = Array.isArray(question.correctKeys) ? question.correctKeys : [];
  const acceptedAnswers = Array.isArray(question.acceptedAnswers) ? question.acceptedAnswers : [];
  switch (question.type) {
    case "true_false": {
      const key = correctKeys[0];
      if (key === "A") return "A · 正确";
      if (key === "B") return "B · 错误";
      return correctKeys.length > 0 ? correctKeys.join("、") : "未设置";
    }
    case "single_choice":
    case "multiple_choice":
      return correctKeys.length > 0 ? correctKeys.join("、") : "未设置";
    case "fill_blank":
      return acceptedAnswers.length > 0 ? acceptedAnswers.join(" ／ ") : "未设置";
    case "short_answer":
      return (question.referenceAnswer ?? "").trim() || "未设置";
    default:
      return "未设置";
  }
}

export function parseTagInput(text: string): string[] {
  return [...new Set(text.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean))];
}

export function parseAnswerLines(text: string): string[] {
  return [...new Set(text.split(/\r?\n/).map((answer) => answer.trim()).filter(Boolean))];
}

/* -------------------------------------------------------------------------- */
/* Reusable presentation pieces                                               */
/* -------------------------------------------------------------------------- */

export function ContentHeader({
  kicker,
  title,
  description,
  actions,
  backTo,
  backLabel = "返回",
}: {
  kicker: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  backTo?: string;
  backLabel?: string;
}) {
  return (
    <header className="flex flex-col gap-5 border-b border-line pb-6 xl:flex-row xl:items-end xl:justify-between xl:gap-10">
      <div className="min-w-0">
        {backTo ? (
          <Link
            to={backTo}
            className="mb-4 inline-flex items-center gap-1.5 text-[0.74rem] font-semibold text-ink-soft transition hover:text-accent"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            {backLabel}
          </Link>
        ) : null}
        <p className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">{kicker}</p>
        <h1 className="mt-3 text-balance break-words font-serif text-[clamp(2rem,3.4vw,3.2rem)] font-semibold leading-[1.2] tracking-[-0.04em] text-ink">
          {title}
        </h1>
        {description ? (
          <p className="mt-3 max-w-2xl text-[0.82rem] leading-7 text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div> : null}
    </header>
  );
}

export function SectionHeading({
  kicker,
  title,
  description,
  action,
}: {
  kicker?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
      <div className="min-w-0">
        {kicker ? (
          <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">{kicker}</p>
        ) : null}
        <h2 className="mt-1.5 font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink">{title}</h2>
        {description ? <p className="mt-1.5 max-w-2xl text-[0.74rem] leading-6 text-muted">{description}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  );
}

export function MetricTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="paper-panel rounded-[18px] px-4 py-4 sm:px-5">
      <p className="text-[0.7rem] font-medium text-muted">{label}</p>
      <p className="mt-1.5 font-serif text-[1.85rem] font-semibold leading-none tracking-[-0.03em] text-ink">{value}</p>
      {hint ? <p className="mt-2 text-[0.66rem] leading-5 text-muted">{hint}</p> : null}
    </div>
  );
}

export function InlineAlert({
  message,
  tone = "danger",
  className,
}: {
  message: ReactNode;
  tone?: "danger" | "info" | "success";
  className?: string;
}) {
  const toneClass =
    tone === "danger"
      ? "border-clay/30 bg-clay-wash text-clay"
      : tone === "success"
        ? "border-success/25 bg-success-wash text-success"
        : "border-line bg-paper text-ink-soft";
  const Icon = tone === "success" ? CircleCheck : tone === "info" ? Info : CircleAlert;
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-[12px] border px-3.5 py-3 text-[0.78rem] leading-6",
        toneClass,
        className,
      )}
    >
      <Icon className="mt-1 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 break-words">{message}</div>
    </div>
  );
}

export function LoadingBlock({ label = "正在加载…" }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center gap-3 rounded-[22px] border border-dashed border-line px-6 py-16 text-center"
    >
      <LoaderCircle className="size-5 animate-spin text-accent" aria-hidden="true" />
      <p className="text-[0.8rem] text-muted">{label}</p>
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-3 rounded-[22px] border border-clay/30 bg-clay-wash/60 px-6 py-14 text-center"
    >
      <span className="grid size-11 place-items-center rounded-full border border-clay/25 bg-surface-raised text-clay">
        <CircleAlert className="size-5" aria-hidden="true" />
      </span>
      <p className="max-w-lg break-words text-[0.84rem] leading-7 text-ink">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="size-3.5" aria-hidden="true" />
          重试
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyBlock({
  title,
  description,
  action,
  icon: Icon = BookOpen,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-line-strong/80 bg-paper/50 px-5 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-full border border-line bg-surface-raised text-accent">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <h3 className="mt-4 font-serif text-[1.25rem] font-semibold tracking-[-0.02em] text-ink">{title}</h3>
      {description ? <p className="mt-2 max-w-md text-[0.78rem] leading-6 text-muted">{description}</p> : null}
      {action ? <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">{action}</div> : null}
    </div>
  );
}

export function SubjectGlyph({
  icon,
  color,
  size = "md",
  className,
}: {
  icon: string;
  color: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const Icon = SUBJECT_ICONS[icon] ?? BookOpen;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center border border-transparent",
        SUBJECT_GLYPH_TONES[color] ?? SUBJECT_GLYPH_TONES.default,
        size === "sm" && "size-8 rounded-[10px]",
        size === "md" && "size-10 rounded-[12px]",
        size === "lg" && "size-14 rounded-[16px]",
        className,
      )}
    >
      <Icon
        className={cn(size === "sm" ? "size-4" : size === "md" ? "size-[1.1rem]" : "size-6")}
        strokeWidth={1.7}
      />
    </span>
  );
}

export function TypeBadge({ type, short = false }: { type: QuestionType; short?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[0.64rem] font-semibold tracking-[0.02em]",
        TYPE_TONES[type],
      )}
    >
      {short ? TYPE_SHORT_LABELS[type] : TYPE_LABELS[type]}
    </span>
  );
}

export function DifficultyMeter({ value, showLabel = true }: { value: number; showLabel?: boolean }) {
  const level = Math.min(5, Math.max(1, Math.round(value) || 3));
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5"
      title={`难度 ${level} / 5`}
      aria-label={`难度 ${level} / 5`}
    >
      <span className="flex items-center gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((step) => (
          <span
            key={step}
            className={cn("size-1.5 rounded-full", step <= level ? "bg-accent" : "bg-line-strong/40")}
          />
        ))}
      </span>
      {showLabel ? <span className="text-[0.68rem] text-muted">难度 {level}</span> : null}
    </span>
  );
}

export function MasteryBadge({ value }: { value: Mastery }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.65rem] font-semibold",
        MASTERY_TONES[value],
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full",
          value === "mastered" ? "bg-success" : value === "learning" ? "bg-highlight" : "bg-line-strong",
        )}
      />
      {MASTERY_LABELS[value]}
    </span>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "确认删除",
  onConfirm,
  onClose,
  busy = false,
  error,
  tone = "danger",
}: {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
  error?: string;
  tone?: "danger" | "default";
}) {
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            取消
          </Button>
          <Button variant={tone === "danger" ? "accent" : "primary"} onClick={onConfirm} disabled={busy}>
            {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}
            {busy ? "处理中…" : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 px-5 py-5 sm:px-6">
        <div className="text-[0.84rem] leading-7 text-ink-soft">{description}</div>
        {error ? <InlineAlert message={error} /> : null}
      </div>
    </Modal>
  );
}
