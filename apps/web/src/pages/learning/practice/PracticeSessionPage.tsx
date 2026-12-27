import QuickNote from "../../library/QuickNote";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleX,
  Flame,
  Lightbulb,
  LoaderCircle,
  NotebookPen,
  PenLine,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useToast } from "../../../app/ToastProvider";
import { useDocumentTitle } from "../../../app/useDocumentTitle";
import { Button, buttonStyles } from "../../../components/ui/Button";
import { Input, TextArea } from "../../../components/ui/Form";
import { ApiError } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import {
  getPracticeSession,
  selfGradePracticeItem,
  setPracticeItemMarked,
  submitPracticeItem,
  type PracticeItem,
  type PracticeSession,
  type PracticeSessionStatus,
} from "../../../lib/practice-api";
import {
  accuracyPercent,
  answerKeys,
  correctAnswerLabel,
  correctAnswerText,
  describeAnswer,
  DifficultyDots,
  errorMessage,
  formatDateTime,
  isChoiceQuestion,
  ITEM_STATUS_LABELS,
  LoadingBlock,
  MODE_LABELS,
  ReviewOptions,
  TypeBadge,
} from "./practice-shared";

type AnswerDraft = string[] | string;

function initialItemIndex(session: PracticeSession): number {
  if (session.status === "completed") return 0;
  const unanswered = session.items.findIndex((item) => item.status === "unanswered");
  if (unanswered >= 0) return unanswered;
  const pending = session.items.findIndex((item) => item.status === "awaiting_self_grade");
  return pending >= 0 ? pending : 0;
}

/** The feedback layer listens for these events; only practice sessions emit them. */
function emitPracticeFeedback(correct: boolean, combo: number): void {
  if (correct) {
    window.dispatchEvent(new CustomEvent("study-os:feedback", { detail: { event: "correct", combo } }));
  } else {
    window.dispatchEvent(new CustomEvent("study-os:feedback", { detail: { event: "wrong" } }));
  }
}

function needsResync(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === "ALREADY_ANSWERED" ||
      error.code === "PRACTICE_COMPLETED" ||
      error.code === "NOT_PENDING_SELF_GRADE" ||
      error.code === "PRACTICE_ITEM_NOT_FOUND")
  );
}

export function PracticeSessionPage() {
  const { sessionId = "" } = useParams<{ sessionId: string }>();
  const { showToast } = useToast();

  const [session, setSession] = useState<PracticeSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, AnswerDraft>>({});
  const [submitting, setSubmitting] = useState(false);
  const [selfGrading, setSelfGrading] = useState(false);
  const [marking, setMarking] = useState(false);
  const [actionError, setActionError] = useState("");
  const [answerHint, setAnswerHint] = useState("");
  const previousStatusRef = useRef<PracticeSessionStatus | null>(null);

  useDocumentTitle(session ? `${session.points ? "积分练习" : MODE_LABELS[session.mode]} · 练习` : "练习详情");

  useEffect(() => {
    let cancelled = false;
    setSession(null);
    setLoadError("");
    if (!sessionId) {
      setLoading(false);
      setLoadError("练习链接无效，请回到练习中心重新开始。");
      return;
    }
    setLoading(true);
    getPracticeSession(sessionId)
      .then((value) => {
        if (cancelled) return;
        setSession(value);
        setCurrentIndex(initialItemIndex(value));
        setDrafts({});
        setActionError("");
        setAnswerHint("");
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(errorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, reloadKey]);

  useEffect(() => {
    if (!session) {
      previousStatusRef.current = null;
      return;
    }
    const previous = previousStatusRef.current;
    previousStatusRef.current = session.status;
    if (previous === "in_progress" && session.status === "completed") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [session]);

  useEffect(() => {
    if (!session?.points || session.status === "completed") return;
    const reconnect = () => void resyncSession(session.id);
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [session]);

  async function resyncSession(targetSessionId: string, keepItemId?: string) {
    try {
      const fresh = await getPracticeSession(targetSessionId);
      setSession(fresh);
      setActionError("");
      if (keepItemId) {
        const index = fresh.items.findIndex((item) => item.id === keepItemId);
        if (index >= 0) setCurrentIndex(index);
      } else {
        setCurrentIndex(initialItemIndex(fresh));
      }
    } catch (error: unknown) {
      setActionError(errorMessage(error));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || submitting || selfGrading) return;
    const item = session.items[currentIndex] ?? session.items[0];
    if (!item || item.status !== "unanswered") return;
    const question = item.question;
    const draft = drafts[item.id];
    let answer: unknown;

    if (question.type === "multiple_choice") {
      const keys = Array.isArray(draft) ? [...new Set(draft)].sort() : [];
      if (keys.length === 0) {
        setAnswerHint("请至少选择一个选项。");
        return;
      }
      answer = keys;
    } else if (question.type === "single_choice" || question.type === "true_false") {
      const key = Array.isArray(draft) ? draft[0] : undefined;
      if (!key) {
        setAnswerHint("请选择一个选项。");
        return;
      }
      answer = [key];
    } else {
      const text = typeof draft === "string" ? draft.trim() : "";
      if (!text) {
        setAnswerHint(question.type === "fill_blank" ? "请填写你的答案。" : "请先写下你的作答。");
        return;
      }
      answer = text;
    }

    setSubmitting(true);
    setAnswerHint("");
    setActionError("");
    try {
      const result = await submitPracticeItem(session.id, item.id, answer);
      setDrafts((previous) => {
        if (!(item.id in previous)) return previous;
        const next = { ...previous };
        delete next[item.id];
        return next;
      });
      setSession(result.session);
      if (!result.requiresSelfAssessment) {
        emitPracticeFeedback(result.correct, result.session.currentCombo);
      }
    } catch (error: unknown) {
      setActionError(errorMessage(error));
      if (session.points || needsResync(error)) await resyncSession(session.id, item.id);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSelfGrade(correct: boolean) {
    if (!session || selfGrading || submitting) return;
    const item = session.items[currentIndex] ?? session.items[0];
    if (!item || item.status !== "awaiting_self_grade" || item.question.type !== "short_answer") return;
    setSelfGrading(true);
    setActionError("");
    try {
      const result = await selfGradePracticeItem(session.id, item.id, correct);
      setSession(result.session);
      emitPracticeFeedback(result.correct, result.session.currentCombo);
    } catch (error: unknown) {
      setActionError(errorMessage(error));
      if (needsResync(error)) await resyncSession(session.id, item.id);
    } finally {
      setSelfGrading(false);
    }
  }

  async function handleToggleMark() {
    if (!session || marking || submitting || selfGrading) return;
    const item = session.items[currentIndex] ?? session.items[0];
    if (!item) return;
    setMarking(true);
    try {
      const response = await setPracticeItemMarked(session.id, item.id, !item.markedForReview);
      const itemId = item.id;
      setSession((previous) =>
        previous
          ? {
              ...previous,
              items: previous.items.map((entry) =>
                entry.id === itemId ? { ...entry, markedForReview: response.markedForReview } : entry,
              ),
            }
          : previous,
      );
    } catch (error: unknown) {
      showToast(errorMessage(error), "warning");
    } finally {
      setMarking(false);
    }
  }

  function goTo(index: number) {
    if (!session) return;
    if (index < 0 || index >= session.items.length || index === currentIndex) return;
    setCurrentIndex(index);
    setAnswerHint("");
    setActionError("");
  }

  function handleKeyToggle(key: string, checked: boolean) {
    if (!session) return;
    const item = session.items[currentIndex] ?? session.items[0];
    if (!item) return;
    const itemId = item.id;
    const multiple = item.question.type === "multiple_choice";
    setDrafts((previous) => {
      const existing = previous[itemId];
      const current = Array.isArray(existing) ? existing : [];
      let next: string[];
      if (multiple) {
        next = checked ? [...new Set([...current, key])].sort() : current.filter((entry) => entry !== key);
      } else {
        next = checked ? [key] : [];
      }
      return { ...previous, [itemId]: next };
    });
    setAnswerHint("");
  }

  function handleTextDraft(value: string) {
    if (!session) return;
    const item = session.items[currentIndex] ?? session.items[0];
    if (!item) return;
    setDrafts((previous) => ({ ...previous, [item.id]: value }));
    setAnswerHint("");
  }

  if (loading) {
    return (
      <div className="page-enter paper-panel flex min-h-[18rem] items-center justify-center rounded-[26px]" data-testid="practice-session-page">
        <LoadingBlock label="正在读取这次练习…" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="page-enter flex min-h-[60vh] items-center justify-center" data-testid="practice-session-page">
        <div className="paper-panel w-full max-w-lg rounded-[26px] px-6 py-9 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-full border border-clay/30 bg-clay-wash text-clay">
            <CircleAlert className="size-5" aria-hidden="true" />
          </span>
          <p className="mt-4 font-mono text-[0.58rem] uppercase tracking-[0.18em] text-accent">PRACTICE SESSION</p>
          <h1 className="mt-2 font-serif text-[1.6rem] font-semibold tracking-[-0.03em] text-ink">这次练习打不开</h1>
          <p role="alert" className="mx-auto mt-2 max-w-sm text-[0.78rem] leading-7 text-muted">
            {loadError || "没有找到这次练习，链接可能已经失效。"}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {sessionId ? (
              <Button onClick={() => setReloadKey((key) => key + 1)}>
                <RefreshCw className="size-4" aria-hidden="true" />
                重试
              </Button>
            ) : null}
            <Link to="/app/practice" className={buttonStyles({ variant: "secondary", size: "md" })}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              返回练习中心
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const items = session.items;
  const total = items.length;
  const currentItem = items[currentIndex] ?? items[0];

  if (!currentItem) {
    return (
      <div className="page-enter flex min-h-[60vh] items-center justify-center" data-testid="practice-session-page">
        <div className="paper-panel w-full max-w-lg rounded-[26px] px-6 py-9 text-center">
          <h1 className="font-serif text-[1.6rem] font-semibold tracking-[-0.03em] text-ink">这次练习没有题目</h1>
          <p className="mx-auto mt-2 max-w-sm text-[0.78rem] leading-7 text-muted">
            回到练习中心，换一个范围重新开始就好。
          </p>
          <Link to="/app/practice" className={buttonStyles({ variant: "primary", size: "md", className: "mt-5" })}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            返回练习中心
          </Link>
        </div>
      </div>
    );
  }

  const question = currentItem.question;
  const revealed = currentItem.status !== "unanswered";
  const awaitingSelfGrade = currentItem.status === "awaiting_self_grade";
  const completed = session.status === "completed";
  const draft = drafts[currentItem.id];
  const selectedKeys = Array.isArray(draft) ? draft : [];
  const textDraft = typeof draft === "string" ? draft : "";
  const selectedAnswerKeys = answerKeys(currentItem.selectedAnswer);
  const settled = session.progress.answered + session.progress.pending;
  const progressPercent = total > 0 ? Math.min(100, Math.round((settled / total) * 100)) : 0;
  const markedCount = items.filter((item) => item.markedForReview).length;

  return (
    <div className="page-stack page-enter" data-testid="practice-session-page">
      <QuickNote />
      <header className="flex flex-col gap-5 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
        <div className="min-w-0">
          <Link
            to={session.points ? "/app/points" : "/app/practice"}
            className="inline-flex items-center gap-1.5 text-[0.74rem] font-semibold text-muted transition hover:text-accent"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            {session.points ? "积分中心" : "练习中心"}
          </Link>
          <p className="mt-4 font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">
            PRACTICE SESSION / {session.points ? "积分练习" : MODE_LABELS[session.mode]}
          </p>
          <h1 className="mt-2 max-w-3xl text-balance font-serif text-[clamp(1.9rem,3.2vw,3rem)] font-semibold leading-[1.15] tracking-[-0.04em] text-ink">
            {session.subject?.name ?? "综合练习"}
            <span className="text-accent">。</span>
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[0.68rem] text-muted">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.64rem] font-semibold",
                completed
                  ? "border-success/25 bg-success-wash text-success"
                  : "border-accent/30 bg-clay-wash text-accent",
              )}
            >
              <span
                className={cn("size-1.5 rounded-full", completed ? "bg-success" : "bg-accent")}
                aria-hidden="true"
              />
              {completed ? "已完成" : "进行中"}
            </span>
            <span className="rounded-full border border-line px-2.5 py-1">{session.points ? "积分练习" : MODE_LABELS[session.mode]}</span>
            <span>共 {session.totalQuestions} 题</span>
            <span aria-hidden="true" className="size-1 rounded-full bg-line-strong" />
            <span>{formatDateTime(session.startedAt)} 开始</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 lg:border-l lg:border-line lg:pl-7">
          <div>
            <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-muted">PROGRESS</p>
            <p className="mt-1 font-serif text-[2.3rem] font-medium leading-none tracking-[-0.04em] text-ink">
              {settled}
              <span className="text-[1rem] text-muted"> / {total}</span>
            </p>
            <p className="mt-1.5 text-[0.66rem] text-muted">已作答</p>
          </div>
          <div className="flex flex-col gap-1.5 text-[0.7rem] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <CircleCheck className="size-3.5 text-success" aria-hidden="true" /> 答对 {session.correctCount}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CircleX className="size-3.5 text-clay" aria-hidden="true" /> 答错 {session.wrongCount}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Flame className="size-3.5 text-accent" aria-hidden="true" /> 连击 {session.currentCombo} · 最佳{" "}
              {session.bestCombo}
            </span>
          </div>
        </div>
      </header>

      {completed ? <CompletionPanel session={session} /> : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:gap-7">
        <article className="paper-panel min-w-0 rounded-[26px] p-5 sm:p-7" aria-labelledby="current-question-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="font-mono text-[0.6rem] tracking-[0.16em] text-accent">
                QUESTION {String(currentIndex + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
              </span>
              <TypeBadge type={question.type} />
              <DifficultyDots difficulty={question.difficulty} />
            </div>
            <button
              type="button"
              aria-pressed={currentItem.markedForReview}
              onClick={() => void handleToggleMark()}
              disabled={marking || submitting || selfGrading}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[0.7rem] font-semibold transition disabled:opacity-50",
                currentItem.markedForReview
                  ? "border-accent bg-clay-wash text-accent"
                  : "border-line bg-surface-raised text-ink-soft hover:border-line-strong",
              )}
            >
              {currentItem.markedForReview ? (
                <BookmarkCheck className="size-3.5" aria-hidden="true" />
              ) : (
                <Bookmark className="size-3.5" aria-hidden="true" />
              )}
              {currentItem.markedForReview ? "已标记待复习" : "标记待复习"}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[0.68rem] text-muted">
            <span>{question.subject?.name ?? session.subject?.name ?? "综合题库"}</span>
            {question.chapter ? (
              <>
                <span aria-hidden="true" className="size-1 rounded-full bg-line-strong" />
                <span>{question.chapter.name}</span>
              </>
            ) : null}
            {question.knowledgePoints.map((point) => (
              <span key={point.id} className="rounded-full bg-paper px-2 py-0.5 text-[0.64rem] text-ink-soft">
                #{point.name}
              </span>
            ))}
          </div>

          <h2
            id="current-question-heading"
            className="mt-5 whitespace-pre-wrap break-words text-[1.04rem] font-medium leading-8 tracking-[-0.005em] text-ink sm:text-[1.12rem]"
          >
            {question.stem}
          </h2>

          {!revealed ? (
            <form onSubmit={handleSubmit} noValidate className="mt-6">
              {isChoiceQuestion(question.type) ? (
                <fieldset disabled={submitting}>
                  <legend className="mb-2.5 text-[0.74rem] font-semibold text-ink-soft">
                    {question.type === "multiple_choice" ? "选择所有正确的选项" : "选择一个选项"}
                  </legend>
                  <div className="flex flex-col gap-2.5">
                    {question.options.map((option) => {
                      const checked = selectedKeys.includes(option.key);
                      const inputType = question.type === "multiple_choice" ? "checkbox" : "radio";
                      return (
                        <label
                          key={option.id || option.key}
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-[14px] border px-4 py-3.5 transition duration-150",
                            checked
                              ? "border-accent bg-clay-wash/70"
                              : "border-line bg-surface-raised hover:border-line-strong",
                            submitting && "cursor-not-allowed opacity-70",
                          )}
                        >
                          <input
                            type={inputType}
                            name={`practice-question-${currentItem.id}`}
                            value={option.key}
                            checked={checked}
                            onChange={(event) => handleKeyToggle(option.key, event.target.checked)}
                            disabled={submitting}
                            className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
                          />
                          <span className="min-w-0 text-[0.86rem] leading-6 text-ink-soft">
                            <span className="mr-2 font-mono text-[0.76rem] font-semibold text-ink">{option.key}</span>{" "}
                            <span className="whitespace-pre-wrap break-words">{option.content}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ) : question.type === "fill_blank" ? (
                <div>
                  <label
                    htmlFor={`practice-answer-${currentItem.id}`}
                    className="mb-2 block text-[0.74rem] font-semibold text-ink-soft"
                  >
                    填写答案
                  </label>
                  <Input
                    id={`practice-answer-${currentItem.id}`}
                    value={textDraft}
                    onChange={(event) => handleTextDraft(event.target.value)}
                    placeholder="在这里写下你的答案"
                    autoComplete="off"
                    maxLength={2000}
                    disabled={submitting}
                    invalid={Boolean(answerHint)}
                  />
                  <p className="mt-2 text-[0.68rem] leading-5 text-muted">
                    填空答案由服务端自动判分，忽略大小写与常见标点差异。
                  </p>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor={`practice-answer-${currentItem.id}`}
                    className="mb-2 block text-[0.74rem] font-semibold text-ink-soft"
                  >
                    你的作答
                  </label>
                  <TextArea
                    id={`practice-answer-${currentItem.id}`}
                    value={textDraft}
                    onChange={(event) => handleTextDraft(event.target.value)}
                    rows={5}
                    placeholder="写下你的思路或答案，提交后对照参考答案自评。"
                    maxLength={2000}
                    disabled={submitting}
                    invalid={Boolean(answerHint)}
                  />
                  <p className="mt-2 text-[0.68rem] leading-5 text-muted">
                    简答题提交后需要对照参考答案自评，最多 2000 字。
                  </p>
                </div>
              )}

              {answerHint ? (
                <p role="alert" className="mt-3 text-[0.74rem] leading-5 text-clay">
                  {answerHint}
                </p>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button type="submit" size="md" disabled={submitting} className="min-w-32">
                  {submitting ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCheck className="size-4" aria-hidden="true" />
                  )}
                  {submitting ? "正在判分…" : "提交答案"}
                </Button>
                <span className="text-[0.7rem] text-muted">
                  {question.type === "short_answer" ? "提交后对照参考答案自评" : "提交后立即查看答案与解析"}
                </span>
              </div>
            </form>
          ) : (
            <div className="mt-6 border-t border-line pt-5">
              <ResultBanner status={currentItem.status} />

              <ReviewOptions question={question} selectedKeys={selectedAnswerKeys} />

              <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-[14px] border border-line bg-surface-raised px-4 py-3">
                  <dt className="text-[0.64rem] font-semibold tracking-[0.08em] text-muted">你的答案</dt>
                  <dd className="mt-1.5 whitespace-pre-wrap break-words text-[0.8rem] leading-6 text-ink">
                    {describeAnswer(question, currentItem.selectedAnswer)}
                  </dd>
                </div>
                <div className="rounded-[14px] border border-success/25 bg-success-wash/50 px-4 py-3">
                  <dt className="text-[0.64rem] font-semibold tracking-[0.08em] text-success">
                    {correctAnswerLabel(question)}
                  </dt>
                  <dd className="mt-1.5 whitespace-pre-wrap break-words text-[0.8rem] leading-6 text-ink">
                    {correctAnswerText(question)}
                  </dd>
                </div>
              </dl>

              {question.type === "short_answer" && question.rubric?.trim() ? (
                <div className="mt-3 rounded-[14px] border border-line bg-paper px-4 py-3">
                  <p className="text-[0.64rem] font-semibold tracking-[0.08em] text-muted">评分要点</p>
                  <p className="mt-1.5 whitespace-pre-wrap break-words text-[0.78rem] leading-6 text-ink-soft">
                    {question.rubric}
                  </p>
                </div>
              ) : null}

              {awaitingSelfGrade ? (
                <div className="mt-4 rounded-[16px] border border-accent/25 bg-clay-wash/60 p-4">
                  <p className="text-[0.82rem] font-semibold text-ink">对照参考答案，你的作答能得几分？</p>
                  <p className="mt-1 text-[0.72rem] leading-6 text-muted">
                    自评会如实记录，并影响连击与错题本的复习安排。
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2.5">
                    <Button
                      size="md"
                      onClick={() => void handleSelfGrade(true)}
                      disabled={selfGrading || submitting}
                    >
                      <CircleCheck className="size-4" aria-hidden="true" />
                      我答对了
                    </Button>
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => void handleSelfGrade(false)}
                      disabled={selfGrading || submitting}
                    >
                      <RotateCcw className="size-4" aria-hidden="true" />
                      还需复习
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="mt-4 rounded-[16px] border border-line bg-paper px-4 py-4 sm:px-5">
                <div className="flex items-center gap-2 text-[0.72rem] font-semibold tracking-[0.04em] text-ink-soft">
                  <Lightbulb className="size-4 text-accent" aria-hidden="true" />
                  答案解析
                </div>
                {question.explanation?.trim() ? (
                  <p className="mt-2 whitespace-pre-wrap break-words text-[0.82rem] leading-7 text-ink-soft">
                    {question.explanation}
                  </p>
                ) : (
                  <p className="mt-2 text-[0.76rem] leading-6 text-muted">这道题没有提供文字解析。</p>
                )}
                {question.source?.trim() ? (
                  <p className="mt-3 text-[0.66rem] text-muted">来源：{question.source}</p>
                ) : null}
              </div>
            </div>
          )}

          {actionError ? (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center gap-2.5 rounded-[14px] border border-clay/25 bg-clay-wash px-4 py-3 text-[0.76rem] leading-6 text-clay"
            >
              <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">{actionError}</span>
              <button
                type="button"
                onClick={() => void resyncSession(session.id, currentItem.id)}
                className="font-semibold underline underline-offset-4"
              >
                刷新题目状态
              </button>
            </div>
          ) : null}

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-5">
            <Button
              variant="secondary"
              size="md"
              onClick={() => goTo(currentIndex - 1)}
              disabled={currentIndex <= 0}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              上一题
            </Button>
            <span className="font-mono text-[0.66rem] tracking-[0.08em] text-muted">
              {currentIndex + 1} / {total}
            </span>
            <Button
              variant="secondary"
              size="md"
              onClick={() => goTo(currentIndex + 1)}
              disabled={currentIndex >= total - 1}
            >
              下一题
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </article>

        <aside className="flex flex-col gap-5 xl:sticky xl:top-[calc(var(--header-height)+1.5rem)]">
          <section className="paper-panel rounded-[24px] p-5" aria-labelledby="question-navigator-heading">
            <div className="flex items-center justify-between gap-3">
              <h2
                id="question-navigator-heading"
                className="font-serif text-[1.12rem] font-semibold tracking-[-0.02em] text-ink"
              >
                题目导航
              </h2>
              <span className="font-mono text-[0.64rem] text-muted">
                {settled}/{total}
              </span>
            </div>
            <div
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-paper"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={settled}
              aria-label="练习进度"
            >
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <p className="mt-2 text-[0.68rem] leading-5 text-muted">
              已作答 {settled} / {total}，答对 {session.correctCount} · 答错 {session.wrongCount}
              {session.progress.pending > 0 ? ` · 待自评 ${session.progress.pending}` : ""}
            </p>
            <ol className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-8 xl:grid-cols-5" aria-label="题目列表">
              {items.map((item, index) => {
                const isCurrent = index === currentIndex;
                const statusClasses =
                  item.status === "correct"
                    ? "border-success/40 bg-success-wash text-success hover:border-success"
                    : item.status === "wrong"
                      ? "border-clay/40 bg-clay-wash text-clay hover:border-clay"
                      : item.status === "awaiting_self_grade"
                        ? "border-accent/45 bg-paper text-accent hover:border-accent"
                        : "border-line bg-surface-raised text-ink-soft hover:border-line-strong";
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => goTo(index)}
                      aria-current={isCurrent ? "step" : undefined}
                      aria-label={`第 ${index + 1} 题，${ITEM_STATUS_LABELS[item.status]}${item.markedForReview ? "，已标记复习" : ""}`}
                      title={`第 ${index + 1} 题 · ${ITEM_STATUS_LABELS[item.status]}`}
                      className={cn(
                        "relative grid aspect-square w-full place-items-center rounded-[10px] border text-[0.76rem] font-semibold tabular-nums transition",
                        statusClasses,
                        isCurrent && "ring-2 ring-accent ring-offset-2 ring-offset-surface",
                      )}
                    >
                      {index + 1}
                      {item.markedForReview ? (
                        <Bookmark
                          className="absolute right-0.5 top-0.5 size-2.5 text-accent"
                          fill="currentColor"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-line pt-4 text-[0.67rem] text-muted">
              <span className="inline-flex items-center gap-2">
                <span className="size-3 rounded-[4px] border border-line bg-surface-raised" aria-hidden="true" />
                未作答
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="size-3 rounded-[4px] border border-success/40 bg-success-wash" aria-hidden="true" />
                答对
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="size-3 rounded-[4px] border border-clay/40 bg-clay-wash" aria-hidden="true" />
                答错
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="size-3 rounded-[4px] border border-accent/45 bg-paper" aria-hidden="true" />
                待自评
              </span>
            </div>
            {markedCount > 0 ? (
              <p className="mt-3 text-[0.67rem] leading-5 text-muted">
                书签角标表示已标记待复习，共 {markedCount} 题。
              </p>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}

function ResultBanner({ status }: { status: PracticeItem["status"] }) {
  if (status === "awaiting_self_grade") {
    return (
      <div
        role="status"
        className="flex items-start gap-3 rounded-[16px] border border-accent/25 bg-clay-wash/60 px-4 py-4"
      >
        <PenLine className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[0.84rem] font-semibold text-ink">已提交，请对照参考答案自评</p>
          <p className="mt-1 text-[0.72rem] leading-6 text-muted">
            你的作答已保存。看完参考答案与评分要点后，选择“我答对了”或“还需复习”。
          </p>
        </div>
      </div>
    );
  }
  if (status === "correct") {
    return (
      <div
        role="status"
        className="flex items-start gap-3 rounded-[16px] border border-success/30 bg-success-wash px-4 py-4"
      >
        <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[0.84rem] font-semibold text-success">回答正确</p>
          <p className="mt-1 text-[0.72rem] leading-6 text-ink-soft">思路对了。看完解析，把这份确定留下来。</p>
        </div>
      </div>
    );
  }
  return (
    <div role="status" className="flex items-start gap-3 rounded-[16px] border border-clay/30 bg-clay-wash px-4 py-4">
      <CircleX className="mt-0.5 size-5 shrink-0 text-clay" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[0.84rem] font-semibold text-clay">回答错误</p>
        <p className="mt-1 text-[0.72rem] leading-6 text-ink-soft">
          别急，先读完解析，再看正确答案；这道题已经收进错题本。
        </p>
      </div>
    </div>
  );
}

function CompletionPanel({ session }: { session: PracticeSession }) {
  const percent = accuracyPercent(session.correctCount, session.totalQuestions) ?? 0;
  return (
    <section
      className="paper-panel relative overflow-hidden rounded-[26px]"
      aria-labelledby="completion-heading"
      data-testid="practice-completion-panel"
    >
      <span className="absolute left-0 top-8 h-20 w-[3px] rounded-r-full bg-highlight" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -right-12 -top-16 size-52 rounded-full border border-line/60"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-4 -top-8 size-32 rounded-full border border-line/50"
        aria-hidden="true"
      />
      <div className="relative grid gap-6 p-6 sm:p-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-9">
        <div className="min-w-0">
          <p className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-accent">
            SESSION COMPLETE / 本组完成
          </p>
          <h2
            id="completion-heading"
            className="mt-2.5 font-serif text-[clamp(1.7rem,2.6vw,2.35rem)] font-semibold leading-[1.2] tracking-[-0.035em] text-ink"
          >
            {session.points ? "本组获得 " + (session.points.reward ?? 0) / 2 + " SP" : "这一组，完成了"}<span className="text-accent">。</span>
          </h2>
          <p className="mt-2.5 max-w-xl text-[0.78rem] leading-7 text-muted">
            {session.wrongCount > 0
              ? "做错的题已经收进错题本，记得按复习时间回来看它们。"
              : "全部答对，保持这个节奏，再练一组巩固手感。"}
          </p>
          <div className="mt-4 grid max-w-md grid-cols-3 divide-x divide-line border-y border-line py-3">
            <div className="pr-3">
              <p className="font-serif text-[1.7rem] font-semibold leading-none tracking-[-0.03em] text-success">
                {session.correctCount}
              </p>
              <p className="mt-1.5 text-[0.66rem] text-muted">答对</p>
            </div>
            <div className="px-3">
              <p className="font-serif text-[1.7rem] font-semibold leading-none tracking-[-0.03em] text-clay">
                {session.wrongCount}
              </p>
              <p className="mt-1.5 text-[0.66rem] text-muted">答错</p>
            </div>
            <div className="pl-3">
              <p className="font-serif text-[1.7rem] font-semibold leading-none tracking-[-0.03em] text-accent">
                {session.bestCombo}
              </p>
              <p className="mt-1.5 text-[0.66rem] text-muted">最佳连击</p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <Link
              to={session.points ? "/app/points" : "/app/practice"}
              state={{ mode: session.mode, subjectId: session.subject?.id }}
              className={buttonStyles({ variant: "primary", size: "md" })}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              {session.points ? "返回积分中心" : "再练一次"}
            </Link>
            <Link to="/app/wrong-book" className={buttonStyles({ variant: "secondary", size: "md" })}>
              <NotebookPen className="size-4" aria-hidden="true" />
              查看错题本
            </Link>
            <Link to="/app/practice" className={buttonStyles({ variant: "ghost", size: "md" })}>
              返回练习中心
            </Link>
          </div>
        </div>
        <div className="flex items-center gap-5 lg:flex-col lg:items-end lg:gap-2 lg:border-l lg:border-line lg:pl-8">
          <p className="font-serif text-[clamp(4.2rem,7vw,5.8rem)] font-medium leading-[0.85] tracking-[-0.06em] text-ink">
            {percent}
            <span className="align-top font-sans text-[1.35rem] tracking-normal text-muted">%</span>
          </p>
          <p className="text-[0.7rem] text-muted">本组正确率 · 共 {session.totalQuestions} 题</p>
        </div>
      </div>
    </section>
  );
}
