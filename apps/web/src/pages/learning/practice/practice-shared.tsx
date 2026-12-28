import {
  BookX,
  FolderTree,
  Lightbulb,
  ListOrdered,
  LoaderCircle,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { cn } from "../../../lib/cn";
import { Link } from "react-router-dom";
import {
  PRACTICE_MODES,
  PRACTICE_QUESTION_TYPES,
  PRACTICE_SORTS,
  type PracticeItemStatus,
  type PracticeMasteryFilter,
  type PracticeMasteryStatus,
  type PracticeMode,
  type PracticeOption,
  type PracticeOrder,
  type PracticeQuestion,
  type PracticeQuestionType,
  type PracticeSort,
} from "../../../lib/practice-api";

export const MODE_LABELS: Record<PracticeMode, string> = {
  sequential: "顺序练习",
  random: "随机练习",
  chapter: "章节练习",
  knowledge_point: "知识点专项",
  wrong: "错题重练",
  custom: "自定义练习",
};

export const MODE_DESCRIPTIONS: Record<PracticeMode, string> = {
  sequential: "按题库顺序，稳步过一遍",
  random: "随机抽题，检验真实掌握",
  chapter: "按章节目录，逐块巩固",
  knowledge_point: "瞄准一个知识点集中突破",
  wrong: "从错题本抽题，优先到期内容",
  custom: "自选范围、题型、难度与题量",
};

export const MODE_ICONS: Record<PracticeMode, LucideIcon> = {
  sequential: ListOrdered,
  random: Shuffle,
  chapter: FolderTree,
  knowledge_point: Lightbulb,
  wrong: RotateCcw,
  custom: SlidersHorizontal,
};

export const QUESTION_TYPE_LABELS: Record<PracticeQuestionType, string> = {
  single_choice: "单选题",
  multiple_choice: "多选题",
  true_false: "判断题",
  fill_blank: "填空题",
  short_answer: "简答题",
};

export const ITEM_STATUS_LABELS: Record<PracticeItemStatus, string> = {
  unanswered: "未作答",
  correct: "答对",
  wrong: "答错",
  awaiting_self_grade: "待自评",
};

export const MASTERY_LABELS: Record<PracticeMasteryStatus, string> = {
  learning: "学习中",
  mastered: "已掌握",
};

export const MASTERY_FILTER_LABELS: Record<PracticeMasteryFilter, string> = {
  all: "全部状态",
  learning: "学习中",
  mastered: "已掌握",
};

export const SORT_LABELS: Record<PracticeSort, string> = {
  wrongCount: "错误次数最多",
  nextReview: "下次复习最早",
  lastWrong: "最近答错优先",
};

export const ORDER_LABELS: Record<PracticeOrder, string> = {
  sequential: "按题库顺序",
  random: "随机打乱",
};

export const DIFFICULTY_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 1, label: "1 · 入门" },
  { value: 2, label: "2 · 基础" },
  { value: 3, label: "3 · 进阶" },
  { value: 4, label: "4 · 较难" },
  { value: 5, label: "5 · 挑战" },
];

export const QUESTION_TYPE_OPTIONS: readonly PracticeQuestionType[] = PRACTICE_QUESTION_TYPES;
export const MASTERY_FILTER_OPTIONS: readonly PracticeMasteryFilter[] = ["all", "learning", "mastered"];
export const SORT_OPTIONS: readonly PracticeSort[] = PRACTICE_SORTS;

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return "操作没有成功，请稍后重试。";
}

export function isPracticeMode(value: unknown): value is PracticeMode {
  return typeof value === "string" && (PRACTICE_MODES as readonly string[]).includes(value);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const format: Intl.DateTimeFormatOptions = {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  };
  if (date.getFullYear() !== new Date().getFullYear()) format.year = "numeric";
  return new Intl.DateTimeFormat("zh-CN", format).format(date);
}

export function isChoiceQuestion(type: PracticeQuestionType): boolean {
  return type === "single_choice" || type === "multiple_choice" || type === "true_false";
}

export function answerKeys(answer: unknown): string[] {
  if (!Array.isArray(answer)) return [];
  return answer.filter((entry): entry is string => typeof entry === "string");
}

export function answerText(answer: unknown): string {
  if (typeof answer === "string") return answer;
  if (Array.isArray(answer)) {
    return answer.map((entry) => (typeof entry === "string" ? entry : String(entry))).join("、");
  }
  if (answer === null || answer === undefined) return "";
  return JSON.stringify(answer) ?? String(answer);
}

export function describeChoiceKeys(keys: string[], options: PracticeOption[]): string {
  const normalized = [...new Set(keys.map((key) => key.toUpperCase()))].sort();
  return normalized
    .map((key) => {
      const option = options.find((entry) => entry.key.toUpperCase() === key);
      return option ? `${key}. ${option.content}` : key;
    })
    .join("；");
}

export function describeAnswer(question: PracticeQuestion, answer: unknown): string {
  if (isChoiceQuestion(question.type)) {
    const keys = answerKeys(answer);
    return keys.length > 0 ? describeChoiceKeys(keys, question.options) : "未作答";
  }
  const text = answerText(answer);
  return text.trim() ? text : "未作答";
}

export function correctAnswerText(question: PracticeQuestion): string {
  if (question.type === "fill_blank") {
    const accepted = (question.acceptedAnswers ?? []).map((entry) => entry.trim()).filter(Boolean);
    return accepted.length > 0 ? accepted.join(" / ") : "—";
  }
  if (question.type === "short_answer") {
    return question.referenceAnswer?.trim() || "—";
  }
  return describeChoiceKeys(question.correctKeys ?? [], question.options) || "—";
}

export function correctAnswerLabel(question: PracticeQuestion): string {
  return question.type === "short_answer" ? "参考答案" : "正确答案";
}

export function accuracyPercent(correct: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((correct / total) * 100);
}

export function DifficultyDots({ difficulty }: { difficulty: number }) {
  const safe = Math.min(5, Math.max(1, Math.round(difficulty)));
  return (
    <span role="img" aria-label={`难度 ${safe} / 5`} className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((step) => (
        <span key={step} aria-hidden="true" className={cn("size-1 rounded-full", step <= safe ? "bg-accent" : "bg-line")} />
      ))}
    </span>
  );
}

export function TypeBadge({ type }: { type: PracticeQuestionType }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-line bg-surface-raised px-2.5 py-1 text-[0.65rem] font-medium text-ink-soft">
      {QUESTION_TYPE_LABELS[type]}
    </span>
  );
}

/** Read-only options used after a question has been revealed (practice review and wrong book). */
export function ReviewOptions({ question, selectedKeys }: { question: PracticeQuestion; selectedKeys?: string[] }) {
  if (!isChoiceQuestion(question.type) || question.options.length === 0) return null;
  const correctKeys = new Set((question.correctKeys ?? []).map((key) => key.toUpperCase()));
  const selected = new Set((selectedKeys ?? []).map((key) => key.toUpperCase()));
  return (
    <ul className="mt-4 flex flex-col gap-2" aria-label="选项与正确答案">
      {question.options.map((option) => {
        const key = option.key.toUpperCase();
        const isCorrect = correctKeys.has(key);
        const isWrongSelected = !isCorrect && selected.has(key);
        return (
          <li
            key={option.id || option.key}
            className={cn(
              "flex items-start gap-3 rounded-[12px] border px-3.5 py-3 text-[0.82rem] leading-6",
              isCorrect
                ? "border-success/35 bg-success-wash/70 text-ink"
                : isWrongSelected
                  ? "border-clay/40 bg-clay-wash/65 text-ink"
                  : "border-line bg-surface-raised text-ink-soft",
            )}
          >
            <span
              className={cn(
                "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full font-mono text-[0.64rem] font-semibold leading-none",
                isCorrect
                  ? "bg-success text-on-primary"
                  : isWrongSelected
                    ? "bg-clay text-on-primary"
                    : "border border-line text-muted",
              )}
              aria-hidden="true"
            >
              {option.key}
            </span>
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{option.content}</span>
            {isCorrect ? (
              <span className="shrink-0 rounded-full bg-success/10 px-2 py-0.5 text-[0.62rem] font-semibold text-success">
                正确答案
              </span>
            ) : isWrongSelected ? (
              <span className="shrink-0 rounded-full bg-clay/10 px-2 py-0.5 text-[0.62rem] font-semibold text-clay">
                你的选择
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function LoadingBlock({ label }: { label: string }) {
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-3 px-4 py-14 text-center">
      <LoaderCircle className="size-5 animate-spin text-accent" aria-hidden="true" />
      <p className="text-[0.78rem] text-muted">{label}</p>
    </div>
  );
}

export function EmptyQuestionsNote({ subjectName, detail }: { subjectName?: string; detail?: string }) {
  return (
    <div
      role="status"
      className="mt-5 flex items-start gap-3 rounded-[16px] border border-dashed border-line-strong bg-paper px-4 py-4"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-muted">
        <BookX className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[0.83rem] font-semibold text-ink">
          {subjectName ? `${subjectName}里没有符合条件的题目` : "没有找到符合条件的题目"}
        </p>
        <p className="mt-1 text-[0.73rem] leading-6 text-muted">
          {detail ?? "换一个范围、题型或难度，或者先去题库补充题目，再来开始这一组练习。"}
        </p>
        <p className="mt-1 text-[0.71rem] leading-6 text-muted">
          可调整筛选条件，或 <Link to="/app/questions/import" className="font-semibold text-accent underline">导入题目</Link>。
        </p>
      </div>
    </div>
  );
}
