import {
  CheckCheck,
  CircleAlert,
  Clock3,
  History,
  Lightbulb,
  ListChecks,
  LoaderCircle,
  NotebookPen,
  Pencil,
  PencilLine,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDocumentTitle } from "../../../app/useDocumentTitle";
import { useToast } from "../../../app/ToastProvider";
import { Button, buttonStyles } from "../../../components/ui/Button";
import { Field, Select, TextArea } from "../../../components/ui/Form";
import { Modal } from "../../../components/ui/Modal";
import { cn } from "../../../lib/cn";
import {
  createPracticeSession,
  flattenChapterTree,
  getPracticeSubjectDetail,
  getWrongBookHistory,
  listPracticeSubjects,
  listWrongBook,
  updateWrongBookEntry,
  type PracticeMasteryFilter,
  type PracticeSort,
  type PracticeSubjectDetail,
  type PracticeSubjectSummary,
  type WrongBookEntry,
  type WrongBookHistoryItem,
} from "../../../lib/practice-api";
import {
  correctAnswerLabel,
  correctAnswerText,
  describeAnswer,
  errorMessage,
  formatDateTime,
  LoadingBlock,
  MASTERY_FILTER_LABELS,
  MASTERY_FILTER_OPTIONS,
  MASTERY_LABELS,
  ReviewOptions,
  SORT_LABELS,
  SORT_OPTIONS,
  TypeBadge,
} from "./practice-shared";

function truncateStem(stem: string, max = 64): string {
  const compact = stem.replace(/\s+/g, " ").trim();
  return compact.length > max ? `${compact.slice(0, max)}…` : compact;
}

export function WrongBookPage() {
  useDocumentTitle("错题本");
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [subjects, setSubjects] = useState<PracticeSubjectSummary[]>([]);
  const [subjectsError, setSubjectsError] = useState("");
  const [subjectsReloadKey, setSubjectsReloadKey] = useState(0);

  const [subjectId, setSubjectId] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [mastery, setMastery] = useState<PracticeMasteryFilter>("all");
  const [sort, setSort] = useState<PracticeSort>("wrongCount");

  const [detail, setDetail] = useState<PracticeSubjectDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  const [entries, setEntries] = useState<WrongBookEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyEntry, setHistoryEntry] = useState<WrongBookEntry | null>(null);
  const [history, setHistory] = useState<WrongBookHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historyReloadKey, setHistoryReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setSubjectsError("");
    listPracticeSubjects()
      .then((list) => {
        if (!cancelled) setSubjects(list);
      })
      .catch((error: unknown) => {
        if (!cancelled) setSubjectsError(errorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [subjectsReloadKey]);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setDetailError("");
    if (!subjectId) {
      setDetailLoading(false);
      return;
    }
    setDetailLoading(true);
    getPracticeSubjectDetail(subjectId)
      .then((value) => {
        if (!cancelled) setDetail(value);
      })
      .catch((error: unknown) => {
        if (!cancelled) setDetailError(errorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subjectId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    listWrongBook({
      subjectId: subjectId || undefined,
      chapterId: chapterId || undefined,
      mastery,
      sort,
    })
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setEntries([]);
          setLoadError(errorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subjectId, chapterId, mastery, sort, reloadKey]);

  useEffect(() => {
    const currentEntry = historyEntry;
    if (!historyOpen || !currentEntry) return;
    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError("");
    getWrongBookHistory(currentEntry.questionId)
      .then((list) => {
        if (!cancelled) setHistory(list);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setHistory([]);
          setHistoryError(errorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [historyOpen, historyEntry, historyReloadKey]);

  const chapters = useMemo(() => (detail ? flattenChapterTree(detail.chapters) : []), [detail]);
  const hasAnyFilter = Boolean(subjectId || chapterId || mastery !== "all");
  const hasActiveFilters = hasAnyFilter || sort !== "wrongCount";

  const chapterPlaceholder = !subjectId
    ? "先选择科目"
    : detailLoading
      ? "正在加载章节…"
      : detailError
        ? "章节加载失败"
        : chapters.length === 0
          ? "这个科目还没有章节"
          : "全部章节";

  function resetFilters() {
    setSubjectId("");
    setChapterId("");
    setMastery("all");
    setSort("wrongCount");
    setStartError("");
    setEditingId(null);
    setNoteDraft("");
  }

  function applyEntryUpdate(updated: WrongBookEntry) {
    const matches = (entry: WrongBookEntry) => {
      if (mastery !== "all" && entry.masteryStatus !== mastery) return false;
      if (subjectId && entry.question.subject.id !== subjectId) return false;
      if (chapterId && entry.question.chapter?.id !== chapterId) return false;
      return true;
    };
    setEntries((previous) => {
      const exists = previous.some((entry) => entry.questionId === updated.questionId);
      if (!matches(updated)) return previous.filter((entry) => entry.questionId !== updated.questionId);
      return exists
        ? previous.map((entry) => (entry.questionId === updated.questionId ? updated : entry))
        : [updated, ...previous];
    });
    setHistoryEntry((previous) =>
      previous && previous.questionId === updated.questionId ? updated : previous,
    );
  }

  async function handleStartWrongPractice() {
    if (starting) return;
    setStarting(true);
    setStartError("");
    try {
      const session = await createPracticeSession({ mode: "wrong" });
      navigate(`/app/practice/session/${session.id}`);
    } catch (error: unknown) {
      setStartError(errorMessage(error));
    } finally {
      setStarting(false);
    }
  }

  function beginEdit(entry: WrongBookEntry) {
    setEditingId(entry.questionId);
    setNoteDraft(entry.note);
  }

  function cancelEdit() {
    setEditingId(null);
    setNoteDraft("");
  }

  async function handleSaveNote(entry: WrongBookEntry) {
    if (savingNoteId) return;
    if (noteDraft.length > 3000) {
      showToast("笔记最多 3000 个字符。", "warning");
      return;
    }
    setSavingNoteId(entry.questionId);
    try {
      const updated = await updateWrongBookEntry(entry.questionId, { note: noteDraft.trim() });
      applyEntryUpdate(updated);
      setEditingId(null);
      setNoteDraft("");
      showToast("笔记已保存。", "success");
    } catch (error: unknown) {
      showToast(errorMessage(error), "warning");
    } finally {
      setSavingNoteId(null);
    }
  }

  async function handleToggleMastered(entry: WrongBookEntry) {
    if (togglingId) return;
    const next = entry.masteryStatus !== "mastered";
    setTogglingId(entry.questionId);
    try {
      const updated = await updateWrongBookEntry(entry.questionId, { mastered: next });
      applyEntryUpdate(updated);
      showToast(next ? "已标记为掌握。" : "已恢复为学习中。", "success");
    } catch (error: unknown) {
      showToast(errorMessage(error), "warning");
    } finally {
      setTogglingId(null);
    }
  }

  function openHistory(entry: WrongBookEntry) {
    setHistoryEntry(entry);
    setHistory([]);
    setHistoryError("");
    setHistoryLoading(true);
    setHistoryOpen(true);
  }

  function closeHistory() {
    setHistoryOpen(false);
  }

  return (
    <>
      <div className="page-stack page-enter" data-testid="wrong-book-page">
        <header className="flex flex-col gap-6 border-b border-line pb-7 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
          <div className="min-w-0">
            <p className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">WRONG BOOK / 错题本</p>
            <h1 className="mt-3 max-w-3xl text-balance font-serif text-[clamp(2.05rem,3.8vw,3.6rem)] font-semibold leading-[1.15] tracking-[-0.04em] text-ink">
              把错题，变成会做的题<span className="text-accent">。</span>
            </h1>
            <p className="mt-3 max-w-2xl text-[0.82rem] leading-7 text-muted">
              错误不是被惩罚的痕迹，而是一条复习线索。这里记下每道错题的作答历史、间隔安排与你的笔记。
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-2.5 lg:items-end">
            <Button
              size="lg"
              onClick={() => void handleStartWrongPractice()}
              disabled={starting}
              className="w-full sm:w-auto"
              data-testid="wrongbook-start-practice"
            >
              {starting ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="size-4" aria-hidden="true" />
              )}
              {starting ? "正在组题…" : "开始错题练习"}
            </Button>
            <p className="text-[0.68rem] leading-5 text-muted">优先抽取到期错题，默认最多 20 题。</p>
          </div>
        </header>

        {startError ? (
          <div
            role="alert"
            className="flex flex-wrap items-start gap-3 rounded-[16px] border border-clay/25 bg-clay-wash px-4 py-3.5 text-[0.78rem] leading-6 text-clay"
          >
            <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{startError}</span>
            <button
              type="button"
              onClick={() => setStartError("")}
              className="font-semibold underline underline-offset-4"
            >
              知道了
            </button>
          </div>
        ) : null}

        <section className="paper-panel rounded-[22px] p-4 sm:p-5" aria-labelledby="wrongbook-filter-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="wrongbook-filter-heading"
              className="inline-flex items-center gap-2 text-[0.78rem] font-semibold text-ink"
            >
              <SlidersHorizontal className="size-4 text-accent" aria-hidden="true" />
              筛选与排序
            </h2>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[0.69rem] font-semibold text-ink-soft underline decoration-line-strong underline-offset-4 transition hover:text-accent"
              >
                <X className="size-3.5" aria-hidden="true" />
                清除筛选
              </button>
            ) : null}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="科目" htmlFor="wrongbook-subject">
              <Select
                id="wrongbook-subject"
                value={subjectId}
                onChange={(event) => {
                  setSubjectId(event.target.value);
                  setChapterId("");
                  setEditingId(null);
                  setNoteDraft("");
                  setStartError("");
                }}
              >
                <option value="">全部科目</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="章节" htmlFor="wrongbook-chapter">
              <Select
                id="wrongbook-chapter"
                value={chapterId}
                onChange={(event) => {
                  setChapterId(event.target.value);
                  setEditingId(null);
                  setNoteDraft("");
                }}
                disabled={!subjectId || detailLoading || detailError !== "" || chapters.length === 0}
              >
                <option value="">{chapterPlaceholder}</option>
                {chapters.map((chapter) => (
                  <option key={chapter.id} value={chapter.id}>
                    {`${"　".repeat(chapter.depth)}${chapter.depth > 0 ? "↳ " : ""}${chapter.name}`}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="掌握状态" htmlFor="wrongbook-mastery">
              <Select
                id="wrongbook-mastery"
                value={mastery}
                onChange={(event) => {
                  setMastery(event.target.value as PracticeMasteryFilter);
                  setEditingId(null);
                  setNoteDraft("");
                }}
              >
                {MASTERY_FILTER_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {MASTERY_FILTER_LABELS[value]}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="排序" htmlFor="wrongbook-sort">
              <Select
                id="wrongbook-sort"
                value={sort}
                onChange={(event) => setSort(event.target.value as PracticeSort)}
              >
                {SORT_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {SORT_LABELS[value]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {subjectsError ? (
            <p
              role="alert"
              className="mt-3 flex flex-wrap items-center gap-x-2 text-[0.72rem] leading-6 text-clay"
            >
              科目列表没有加载成功：{subjectsError}
              <button
                type="button"
                onClick={() => setSubjectsReloadKey((key) => key + 1)}
                className="font-semibold underline underline-offset-4"
              >
                重试
              </button>
            </p>
          ) : null}
        </section>

        <section aria-labelledby="wrongbook-list-heading" className="min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
            <div>
              <p className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-accent">
                REVIEW QUEUE / 复习清单
              </p>
              <h2
                id="wrongbook-list-heading"
                className="mt-1.5 font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink"
              >
                错题清单
              </h2>
            </div>
            <p className="text-[0.7rem] text-muted">
              {loading ? "正在读取…" : loadError ? "读取失败" : `当前筛选下 ${entries.length} 道错题`}
            </p>
          </div>

          <div className="mt-4">
            {loading ? (
              <div className="paper-panel rounded-[24px]">
                <LoadingBlock label="正在整理错题本…" />
              </div>
            ) : loadError ? (
              <div className="paper-panel rounded-[24px] px-5 py-10 text-center">
                <span className="mx-auto grid size-11 place-items-center rounded-full border border-clay/30 bg-clay-wash text-clay">
                  <CircleAlert className="size-5" aria-hidden="true" />
                </span>
                <h3 className="mt-3 font-serif text-[1.25rem] font-semibold tracking-[-0.02em] text-ink">
                  错题本没有加载成功
                </h3>
                <p role="alert" className="mx-auto mt-1.5 max-w-sm text-[0.76rem] leading-6 text-muted">
                  {loadError}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  onClick={() => setReloadKey((key) => key + 1)}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  重新加载
                </Button>
              </div>
            ) : entries.length === 0 ? (
              <div className="paper-panel rounded-[26px] px-5 py-12 text-center sm:px-8">
                <span className="mx-auto grid size-14 place-items-center rounded-full border border-line bg-paper text-ink-soft">
                  <NotebookPen className="size-6" strokeWidth={1.6} aria-hidden="true" />
                </span>
                <h3 className="mt-4 font-serif text-[1.5rem] font-semibold tracking-[-0.03em] text-ink">
                  {hasAnyFilter ? "没有符合筛选条件的错题" : "错题本还是空的"}
                </h3>
                <p className="mx-auto mt-2 max-w-md text-[0.8rem] leading-7 text-muted">
                  {hasAnyFilter
                    ? "换一个科目、章节或掌握状态看看，或者清除筛选查看全部错题。"
                    : "做错的题会自动收进这里，按间隔安排复习。先去做一组练习吧。"}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  {hasActiveFilters ? (
                    <Button variant="secondary" onClick={resetFilters}>
                      <X className="size-4" aria-hidden="true" />
                      清除筛选
                    </Button>
                  ) : null}
                  <Link
                    to="/app/practice"
                    className={buttonStyles({ variant: "primary", size: "md" })}
                  >
                    <ListChecks className="size-4" aria-hidden="true" />
                    去练习
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4 sm:gap-5">
                {entries.map((entry) => (
                  <WrongBookCard
                    key={entry.questionId}
                    entry={entry}
                    editing={editingId === entry.questionId}
                    noteDraft={noteDraft}
                    savingNote={savingNoteId === entry.questionId}
                    toggling={togglingId === entry.questionId}
                    onNoteDraftChange={setNoteDraft}
                    onStartEdit={() => beginEdit(entry)}
                    onCancelEdit={cancelEdit}
                    onSaveNote={() => void handleSaveNote(entry)}
                    onToggleMastered={() => void handleToggleMastered(entry)}
                    onOpenHistory={() => openHistory(entry)}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <Modal
        open={historyOpen}
        onClose={closeHistory}
        title="答题历史"
        description={
          historyEntry ? `「${truncateStem(historyEntry.question.stem)}」的每次作答记录。` : undefined
        }
        size="lg"
        footer={
          <Button variant="secondary" onClick={closeHistory}>
            关闭
          </Button>
        }
      >
        <div className="px-5 py-5 sm:px-6">
          {historyLoading ? (
            <LoadingBlock label="正在读取作答历史…" />
          ) : historyError ? (
            <div
              role="alert"
              className="rounded-[14px] border border-clay/25 bg-clay-wash px-4 py-4 text-[0.76rem] leading-6 text-clay"
            >
              <p>作答历史没有加载成功：{historyError}</p>
              <button
                type="button"
                onClick={() => setHistoryReloadKey((key) => key + 1)}
                className="mt-2 font-semibold underline underline-offset-4"
              >
                重新加载
              </button>
            </div>
          ) : history.length === 0 ? (
            <div className="py-8 text-center">
              <p className="font-serif text-[1.1rem] font-semibold text-ink">还没有作答记录</p>
              <p className="mt-1.5 text-[0.74rem] leading-6 text-muted">
                完成一次包含这道题的练习或考试后，记录会出现在这里。
              </p>
            </div>
          ) : (
            <ol className="flex flex-col" aria-label="作答时间线">
              {history.map((item, index) => (
                <li key={`${item.kind}-${item.at}-${index}`} className="flex gap-3">
                  <span className="flex w-4 shrink-0 flex-col items-center" aria-hidden="true">
                    <span
                      className={cn(
                        "mt-1 size-2.5 shrink-0 rounded-full ring-4 ring-surface",
                        item.isCorrect ? "bg-success" : "bg-clay",
                      )}
                    />
                    {index < history.length - 1 ? <span className="mt-1 w-px flex-1 bg-line" /> : null}
                  </span>
                  <div className={cn("min-w-0 flex-1", index < history.length - 1 && "pb-5")}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.64rem] font-semibold",
                          item.isCorrect ? "bg-success-wash text-success" : "bg-clay-wash text-clay",
                        )}
                      >
                        {item.isCorrect ? "答对" : "答错"}
                      </span>
                      <span className="text-[0.67rem] text-muted">{formatDateTime(item.at)}</span>
                    </div>
                    <p className="mt-1.5 text-[0.78rem] font-semibold text-ink">{item.label}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[0.72rem] leading-6 text-muted">
                      你的答案：
                      <span className="text-ink-soft">
                        {historyEntry
                          ? describeAnswer(historyEntry.question, item.selectedAnswer)
                          : "未作答"}
                      </span>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </Modal>
    </>
  );
}

type WrongBookCardProps = {
  entry: WrongBookEntry;
  editing: boolean;
  noteDraft: string;
  savingNote: boolean;
  toggling: boolean;
  onNoteDraftChange: (value: string) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveNote: () => void;
  onToggleMastered: () => void;
  onOpenHistory: () => void;
};

function WrongBookCard({
  entry,
  editing,
  noteDraft,
  savingNote,
  toggling,
  onNoteDraftChange,
  onStartEdit,
  onCancelEdit,
  onSaveNote,
  onToggleMastered,
  onOpenHistory,
}: WrongBookCardProps) {
  const question = entry.question;
  const mastered = entry.masteryStatus === "mastered";
  const hasNote = entry.note.trim().length > 0;
  return (
    <article
      className="paper-panel relative overflow-hidden rounded-[24px] p-5 sm:p-6"
      data-testid="wrongbook-entry"
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-0 top-6 h-12 w-[3px] rounded-r-full",
          entry.due ? "bg-highlight" : mastered ? "bg-success" : "bg-line-strong",
        )}
      />
      <header className="flex flex-wrap items-center gap-2">
        <TypeBadge type={question.type} />
        <span className="inline-flex items-center rounded-full border border-line px-2.5 py-1 text-[0.65rem] text-muted">
          {question.subject.name}
        </span>
        {question.chapter ? (
          <span className="inline-flex items-center rounded-full border border-line px-2.5 py-1 text-[0.65rem] text-muted">
            {question.chapter.name}
          </span>
        ) : null}
        <span className="ml-auto inline-flex flex-wrap items-center gap-1.5">
          {entry.due ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[0.62rem] font-semibold text-on-accent">
              <Clock3 className="size-3" aria-hidden="true" />
              待复习
            </span>
          ) : null}
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.64rem] font-semibold",
              mastered
                ? "border-success/30 bg-success-wash text-success"
                : "border-clay/25 bg-clay-wash text-clay",
            )}
          >
            <span
              className={cn("size-1.5 rounded-full", mastered ? "bg-success" : "bg-clay")}
              aria-hidden="true"
            />
            {MASTERY_LABELS[entry.masteryStatus]}
          </span>
        </span>
      </header>

      {question.knowledgePoints.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {question.knowledgePoints.map((point) => (
            <span key={point.id} className="rounded-full bg-paper px-2 py-0.5 text-[0.63rem] text-muted">
              #{point.name}
            </span>
          ))}
        </div>
      ) : null}

      <h3 className="mt-3.5 whitespace-pre-wrap break-words text-[0.98rem] font-semibold leading-7 tracking-[-0.005em] text-ink">
        {question.stem}
      </h3>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.69rem] text-muted">
        <span className="rounded-full bg-clay-wash px-2.5 py-1 font-semibold text-clay">
          答错 {entry.wrongCount} 次
        </span>
        <span>连续答对 {entry.consecutiveCorrect} 次</span>
        <span aria-hidden="true" className="size-1 rounded-full bg-line-strong" />
        <span>下次复习 {formatDateTime(entry.nextReviewAt)}</span>
        <span aria-hidden="true" className="size-1 rounded-full bg-line-strong" />
        <span>最近答错 {formatDateTime(entry.lastWrongAt)}</span>
      </div>

      <ReviewOptions question={question} />

      <div className="mt-4 rounded-[14px] border border-success/25 bg-success-wash/45 px-4 py-3">
        <p className="text-[0.64rem] font-semibold tracking-[0.08em] text-success">
          {correctAnswerLabel(question)}
        </p>
        <p className="mt-1.5 whitespace-pre-wrap break-words text-[0.82rem] leading-6 text-ink">
          {correctAnswerText(question)}
        </p>
        {question.type === "short_answer" && question.rubric?.trim() ? (
          <p className="mt-2 border-t border-success/15 pt-2 text-[0.72rem] leading-6 text-ink-soft">
            评分要点：{question.rubric}
          </p>
        ) : null}
      </div>

      <div className="mt-3 rounded-[14px] border border-line bg-paper px-4 py-3">
        <p className="flex items-center gap-1.5 text-[0.64rem] font-semibold tracking-[0.08em] text-ink-soft">
          <Lightbulb className="size-3.5 text-accent" aria-hidden="true" />
          答案解析
        </p>
        {question.explanation?.trim() ? (
          <p className="mt-1.5 whitespace-pre-wrap break-words text-[0.79rem] leading-7 text-ink-soft">
            {question.explanation}
          </p>
        ) : (
          <p className="mt-1.5 text-[0.73rem] leading-6 text-muted">这道题没有提供文字解析。</p>
        )}
      </div>

      <div className="mt-3 rounded-[16px] border border-line bg-surface-raised px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <p className="inline-flex items-center gap-1.5 text-[0.68rem] font-semibold text-ink-soft">
            <PencilLine className="size-3.5 text-accent" aria-hidden="true" />
            我的笔记
          </p>
          {!editing ? (
            <button
              type="button"
              onClick={onStartEdit}
              disabled={savingNote || toggling}
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[0.69rem] font-semibold text-ink-soft transition hover:bg-ink/[0.06] hover:text-accent disabled:opacity-50"
            >
              <Pencil className="size-3.5" aria-hidden="true" />
              {hasNote ? "编辑笔记" : "添加笔记"}
            </button>
          ) : null}
        </div>
        {editing ? (
          <div className="mt-2.5">
            <label htmlFor={`wrongbook-note-${entry.questionId}`} className="sr-only">
              错题笔记
            </label>
            <TextArea
              id={`wrongbook-note-${entry.questionId}`}
              value={noteDraft}
              onChange={(event) => onNoteDraftChange(event.target.value)}
              rows={3}
              maxLength={3000}
              placeholder="记下易错点、思路或下次要注意的地方。"
              disabled={savingNote}
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[0.64rem] text-muted">{noteDraft.length} / 3000</span>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" onClick={onCancelEdit} disabled={savingNote}>
                  取消
                </Button>
                <Button size="sm" onClick={onSaveNote} disabled={savingNote}>
                  {savingNote ? "正在保存…" : "保存笔记"}
                </Button>
              </div>
            </div>
          </div>
        ) : hasNote ? (
          <p className="mt-2 whitespace-pre-wrap break-words text-[0.78rem] leading-7 text-ink-soft">
            {entry.note}
          </p>
        ) : (
          <p className="mt-2 text-[0.71rem] leading-6 text-muted">还没有笔记，记录一下这道题为什么错。</p>
        )}
      </div>

      <footer className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <Button variant="secondary" size="sm" onClick={onOpenHistory}>
          <History className="size-3.5" aria-hidden="true" />
          答题历史
        </Button>
        <Button
          variant={mastered ? "secondary" : "primary"}
          size="sm"
          onClick={onToggleMastered}
          disabled={toggling}
          aria-pressed={mastered}
        >
          {mastered ? (
            <RotateCcw className="size-3.5" aria-hidden="true" />
          ) : (
            <CheckCheck className="size-3.5" aria-hidden="true" />
          )}
          {toggling ? "正在更新…" : mastered ? "取消已掌握" : "标记已掌握"}
        </Button>
      </footer>
    </article>
  );
}
