import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CloudOff,
  Flag,
  LoaderCircle,
  Send,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useToast } from "../../../app/ToastProvider";
import { BrandLoader } from "../../../components/Brand";
import { Button, buttonStyles } from "../../../components/ui/Button";
import { Input, TextArea } from "../../../components/ui/Form";
import { Modal } from "../../../components/ui/Modal";
import { ApiError } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import {
  getExamSession,
  saveExamAnswer,
  submitExamSession,
  type ExamAnswerState,
  type ExamSession,
  type ExamSessionItem,
} from "../../../lib/exams-api";
import {
  clearPendingAnswers,
  newPendingRevision,
  readPendingAnswers,
  removePendingAnswer,
  writePendingAnswer,
  type PendingAnswerEntry,
  type PendingAnswerMap,
} from "./exam-pending";
import {
  ExamAlert,
  ExamErrorPanel,
  answerIsAnswered,
  answerKeys,
  choiceOptions,
  examErrorMessage,
  examTypeLabel,
  formatCountdown,
  formatScore,
  normalizeAnswerForSave,
} from "./exam-shared";

type SavePhase = "saved" | "saving" | "offline";

const SAVE_DEBOUNCE_MS = 350;
const RETRY_INTERVAL_MS = 3000;
const AUTO_SUBMIT_RETRY_MS = 3000;
const URGENT_THRESHOLD_MS = 60_000;
const CHOICE_TYPES = new Set(["single_choice", "multiple_choice", "true_false"]);

function emptyAnswerState(item: ExamSessionItem): ExamAnswerState {
  return { selectedAnswer: item.selectedAnswer, markedForReview: item.markedForReview };
}

function SaveStatus({ phase }: { phase: SavePhase }) {
  if (phase === "saved") {
    return (
      <span role="status" aria-live="polite" className="inline-flex items-center gap-1.5 text-[0.7rem] font-semibold text-success">
        <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
        已保存
      </span>
    );
  }
  if (phase === "offline") {
    return (
      <span role="status" aria-live="polite" className="inline-flex items-center gap-1.5 text-[0.7rem] font-semibold text-clay">
        <CloudOff className="size-3.5 shrink-0" aria-hidden="true" />
        离线，已暂存，恢复网络后会重试
      </span>
    );
  }
  return (
    <span role="status" aria-live="polite" className="inline-flex items-center gap-1.5 text-[0.7rem] font-semibold text-muted">
      <LoaderCircle className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
      保存中
    </span>
  );
}

export function ExamSessionPage() {
  const { sessionId = "" } = useParams<{ sessionId: string }>();
  // Keyed by session id so every exam attempt gets an isolated offline queue and countdown.
  return <ExamSessionRunner key={sessionId} sessionId={sessionId} />;
}

function ExamSessionRunner({ sessionId }: { sessionId: string }) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const reportPath = useMemo(() => `/app/exams/sessions/${encodeURIComponent(sessionId)}/report`, [sessionId]);

  const [session, setSession] = useState<ExamSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, ExamAnswerState>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingMs, setRemainingMs] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [offline, setOffline] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  /* --------------------------------------------------------------- */
  /* Refs: stable homes for timers, queue, and clock data            */
  /* --------------------------------------------------------------- */
  const mountedRef = useRef(true);
  const answersRef = useRef<Record<string, ExamAnswerState>>({});
  const pendingRef = useRef<PendingAnswerMap>({});
  const timersRef = useRef<Map<string, number>>(new Map());
  const inFlightRef = useRef<Map<string, Promise<void>>>(new Map());
  const offlineRef = useRef(false);
  const submittedRef = useRef(false);
  const submitPromiseRef = useRef<Promise<boolean> | null>(null);
  const endedToastRef = useRef(false);
  const saveErrorToastRef = useRef(false);
  const storageWarnedRef = useRef(false);
  const deadlineRef = useRef(0);
  const offsetRef = useRef(0);
  const lastAutoAttemptRef = useRef(0);
  const autoErrorShownRef = useRef(false);
  const questionCardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const timer of timersRef.current.values()) window.clearTimeout(timer);
      timersRef.current.clear();
    };
  }, []);

  const warnStorage = useCallback(() => {
    if (storageWarnedRef.current) return;
    storageWarnedRef.current = true;
    showToast("浏览器无法写入本地暂存，离线时未保存的答案可能会丢失。", "warning");
  }, [showToast]);

  /**
   * Durably enqueue one item's latest answer. Memory is updated immediately and the
   * entry is written to localStorage before any network attempt is made.
   */
  const enqueueAnswer = useCallback(
    (itemId: string, next: ExamAnswerState): PendingAnswerEntry => {
      const entry: PendingAnswerEntry = {
        selectedAnswer: next.selectedAnswer,
        markedForReview: next.markedForReview,
        updatedAt: Date.now(),
        revision: newPendingRevision(),
      };
      pendingRef.current = { ...pendingRef.current, [itemId]: entry };
      if (!writePendingAnswer(sessionId, itemId, entry)) warnStorage();
      return entry;
    },
    [sessionId, warnStorage],
  );

  /** Handles a failed answer PATCH. Returns true when the exam should stop saving. */
  const handleSaveFailure = useCallback(
    (error: unknown): boolean => {
      if (error instanceof ApiError) {
        if (error.status === 409 && (error.code === "EXAM_ENDED" || error.code === "EXAM_SUBMITTED")) {
          // The exam was finalized on the server (time up, or submitted from somewhere else).
          submittedRef.current = true;
          pendingRef.current = {};
          clearPendingAnswers(sessionId);
          if (mountedRef.current) {
            setPendingCount(0);
            offlineRef.current = false;
            setOffline(false);
            if (!endedToastRef.current) {
              endedToastRef.current = true;
              showToast(error.message || "这场考试已经结束，正在打开成绩报告。", "info");
            }
            navigate(reportPath, { replace: true });
          }
          return true;
        }
        const isNetwork = error.status === 0 || error.code === "NETWORK_ERROR";
        if (isNetwork) offlineRef.current = true;
        if (!isNetwork && !saveErrorToastRef.current) {
          saveErrorToastRef.current = true;
          if (mountedRef.current) showToast(error.message || "答案保存失败，请稍后重试。", "warning");
        }
      } else {
        offlineRef.current = true;
      }
      if (mountedRef.current) {
        setPendingCount(Object.keys(pendingRef.current).length);
        setOffline(offlineRef.current);
      }
      return false;
    },
    [sessionId, reportPath, navigate, showToast],
  );

  /**
   * Sends the newest pending value for one item. If the value changes while a request is
   * in flight the loop picks up the newer entry and sends it afterwards. Network failures
   * leave the entry untouched in localStorage for the retry loop / online event.
   */
  const flushItem = useCallback(
    (itemId: string): Promise<void> => {
      const existing = inFlightRef.current.get(itemId);
      if (existing) return existing;
      const task = (async () => {
        try {
          while (true) {
            if (submittedRef.current) break;
            const sent = pendingRef.current[itemId];
            if (!sent) break;
            try {
              await saveExamAnswer(sessionId, itemId, {
                selectedAnswer: sent.selectedAnswer,
                markedForReview: sent.markedForReview,
              });
            } catch (error) {
              handleSaveFailure(error);
              break;
            }
            // Accepted by the server.
            offlineRef.current = false;
            saveErrorToastRef.current = false;
            if (pendingRef.current[itemId] === sent) {
              const next = { ...pendingRef.current };
              delete next[itemId];
              pendingRef.current = next;
              removePendingAnswer(sessionId, itemId, sent.revision);
            }
            if (mountedRef.current) {
              setPendingCount(Object.keys(pendingRef.current).length);
              setOffline(false);
            }
            if (!mountedRef.current) break;
          }
        } finally {
          inFlightRef.current.delete(itemId);
        }
      })();
      inFlightRef.current.set(itemId, task);
      return task;
    },
    [sessionId, handleSaveFailure],
  );

  const scheduleFlush = useCallback(
    (itemId: string, delay: number) => {
      const existing = timersRef.current.get(itemId);
      if (existing !== undefined) window.clearTimeout(existing);
      const timer = window.setTimeout(() => {
        timersRef.current.delete(itemId);
        void flushItem(itemId);
      }, delay);
      timersRef.current.set(itemId, timer);
    },
    [flushItem],
  );

  /** POST submit (idempotent on the server). Shared by manual and automatic submission. */
  const submitSession = useCallback((): Promise<boolean> => {
    if (submittedRef.current) return Promise.resolve(true);
    if (submitPromiseRef.current) return submitPromiseRef.current;
    const task = (async () => {
      try {
        await submitExamSession(sessionId);
        submittedRef.current = true;
        pendingRef.current = {};
        clearPendingAnswers(sessionId);
        for (const timer of timersRef.current.values()) window.clearTimeout(timer);
        timersRef.current.clear();
        if (mountedRef.current) {
          setPendingCount(0);
          setOffline(false);
          navigate(reportPath, { replace: true });
        }
        return true;
      } finally {
        submitPromiseRef.current = null;
      }
    })();
    submitPromiseRef.current = task;
    return task;
  }, [sessionId, reportPath, navigate]);

  /* --------------------------------------------------------------- */
  /* Load session, merge durable pending answers, then flush them    */
  /* --------------------------------------------------------------- */
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    setSession(null);
    submittedRef.current = false;
    submitPromiseRef.current = null;
    lastAutoAttemptRef.current = 0;
    autoErrorShownRef.current = false;
    endedToastRef.current = false;

    getExamSession(sessionId)
      .then((loaded) => {
        if (cancelled) return;
        if (loaded.status !== "in_progress") {
          // Already submitted (maybe from another tab) or auto-finalized by the server.
          pendingRef.current = {};
          clearPendingAnswers(sessionId);
          navigate(reportPath, { replace: true });
          return;
        }

        const itemIds = new Set(loaded.questions.map((item) => item.itemId));
        const stored = readPendingAnswers(sessionId);
        const pending: PendingAnswerMap = {};
        for (const [itemId, entry] of Object.entries(stored)) {
          if (itemIds.has(itemId)) pending[itemId] = entry;
          else removePendingAnswer(sessionId, itemId);
        }

        const merged: Record<string, ExamAnswerState> = {};
        for (const item of loaded.questions) {
          const local = pending[item.itemId];
          merged[item.itemId] = local
            ? { selectedAnswer: local.selectedAnswer, markedForReview: local.markedForReview }
            : emptyAnswerState(item);
        }

        const deadlineMs = Date.parse(loaded.deadlineAt);
        const serverNowMs = Date.parse(loaded.serverNow);
        deadlineRef.current = Number.isFinite(deadlineMs)
          ? deadlineMs
          : Date.now() + loaded.durationMinutes * 60_000;
        offsetRef.current = Number.isFinite(serverNowMs) ? serverNowMs - Date.now() : 0;

        pendingRef.current = pending;
        answersRef.current = merged;
        offlineRef.current = typeof navigator !== "undefined" && navigator.onLine === false;

        setAnswers(merged);
        setCurrentIndex(0);
        setPendingCount(Object.keys(pending).length);
        setOffline(offlineRef.current);
        setRemainingMs(deadlineRef.current - (Date.now() + offsetRef.current));
        setSession(loaded);
        setLoading(false);

        // Retry anything that was left pending by a previous visit (page closed, offline, refresh).
        for (const itemId of Object.keys(pending)) void flushItem(itemId);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSession(null);
        setLoading(false);
        setLoadError(examErrorMessage(error, "暂时无法加载这场考试，请稍后再试。"));
      });

    return () => {
      cancelled = true;
    };
  }, [sessionId, reloadKey, navigate, reportPath, flushItem]);

  /* --------------------------------------------------------------- */
  /* Retry pending saves: every 3s, and immediately when back online */
  /* --------------------------------------------------------------- */
  useEffect(() => {
    if (!session || session.status !== "in_progress") return;
    const retry = (forceFresh: boolean) => {
      for (const itemId of Object.keys(pendingRef.current)) {
        if (!forceFresh && timersRef.current.has(itemId)) continue;
        void flushItem(itemId);
      }
    };
    const interval = window.setInterval(() => retry(false), RETRY_INTERVAL_MS);
    const onOnline = () => {
      offlineRef.current = false;
      if (mountedRef.current) setOffline(false);
      retry(true);
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", onOnline);
    };
  }, [session, flushItem]);

  /* --------------------------------------------------------------- */
  /* Countdown: deadlineAt - serverNow offset, ticked every 250ms    */
  /* --------------------------------------------------------------- */
  useEffect(() => {
    if (!session || session.status !== "in_progress") return;
    const tick = () => {
      const remaining = deadlineRef.current - (Date.now() + offsetRef.current);
      if (!Number.isFinite(remaining)) return;
      setRemainingMs(remaining);
      if (remaining > 0 || submittedRef.current) return;
      const now = Date.now();
      if (now - lastAutoAttemptRef.current < AUTO_SUBMIT_RETRY_MS) return;
      lastAutoAttemptRef.current = now;
      void submitSession().catch((error: unknown) => {
        if (!mountedRef.current || autoErrorShownRef.current) return;
        autoErrorShownRef.current = true;
        showToast(
          examErrorMessage(error, "自动交卷暂时没有成功，系统会继续重试，请保持网络连接。"),
          "warning",
        );
      });
    };
    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [session, submitSession, showToast]);

  /* --------------------------------------------------------------- */
  /* Answer editing                                                   */
  /* --------------------------------------------------------------- */
  function updateAnswer(item: ExamSessionItem, mutate: (current: ExamAnswerState) => ExamAnswerState) {
    const current = answersRef.current[item.itemId] ?? emptyAnswerState(item);
    const next = mutate(current);
    answersRef.current = { ...answersRef.current, [item.itemId]: next };
    setAnswers(answersRef.current);
    enqueueAnswer(item.itemId, {
      selectedAnswer: normalizeAnswerForSave(item.question.type, next.selectedAnswer),
      markedForReview: next.markedForReview,
    });
    setPendingCount(Object.keys(pendingRef.current).length);
    setOffline(offlineRef.current);
    scheduleFlush(item.itemId, SAVE_DEBOUNCE_MS);
  }

  function chooseSingleOption(item: ExamSessionItem, key: string) {
    const current = answersRef.current[item.itemId] ?? emptyAnswerState(item);
    const keys = answerKeys(current.selectedAnswer);
    if (keys.length === 1 && keys[0] === key) return;
    updateAnswer(item, (state) => ({ ...state, selectedAnswer: [key] }));
  }

  function toggleFlag(item: ExamSessionItem) {
    updateAnswer(item, (state) => ({ ...state, markedForReview: !state.markedForReview }));
  }

  function goToQuestion(nextIndex: number) {
    const total = session?.questions.length ?? 0;
    if (total === 0) return;
    const clamped = Math.max(0, Math.min(total - 1, nextIndex));
    if (clamped === currentIndex) return;
    setCurrentIndex(clamped);
    window.requestAnimationFrame(() => {
      questionCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  async function handleConfirmSubmit() {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      // Flush every pending save before handing in, so the latest answers are graded.
      for (const timer of timersRef.current.values()) window.clearTimeout(timer);
      timersRef.current.clear();
      await Promise.all([...inFlightRef.current.values()]);
      const ids = Object.keys(pendingRef.current);
      if (ids.length > 0) await Promise.all(ids.map((itemId) => flushItem(itemId)));
      await Promise.all([...inFlightRef.current.values()]);
      if (Object.keys(pendingRef.current).length > 0) {
        setSubmitError("还有答案没有保存到服务器。请检查网络，恢复后再交卷，以免漏记刚刚的作答。");
        return;
      }
      await submitSession();
    } catch (error) {
      if (mountedRef.current) setSubmitError(examErrorMessage(error, "交卷失败，请稍后再试。"));
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  }

  /* --------------------------------------------------------------- */
  /* Render                                                           */
  /* --------------------------------------------------------------- */
  if (loading) {
    return (
      <div className="page-enter">
        <BrandLoader label="正在准备这场考试…" />
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className="page-enter">
        <ExamErrorPanel
          title="这场考试暂时打不开"
          message={loadError || "没有找到这场考试，可能已被删除。"}
          onRetry={() => setReloadKey((key) => key + 1)}
        >
          <Link to="/app/exams" className={buttonStyles({ variant: "secondary", size: "sm" })}>
            返回模拟考试
          </Link>
        </ExamErrorPanel>
      </div>
    );
  }

  const totalCount = session.questions.length;
  const currentItem = session.questions[currentIndex] ?? session.questions[0];

  if (totalCount === 0 || !currentItem) {
    return (
      <div className="page-enter">
        <ExamErrorPanel title="这场考试没有题目" message="试卷里没有可用于作答的题目，请返回模拟考试重新组卷。">
          <Link to="/app/exams" className={buttonStyles({ variant: "primary", size: "sm" })}>
            返回模拟考试
          </Link>
        </ExamErrorPanel>
      </div>
    );
  }

  const currentAnswer = answers[currentItem.itemId] ?? emptyAnswerState(currentItem);
  const selectedKeys = answerKeys(currentAnswer.selectedAnswer);
  const textValue = typeof currentAnswer.selectedAnswer === "string" ? currentAnswer.selectedAnswer : "";
  const flagged = currentAnswer.markedForReview;
  const isChoice = CHOICE_TYPES.has(currentItem.question.type);
  const isMultiple = currentItem.question.type === "multiple_choice";
  const optionList = choiceOptions(currentItem.question);

  const answeredCount = session.questions.reduce(
    (count, item) => count + (answerIsAnswered(answers[item.itemId]?.selectedAnswer) ? 1 : 0),
    0,
  );
  const flaggedCount = session.questions.reduce(
    (count, item) => count + (answers[item.itemId]?.markedForReview ? 1 : 0),
    0,
  );
  const unansweredCount = totalCount - answeredCount;
  const progressPercent = totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;
  const urgent = remainingMs <= URGENT_THRESHOLD_MS;
  const savePhase: SavePhase = pendingCount === 0 ? "saved" : offline ? "offline" : "saving";

  return (
    <div className="page-enter flex flex-col gap-5">
      <header className="border-b border-line pb-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">EXAM IN PROGRESS / 模拟考试</span>
              <span className="rounded-full border border-success/25 bg-success-wash px-2.5 py-1 text-[0.62rem] font-semibold text-success">
                考试进行中
              </span>
            </div>
            <h1 className="mt-2.5 break-words font-serif text-[clamp(1.75rem,3.1vw,2.9rem)] font-semibold leading-[1.15] tracking-[-0.035em] text-ink">
              {session.title}
            </h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.72rem] text-muted">
              <span>共 {totalCount} 题</span>
              <span className="text-line-strong" aria-hidden="true">/</span>
              <span>满分 {formatScore(session.maxScore)} 分</span>
              <span className="text-line-strong" aria-hidden="true">/</span>
              <span>时长 {session.durationMinutes} 分钟</span>
            </p>
          </div>

          <div
            className={cn(
              "shrink-0 self-start rounded-[18px] px-5 py-3 text-right transition-colors lg:self-auto",
              urgent ? "bg-accent text-on-accent" : "bg-primary text-on-primary",
            )}
          >
            <p className="flex items-center justify-end gap-1.5 font-mono text-[0.54rem] uppercase tracking-[0.16em] opacity-80">
              <Clock3 className="size-3" aria-hidden="true" />
              剩余时间
            </p>
            <p
              className="mt-1 font-mono text-[2.05rem] font-semibold leading-none tracking-[-0.02em] tabular-nums"
              aria-label={`剩余时间 ${formatCountdown(remainingMs)}`}
            >
              {formatCountdown(remainingMs)}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex min-w-[12rem] flex-1 items-center gap-3">
            <div
              className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-line/70"
              role="progressbar"
              aria-label="答题进度"
              aria-valuemin={0}
              aria-valuemax={totalCount}
              aria-valuenow={answeredCount}
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <span className="shrink-0 text-[0.72rem] font-semibold text-ink-soft">
              已答 {answeredCount} / {totalCount}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <SaveStatus phase={savePhase} />
          </div>
        </div>
      </header>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem] xl:gap-6">
        <div className="min-w-0">
          <article
            ref={questionCardRef}
            className="paper-panel scroll-mt-24 rounded-[26px] p-5 sm:p-7"
            aria-labelledby="exam-question-heading"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
                <h2
                  id="exam-question-heading"
                  className="font-serif text-[1.25rem] font-semibold tracking-[-0.02em] text-ink"
                >
                  第 {currentIndex + 1} 题
                  <span className="ml-1.5 font-sans text-[0.72rem] font-normal tracking-normal text-muted">
                    / 共 {totalCount} 题
                  </span>
                </h2>
                <span className="rounded-full bg-clay-wash px-2.5 py-1 text-[0.64rem] font-semibold text-clay">
                  {examTypeLabel(currentItem.question.type)}
                </span>
                <span className="rounded-full border border-line px-2.5 py-1 text-[0.64rem] text-muted">
                  {formatScore(currentItem.score)} 分
                </span>
                <span className="text-[0.68rem] text-muted">{currentItem.question.subject.name}</span>
              </div>
              <button
                type="button"
                onClick={() => toggleFlag(currentItem)}
                aria-pressed={flagged}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[0.72rem] font-semibold transition",
                  flagged
                    ? "border-accent bg-clay-wash text-accent"
                    : "border-line text-muted hover:border-line-strong hover:text-ink",
                )}
              >
                <Flag className={cn("size-3.5", flagged && "fill-current")} aria-hidden="true" />
                {flagged ? "已标记待回看" : "标记待回看"}
              </button>
            </div>

            <div className="mt-5">
              <p className="whitespace-pre-wrap break-words text-[0.98rem] font-medium leading-8 text-ink sm:text-[1.03rem]">
                {currentItem.question.stem}
              </p>
            </div>

            <div className="mt-5">
              {isChoice ? (
                <fieldset>
                  <legend className="sr-only">
                    第 {currentIndex + 1} 题作答{isMultiple ? "（可多选）" : "（单选）"}
                  </legend>
                  <div className="flex flex-col gap-2.5">
                    {optionList.map((option) => {
                      const checked = selectedKeys.includes(option.key);
                      return (
                        <label
                          key={option.key}
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-[14px] border px-4 py-3.5 transition",
                            checked
                              ? "border-accent bg-clay-wash/70"
                              : "border-line bg-surface-raised hover:border-line-strong",
                          )}
                        >
                          <input
                            type={isMultiple ? "checkbox" : "radio"}
                            name={`exam-question-${currentItem.itemId}`}
                            value={option.key}
                            checked={checked}
                            onChange={(event) => {
                              if (!isMultiple) {
                                chooseSingleOption(currentItem, option.key);
                                return;
                              }
                              const optionKeys = optionList.map((entry) => entry.key);
                              const checkedNow = event.target.checked;
                              updateAnswer(currentItem, (state) => {
                                const nextKeys = new Set(answerKeys(state.selectedAnswer));
                                if (checkedNow) nextKeys.add(option.key);
                                else nextKeys.delete(option.key);
                                const ordered = optionKeys.filter((key) => nextKeys.has(key));
                                return { ...state, selectedAnswer: ordered.length > 0 ? ordered : null };
                              });
                            }}
                            className="mt-0.5 size-4 shrink-0 cursor-pointer accent-[var(--accent)]"
                          />
                          <span
                            className={cn(
                              "mt-0.5 grid size-6 shrink-0 place-items-center rounded-[7px] border font-mono text-[0.7rem] font-semibold leading-none transition-colors",
                              checked
                                ? "border-accent bg-accent text-on-accent"
                                : "border-line bg-paper text-ink-soft",
                            )}
                            aria-hidden="true"
                          >
                            {option.key}
                          </span>
                          <span className="min-w-0 whitespace-pre-wrap break-words text-[0.88rem] leading-7 text-ink">
                            {option.content}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="mt-2.5 text-[0.7rem] leading-5 text-muted">
                    {isMultiple ? "多选题：选出所有正确选项，少选、多选均不得分。" : "单选题：只能选择一个选项。"}
                  </p>
                </fieldset>
              ) : currentItem.question.type === "fill_blank" ? (
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor={`exam-answer-${currentItem.itemId}`}
                    className="text-[0.76rem] font-semibold tracking-[0.01em] text-ink-soft"
                  >
                    你的答案
                  </label>
                  <Input
                    id={`exam-answer-${currentItem.itemId}`}
                    value={textValue}
                    onChange={(event) =>
                      updateAnswer(currentItem, (state) => ({ ...state, selectedAnswer: event.target.value }))
                    }
                    placeholder="请输入填空答案"
                    autoComplete="off"
                    maxLength={2000}
                    className="text-[0.95rem]"
                  />
                  <p className="text-[0.7rem] leading-5 text-muted">输入后会稍等片刻自动保存，不需要手动提交。</p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor={`exam-answer-${currentItem.itemId}`}
                      className="text-[0.76rem] font-semibold tracking-[0.01em] text-ink-soft"
                    >
                      你的作答
                    </label>
                    <span className="font-mono text-[0.6rem] text-muted">{textValue.length} / 2000</span>
                  </div>
                  <TextArea
                    id={`exam-answer-${currentItem.itemId}`}
                    rows={7}
                    value={textValue}
                    onChange={(event) =>
                      updateAnswer(currentItem, (state) => ({ ...state, selectedAnswer: event.target.value }))
                    }
                    placeholder="请写下你的作答…"
                    autoComplete="off"
                    maxLength={2000}
                    className="min-h-[11rem] text-[0.9rem]"
                  />
                  <p className="text-[0.7rem] leading-5 text-muted">简答题交卷后由人工评分，作答会自动保存。</p>
                </div>
              )}
            </div>

            <div className="mt-7 flex items-center justify-between gap-3 border-t border-line pt-5">
              <Button
                variant="secondary"
                size="md"
                onClick={() => goToQuestion(currentIndex - 1)}
                disabled={currentIndex === 0}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
                上一题
              </Button>
              <span className="hidden font-mono text-[0.58rem] uppercase tracking-[0.14em] text-muted sm:block">
                AUTO SAVED
              </span>
              <Button
                variant="primary"
                size="md"
                onClick={() => goToQuestion(currentIndex + 1)}
                disabled={currentIndex >= totalCount - 1}
              >
                下一题
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </article>
        </div>

        <aside className="min-w-0 xl:sticky xl:top-[calc(var(--header-height)+1.25rem)]">
          <div className="flex flex-col gap-4">
            <section className="paper-panel rounded-[24px] p-5" aria-labelledby="exam-answer-card-heading">
              <div className="flex items-center justify-between gap-3">
                <h2 id="exam-answer-card-heading" className="font-serif text-[1.25rem] font-semibold tracking-[-0.02em] text-ink">
                  答题卡
                </h2>
                <span className="font-mono text-[0.62rem] text-muted">
                  {answeredCount} / {totalCount}
                </span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line/70" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <p className="mt-2 text-[0.7rem] leading-5 text-muted">
                已答 {answeredCount} 题{flaggedCount > 0 ? `，标记 ${flaggedCount} 题待回看` : ""}
              </p>

              <div
                className="mt-4 grid max-h-[min(46vh,25rem)] grid-cols-5 gap-2 overflow-y-auto pr-1 sm:grid-cols-6 xl:grid-cols-5"
                aria-label="题目导航"
              >
                {session.questions.map((item, index) => {
                  const itemState = answers[item.itemId];
                  const answered = answerIsAnswered(itemState?.selectedAnswer);
                  const itemFlagged = Boolean(itemState?.markedForReview);
                  const current = index === currentIndex;
                  return (
                    <button
                      key={item.itemId}
                      type="button"
                      onClick={() => goToQuestion(index)}
                      aria-current={current ? "step" : undefined}
                      aria-label={`第 ${index + 1} 题，${answered ? "已作答" : "未作答"}${itemFlagged ? "，已标记待回看" : ""}${current ? "，当前题目" : ""}`}
                      title={`第 ${index + 1} 题${itemFlagged ? "（已标记）" : ""}`}
                      className={cn(
                        "relative grid h-10 w-full place-items-center rounded-[10px] border font-mono text-[0.76rem] font-semibold transition",
                        answered
                          ? "border-primary bg-primary text-on-primary hover:bg-primary-hover"
                          : "border-line bg-surface-raised text-ink-soft hover:border-line-strong",
                        current && "ring-2 ring-accent ring-offset-2 ring-offset-surface",
                      )}
                    >
                      {index + 1}
                      {itemFlagged ? (
                        <span
                          className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-accent text-on-accent"
                          aria-hidden="true"
                        >
                          <Flag className="size-2.5 fill-current" />
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.66rem] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-3 rounded-[4px] border border-primary bg-primary" aria-hidden="true" />
                  已作答
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-3 rounded-[4px] border border-line bg-surface-raised" aria-hidden="true" />
                  未作答
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Flag className="size-3 fill-current text-accent" aria-hidden="true" />
                  已标记
                </span>
              </div>

              <Button
                variant="accent"
                size="lg"
                full
                className="mt-5"
                onClick={() => {
                  setSubmitError("");
                  setConfirmOpen(true);
                }}
                disabled={submitting}
              >
                <Send className="size-4" aria-hidden="true" />
                交卷
              </Button>
              <p className="mt-2 text-center text-[0.68rem] leading-5 text-muted">
                {unansweredCount > 0
                  ? `还有 ${unansweredCount} 题未作答，交卷后不能修改。`
                  : "所有题目均已作答，交卷后不能修改。"}
              </p>
            </section>

            <div className="rounded-[16px] border border-line bg-paper px-4 py-3.5 text-[0.7rem] leading-6 text-muted">
              <p className="font-semibold text-ink-soft">考试中</p>
              <p className="mt-1">不显示答案与解析。遇到不确定的题，可以先标记，稍后从答题卡回到这里。</p>
            </div>
          </div>
        </aside>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => {
          if (submitting) return;
          setConfirmOpen(false);
          setSubmitError("");
        }}
        title="确认交卷？"
        description="交卷后不能再修改答案。"
        footer={
          <>
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                if (submitting) return;
                setConfirmOpen(false);
                setSubmitError("");
              }}
              disabled={submitting}
            >
              继续作答
            </Button>
            <Button variant="accent" size="md" onClick={() => void handleConfirmSubmit()} disabled={submitting}>
              {submitting ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              {submitting ? "正在交卷…" : "确认交卷"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 px-5 py-5 sm:px-6">
          <div className="grid grid-cols-3 divide-x divide-line rounded-[14px] border border-line bg-paper py-3 text-center">
            <div>
              <p className="font-serif text-[1.45rem] font-semibold leading-none text-ink">{answeredCount}</p>
              <p className="mt-1.5 text-[0.68rem] text-muted">已作答</p>
            </div>
            <div>
              <p className="font-serif text-[1.45rem] font-semibold leading-none text-ink">{unansweredCount}</p>
              <p className="mt-1.5 text-[0.68rem] text-muted">未作答</p>
            </div>
            <div>
              <p className="font-serif text-[1.45rem] font-semibold leading-none text-ink">{flaggedCount}</p>
              <p className="mt-1.5 text-[0.68rem] text-muted">已标记</p>
            </div>
          </div>
          <p className="text-[0.78rem] leading-7 text-ink-soft">
            交卷后客观题会立即判分，简答题由你稍后在成绩报告里逐题评分。
            {unansweredCount > 0 ? `当前还有 ${unansweredCount} 道题未作答。` : ""}
          </p>
          {flaggedCount > 0 ? (
            <p className="text-[0.74rem] leading-6 text-muted">还有 {flaggedCount} 道题被标记为待回看，确定现在交卷吗？</p>
          ) : null}
          {submitError ? <ExamAlert tone="error">{submitError}</ExamAlert> : null}
        </div>
      </Modal>
    </div>
  );
}
