import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Inbox,
  Lightbulb,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useToast } from "../../../app/ToastProvider";
import { Button, buttonStyles } from "../../../components/ui/Button";
import { Field, Input, Select } from "../../../components/ui/Form";
import { Modal } from "../../../components/ui/Modal";
import { cn } from "../../../lib/cn";
import {
  bulkDeleteQuestions,
  bulkMoveQuestions,
  deleteQuestion,
  EXPORT_FORMATS,
  exportQuestions,
  flattenChapters,
  getErrorMessage,
  getSubjectDetail,
  isQuestionType,
  listQuestions,
  listSubjects,
  type ExportFormat,
  type FlatChapter,
  type Question,
  type QuestionListResponse,
  type QuestionQuery,
  type QuestionType,
  type SubjectListItem,
} from "../../../lib/content-api";
import {
  ConfirmDialog,
  ContentHeader,
  DIFFICULTY_OPTIONS,
  DifficultyMeter,
  EmptyBlock,
  ErrorBlock,
  formatAnswerText,
  formatDate,
  InlineAlert,
  LoadingBlock,
  subjectBarClass,
  TYPE_OPTIONS,
  TypeBadge,
} from "./shared";

const PAGE_SIZES = [10, 20, 50, 100] as const;
const DEFAULT_PAGE_SIZE = 20;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Filters = {
  search: string;
  subjectId: string;
  chapterId: string;
  type: QuestionType | "";
  difficulty: number | null;
  page: number;
  pageSize: number;
};

function readFilters(params: URLSearchParams): Filters {
  const search = (params.get("search") ?? "").trim().slice(0, 120);
  const rawSubjectId = params.get("subjectId") ?? "";
  const rawChapterId = params.get("chapterId") ?? "";
  const subjectId = UUID_PATTERN.test(rawSubjectId) ? rawSubjectId : "";
  const chapterId = UUID_PATTERN.test(rawChapterId) ? rawChapterId : "";
  const rawType = params.get("type") ?? "";
  const type: QuestionType | "" = isQuestionType(rawType) ? rawType : "";
  const rawDifficulty = Number(params.get("difficulty"));
  const difficulty = Number.isInteger(rawDifficulty) && rawDifficulty >= 1 && rawDifficulty <= 5 ? rawDifficulty : null;
  const rawPage = Number(params.get("page"));
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? Math.min(rawPage, 10000) : 1;
  const rawPageSize = Number(params.get("pageSize"));
  const pageSize = PAGE_SIZES.find((size) => size === rawPageSize) ?? DEFAULT_PAGE_SIZE;
  return { search, subjectId, chapterId, type, difficulty, page, pageSize };
}

function pageItems(current: number, totalPages: number): (number | "gap")[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1);
  const wanted = new Set<number>([1, totalPages, current - 1, current, current + 1]);
  if (current <= 3) {
    wanted.add(4);
    wanted.add(5);
  }
  if (current >= totalPages - 2) {
    wanted.add(totalPages - 3);
    wanted.add(totalPages - 4);
  }
  const sorted = [...wanted].filter((value) => value >= 1 && value <= totalPages).sort((a, b) => a - b);
  const items: (number | "gap")[] = [];
  let previous = 0;
  for (const value of sorted) {
    if (previous > 0 && value - previous > 1) items.push("gap");
    items.push(value);
    previous = value;
  }
  return items;
}

export function QuestionsPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const queryKey = useMemo(() => JSON.stringify(filters), [filters]);
  const query = useMemo<QuestionQuery>(
    () => ({
      search: filters.search || undefined,
      subjectId: filters.subjectId || undefined,
      chapterId: filters.chapterId || undefined,
      type: filters.type || undefined,
      difficulty: filters.difficulty ?? undefined,
      page: filters.page,
      pageSize: filters.pageSize,
    }),
    [filters],
  );

  const [searchInput, setSearchInput] = useState(filters.search);
  const [subjects, setSubjects] = useState<SubjectListItem[]>([]);
  const [subjectsError, setSubjectsError] = useState("");
  const [chapters, setChapters] = useState<FlatChapter[]>([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [chaptersError, setChaptersError] = useState("");

  const [result, setResult] = useState<{ key: string; data: QuestionListResponse } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState<ExportFormat | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Question | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState("");
  const [moveOpen, setMoveOpen] = useState(false);

  const data = result?.key === queryKey ? result.data : null;
  const pageIds = useMemo(() => data?.questions.map((question) => question.id) ?? [], [data]);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
  const selectAllRef = useRef<HTMLInputElement>(null);
  const hasActiveFilters = Boolean(
    filters.search || filters.subjectId || filters.chapterId || filters.type || filters.difficulty,
  );

  const selectedQuestions = useMemo(
    () => (data?.questions ?? []).filter((question) => selectedIds.has(question.id)),
    [data, selectedIds],
  );
  const firstSelected = selectedQuestions[0];
  const defaultMoveSubjectId =
    firstSelected && selectedQuestions.every((question) => question.subject.id === firstSelected.subject.id)
      ? firstSelected.subject.id
      : "";

  const updateFilters = useCallback(
    (patch: Partial<Record<keyof Filters, string | number | null>>, options?: { resetPage?: boolean }) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(patch)) {
            if (
              value === null ||
              value === undefined ||
              value === "" ||
              (key === "page" && value === 1) ||
              (key === "pageSize" && value === DEFAULT_PAGE_SIZE)
            ) {
              next.delete(key);
            } else {
              next.set(key, String(value));
            }
          }
          if (options?.resetPage) next.delete("page");
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  /* ---- Load the question list whenever the URL filters change ---- */
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    listQuestions(query)
      .then((response) => {
        if (!active) return;
        setResult({ key: queryKey, data: response });
      })
      .catch((cause) => {
        if (active) setError(getErrorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, queryKey, reloadToken]);

  /* ---- Keep the page within range after deletes or filter changes ---- */
  useEffect(() => {
    if (!data) return;
    const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
    if (filters.page > lastPage) updateFilters({ page: lastPage > 1 ? lastPage : null });
  }, [data, filters.page, updateFilters]);

  /* ---- Search input: sync from URL and auto-apply after a short pause ---- */
  useEffect(() => {
    setSearchInput(filters.search);
  }, [filters.search]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === filters.search) return;
    const handle = window.setTimeout(() => {
      updateFilters({ search: trimmed || null }, { resetPage: true });
    }, 350);
    return () => window.clearTimeout(handle);
  }, [searchInput, filters.search, updateFilters]);

  /* ---- Selection is scoped to the current query ---- */
  useEffect(() => {
    setSelectedIds(new Set());
  }, [queryKey]);

  useEffect(() => {
    const node = selectAllRef.current;
    if (node) node.indeterminate = selectedIds.size > 0 && !allPageSelected;
  }, [selectedIds, allPageSelected, data]);

  /* ---- Subject list for filters ---- */
  useEffect(() => {
    let active = true;
    listSubjects()
      .then((list) => {
        if (!active) return;
        setSubjects(list);
        setSubjectsError("");
      })
      .catch((cause) => {
        if (active) setSubjectsError(getErrorMessage(cause));
      });
    return () => {
      active = false;
    };
  }, []);

  /* ---- Chapter options depend on the selected subject ---- */
  useEffect(() => {
    if (!filters.subjectId) {
      setChapters([]);
      setChaptersError("");
      setChaptersLoading(false);
      return;
    }
    let active = true;
    setChaptersLoading(true);
    setChaptersError("");
    getSubjectDetail(filters.subjectId)
      .then((detail) => {
        if (active) setChapters(flattenChapters(detail.chapters));
      })
      .catch((cause) => {
        if (!active) return;
        setChapters([]);
        setChaptersError(getErrorMessage(cause));
      })
      .finally(() => {
        if (active) setChaptersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters.subjectId]);

  function toggleOne(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllCurrent() {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allPageSelected) {
        for (const id of pageIds) next.delete(id);
      } else {
        for (const id of pageIds) next.add(id);
      }
      return next;
    });
  }

  function applySearchNow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateFilters({ search: searchInput.trim() || null }, { resetPage: true });
  }

  function resetFilters() {
    setSearchInput("");
    setSearchParams(
      (current) => {
        const next = new URLSearchParams();
        const size = current.get("pageSize");
        if (size && size !== String(DEFAULT_PAGE_SIZE)) next.set("pageSize", size);
        return next;
      },
      { replace: true },
    );
  }

  function gotoPage(nextPage: number) {
    updateFilters({ page: nextPage > 1 ? nextPage : null });
  }

  async function handleExport(format: ExportFormat) {
    setExporting(format);
    try {
      await exportQuestions(format, {
        search: filters.search || undefined,
        subjectId: filters.subjectId || undefined,
        chapterId: filters.chapterId || undefined,
        type: filters.type || undefined,
        difficulty: filters.difficulty ?? undefined,
      });
      showToast(`${format.toUpperCase()} 文件已开始下载。`, "success");
    } catch (cause) {
      showToast(getErrorMessage(cause), "warning");
    } finally {
      setExporting(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const response = await deleteQuestion(deleteTarget.id);
      showToast(
        response.archived ? "这道题已有作答记录，已归档并从题库隐藏。" : "题目已删除。",
        "success",
      );
      setSelectedIds((current) => {
        if (!current.has(deleteTarget.id)) return current;
        const next = new Set(current);
        next.delete(deleteTarget.id);
        return next;
      });
      setDeleteTarget(null);
      setReloadToken((token) => token + 1);
    } catch (cause) {
      setDeleteError(getErrorMessage(cause));
    } finally {
      setDeleting(false);
    }
  }

  async function handleBulkDelete() {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBulkDeleting(true);
    setBulkDeleteError("");
    try {
      const response = await bulkDeleteQuestions(ids);
      const parts: string[] = [];
      if (response.deleted > 0) parts.push(`删除 ${response.deleted} 道`);
      if (response.archived > 0) parts.push(`归档 ${response.archived} 道`);
      showToast(parts.length > 0 ? `已${parts.join("，")}。` : "选中的题目已处理。", "success");
      setBulkDeleteOpen(false);
      setSelectedIds(new Set());
      setReloadToken((token) => token + 1);
    } catch (cause) {
      setBulkDeleteError(getErrorMessage(cause));
    } finally {
      setBulkDeleting(false);
    }
  }

  function handleMoved() {
    setMoveOpen(false);
    setSelectedIds(new Set());
    setReloadToken((token) => token + 1);
  }

  const header = (
    <ContentHeader
      kicker="QUESTION LIBRARY / 在线题库"
      title={
        <>
          在线题库<span className="text-accent">。</span>
        </>
      }
      description="你的题库由你定义。按科目、章节与知识点整理题目，支持筛选、批量管理，以及 XLSX、CSV、JSON 的导入与导出。"
      actions={
        <>
          <div
            className="flex items-center gap-0.5 rounded-full border border-line bg-surface px-1 py-1"
            role="group"
            aria-label="导出当前筛选的题目"
          >
            <span className="hidden pl-2 pr-1 text-[0.66rem] font-semibold text-muted sm:inline">导出</span>
            {EXPORT_FORMATS.map((format) => (
              <button
                key={format}
                type="button"
                onClick={() => void handleExport(format)}
                disabled={exporting !== null}
                aria-label={`导出 ${format.toUpperCase()}`}
                title={`导出当前筛选结果为 ${format.toUpperCase()}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[0.7rem] font-semibold text-ink-soft transition hover:bg-ink/[0.06] disabled:pointer-events-none disabled:opacity-45"
              >
                {exporting === format ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="size-3.5" aria-hidden="true" />
                )}
                {format.toUpperCase()}
              </button>
            ))}
          </div>
          <Link to="/app/questions/import" className={buttonStyles({ variant: "secondary", size: "md" })}>
            <Upload className="size-4" aria-hidden="true" />
            导入题目
          </Link>
          <Link to="/app/questions/new" className={buttonStyles({ variant: "primary", size: "md" })}>
            <Plus className="size-4" aria-hidden="true" />
            新建题目
          </Link>
        </>
      }
    />
  );

  return (
    <div className="page-stack page-enter">
      {header}

      <section className="paper-panel rounded-[24px] p-4 sm:p-5" aria-label="筛选题目">
        <form onSubmit={applySearchNow} className="flex flex-col gap-2.5 sm:flex-row" role="search">
          <div className="min-w-0 flex-1">
            <label htmlFor="question-search" className="sr-only">
              搜索题目
            </label>
            <Input
              id="question-search"
              leadingIcon={<Search aria-hidden="true" />}
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="搜索题干、解析或来源…"
              maxLength={120}
              trailing={
                searchInput ? (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => {
                      setSearchInput("");
                      updateFilters({ search: null }, { resetPage: true });
                    }}
                    className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-ink/[0.06] hover:text-ink"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                ) : undefined
              }
            />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" variant="secondary" size="md" className="flex-1 sm:flex-none">
              搜索
            </Button>
            {hasActiveFilters ? (
              <Button variant="ghost" size="md" onClick={resetFilters} className="flex-1 sm:flex-none">
                <X className="size-4" aria-hidden="true" />
                重置筛选
              </Button>
            ) : null}
          </div>
        </form>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="科目" htmlFor="question-filter-subject">
            <Select
              id="question-filter-subject"
              value={filters.subjectId}
              onChange={(event) =>
                updateFilters(
                  { subjectId: event.target.value || null, chapterId: null },
                  { resetPage: true },
                )
              }
            >
              <option value="">全部科目</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="章节"
            htmlFor="question-filter-chapter"
            hint={!filters.subjectId ? "先选择科目，再按章节筛选。" : undefined}
          >
            <Select
              id="question-filter-chapter"
              value={filters.chapterId}
              disabled={!filters.subjectId || chaptersLoading}
              onChange={(event) =>
                updateFilters({ chapterId: event.target.value || null }, { resetPage: true })
              }
            >
              <option value="">{chaptersLoading ? "正在加载章节…" : "全部章节"}</option>
              {chapters.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>
                  {"　".repeat(chapter.depth)}
                  {chapter.depth > 0 ? "└ " : ""}
                  {chapter.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="题型" htmlFor="question-filter-type">
            <Select
              id="question-filter-type"
              value={filters.type}
              onChange={(event) =>
                updateFilters(
                  { type: isQuestionType(event.target.value) ? event.target.value : null },
                  { resetPage: true },
                )
              }
            >
              <option value="">全部题型</option>
              {TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="难度" htmlFor="question-filter-difficulty">
            <Select
              id="question-filter-difficulty"
              value={filters.difficulty === null ? "" : String(filters.difficulty)}
              onChange={(event) =>
                updateFilters(
                  { difficulty: event.target.value ? Number(event.target.value) : null },
                  { resetPage: true },
                )
              }
            >
              <option value="">全部难度</option>
              {DIFFICULTY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {subjectsError ? (
          <p role="alert" className="mt-3 text-[0.7rem] text-clay">
            科目列表加载失败：{subjectsError}
          </p>
        ) : null}
        {chaptersError ? (
          <p role="alert" className="mt-3 text-[0.7rem] text-clay">
            章节列表加载失败：{chaptersError}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-[0.7rem] leading-5 text-muted">
            筛选条件会保存在地址栏，刷新或返回时仍然保留。
          </p>
          <div className="flex items-center gap-2">
            <label htmlFor="question-filter-page-size" className="text-[0.7rem] text-muted">
              每页显示
            </label>
            <Select
              id="question-filter-page-size"
              value={filters.pageSize}
              onChange={(event) =>
                updateFilters({ pageSize: Number(event.target.value) }, { resetPage: true })
              }
              className="h-9 w-[5.8rem] text-[0.76rem]"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size} 道
                </option>
              ))}
            </Select>
          </div>
        </div>
      </section>

      <section aria-label="题目列表" className="flex flex-col gap-4">
        {error ? (
          <ErrorBlock message={error} onRetry={() => setReloadToken((token) => token + 1)} />
        ) : !data ? (
          <LoadingBlock label="正在读取题库…" />
        ) : data.questions.length === 0 ? (
          <div className="paper-panel rounded-[24px] p-5 sm:p-7">
            <EmptyBlock
              icon={hasActiveFilters ? Inbox : undefined}
              title={hasActiveFilters ? "没有符合条件的题目" : "题库里还没有题目"}
              description={
                hasActiveFilters
                  ? subjects.find(item => item.id === filters.subjectId)?.counts.questions === 0
                    ? "这个科目还没有可用题目，可以导入试卷或新建题目。"
                    : "当前筛选范围内没有可用题目。请调整筛选条件或导入新题。"
                  : "你的个人题库还没有可用题目。可以新建题目，或从 XLSX、CSV、JSON 文件批量导入。"
              }
              action={
                hasActiveFilters ? (
                  <>
                    <Button variant="secondary" onClick={resetFilters}>清除全部筛选</Button>
                    <Link to="/app/questions/import" className={buttonStyles({ variant: "primary" })}>导入题库</Link>
                  </>
                ) : (
                  <>
                    <Link to="/app/questions/new" className={buttonStyles({ variant: "primary", size: "md" })}>
                      <Plus className="size-4" aria-hidden="true" />
                      新建第一道题
                    </Link>
                    <Link
                      to="/app/questions/import"
                      className={buttonStyles({ variant: "secondary", size: "md" })}
                    >
                      <Upload className="size-4" aria-hidden="true" />
                      导入题库
                    </Link>
                  </>
                )
              }
            />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="questions-select-all"
                  className="inline-flex cursor-pointer items-center gap-2 text-[0.76rem] font-medium text-ink-soft"
                >
                  <input
                    ref={selectAllRef}
                    id="questions-select-all"
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleAllCurrent}
                    className="size-4 rounded-[4px] border-line accent-[var(--accent)]"
                  />
                  全选本页
                </label>
                <span className="text-[0.72rem] text-muted">
                  共 {data.total} 道题{selectedIds.size > 0 ? ` · 已选 ${selectedIds.size} 道` : ""}
                </span>
              </div>
              {selectedIds.size > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button variant="secondary" size="sm" onClick={() => setMoveOpen(true)}>
                    <ArrowRightLeft className="size-3.5" aria-hidden="true" />
                    批量移动
                  </Button>
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => {
                      setBulkDeleteError("");
                      setBulkDeleteOpen(true);
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    批量删除
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
                    取消选择
                  </Button>
                </div>
              ) : null}
            </div>

            <div className={cn("flex flex-col gap-4 transition", loading && "opacity-60")}>
              {data.questions.map((question) => (
                <QuestionCard
                  key={question.id}
                  question={question}
                  selected={selectedIds.has(question.id)}
                  onToggle={() => toggleOne(question.id)}
                  onDelete={() => {
                    setDeleteError("");
                    setDeleteTarget(question);
                  }}
                />
              ))}
            </div>

            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPage={gotoPage}
            />
          </>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除题目"
        description="确定删除这道题目吗？如果它已有作答记录，会被归档并从题库列表隐藏，以保留你的学习记录。此操作不可撤销。"
        confirmLabel="确认删除"
        onConfirm={() => void handleConfirmDelete()}
        onClose={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError("");
          }
        }}
        busy={deleting}
        error={deleteError}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        title="批量删除题目"
        description={`确定删除选中的 ${selectedIds.size} 道题目吗？有作答记录的题目会被归档并从题库列表隐藏，其余会直接删除。此操作不可撤销。`}
        confirmLabel="确认删除"
        onConfirm={() => void handleBulkDelete()}
        onClose={() => {
          if (!bulkDeleting) {
            setBulkDeleteOpen(false);
            setBulkDeleteError("");
          }
        }}
        busy={bulkDeleting}
        error={bulkDeleteError}
      />

      <BulkMoveModal
        open={moveOpen}
        ids={[...selectedIds]}
        defaultSubjectId={defaultMoveSubjectId}
        subjects={subjects}
        onClose={() => setMoveOpen(false)}
        onMoved={handleMoved}
      />
    </div>
  );
}

function QuestionCard({
  question,
  selected,
  onToggle,
  onDelete,
}: {
  question: Question;
  selected: boolean;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const isChoice =
    question.type === "single_choice" ||
    question.type === "multiple_choice" ||
    question.type === "true_false";
  const correctKeys = new Set(question.correctKeys);
  const stemHint = question.stem.replace(/\s+/g, " ").slice(0, 28);

  return (
    <article
      className={cn(
        "paper-panel rounded-[22px] px-4 py-4 transition sm:px-5 sm:py-5",
        selected && "border-accent/45 ring-1 ring-accent/20",
      )}
    >
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          aria-label={`选择题目：${stemHint}`}
          className="mt-1.5 size-4 shrink-0 cursor-pointer rounded-[4px] border-line accent-[var(--accent)]"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <TypeBadge type={question.type} />
            <DifficultyMeter value={question.difficulty} />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-paper px-2.5 py-1 text-[0.65rem] font-medium text-ink-soft">
              <span
                className={cn("size-1.5 rounded-full", subjectBarClass(question.subject.color))}
                aria-hidden="true"
              />
              {question.subject.name}
            </span>
            {question.chapter ? (
              <span className="rounded-full border border-line px-2.5 py-1 text-[0.65rem] text-muted">
                {question.chapter.name}
              </span>
            ) : (
              <span className="rounded-full border border-dashed border-line px-2.5 py-1 text-[0.65rem] text-muted">
                未归章节
              </span>
            )}
            <span className="ml-auto hidden text-[0.65rem] text-muted sm:inline">
              更新于 {formatDate(question.updatedAt)}
            </span>
          </div>

          <div className="mt-2.5 flex items-start justify-between gap-3">
            <p className="min-w-0 whitespace-pre-wrap break-words text-[0.9rem] font-medium leading-7 text-ink">
              {question.stem}
            </p>
            <div className="flex shrink-0 items-center gap-0.5">
              <Link
                to={`/app/questions/${encodeURIComponent(question.id)}/edit`}
                aria-label={`编辑题目：${stemHint}`}
                title="编辑题目"
                className={buttonStyles({ variant: "ghost", size: "sm", className: "size-9 px-0" })}
              >
                <Pencil className="size-4" aria-hidden="true" />
              </Link>
              <button
                type="button"
                aria-label={`删除题目：${stemHint}`}
                title="删除题目"
                onClick={onDelete}
                className="inline-grid size-9 place-items-center rounded-full text-ink-soft transition hover:bg-clay-wash hover:text-clay"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {isChoice && question.options.length > 0 ? (
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {question.options.map((option) => {
                const isCorrect = correctKeys.has(option.key);
                return (
                  <li
                    key={option.id ?? option.key}
                    className={cn(
                      "flex items-start gap-2 rounded-[10px] border px-3 py-2 text-[0.8rem] leading-6",
                      isCorrect
                        ? "border-success/30 bg-success-wash/60 text-ink"
                        : "border-line/70 bg-surface-raised text-ink-soft",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[0.64rem] font-bold leading-none",
                        isCorrect ? "bg-success text-on-primary" : "border border-line text-muted",
                      )}
                    >
                      {option.key}
                    </span>
                    <span className="min-w-0 whitespace-pre-wrap break-words">{option.content}</span>
                    {isCorrect ? (
                      <Check className="ml-auto mt-1 size-3.5 shrink-0 text-success" aria-hidden="true" />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}

          <div className="mt-3 rounded-[12px] border border-line bg-paper/70 px-3.5 py-2.5 text-[0.78rem] leading-6">
            <p className="break-words">
              <span className="font-semibold text-ink">答案：</span>
              <span className="text-ink-soft">{formatAnswerText(question)}</span>
            </p>
            {question.type === "short_answer" && question.rubric ? (
              <p className="mt-1.5 break-words">
                <span className="font-semibold text-ink">评分要点：</span>
                <span className="text-ink-soft">{question.rubric}</span>
              </p>
            ) : null}
            {question.explanation ? (
              <details className="group mt-1.5 border-t border-line/70 pt-2">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[0.72rem] font-semibold text-accent [&::-webkit-details-marker]:hidden">
                  查看解析
                  <ChevronDown className="size-3.5 transition group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="mt-2 whitespace-pre-wrap break-words text-ink-soft">{question.explanation}</p>
              </details>
            ) : null}
          </div>

          {question.knowledgePoints.length > 0 || question.tags.length > 0 || question.source ? (
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[0.68rem] text-muted">
              {question.knowledgePoints.map((point) => (
                <span
                  key={point.id}
                  className="inline-flex items-center gap-1 rounded-full bg-clay-wash px-2.5 py-1 text-clay"
                >
                  <Lightbulb className="size-3" aria-hidden="true" />
                  {point.name}
                </span>
              ))}
              {question.tags.map((tag) => (
                <span key={tag.id} className="rounded-full border border-line px-2.5 py-1">
                  #{tag.name}
                </span>
              ))}
              {question.source ? <span className="break-words">来源：{question.source}</span> : null}
              <span className="ml-auto text-[0.65rem] text-muted sm:hidden">
                更新于 {formatDate(question.updatedAt)}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(page, 1), totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);
  const items = pageItems(safePage, totalPages);

  return (
    <nav
      className="flex flex-col items-center justify-between gap-3 border-t border-line pt-5 sm:flex-row"
      aria-label="题目分页"
    >
      <p className="text-[0.72rem] text-muted">
        显示第 {start}–{end} 道，共 {total} 道 · 第 {safePage} / {totalPages} 页
      </p>
      <div className="flex flex-wrap items-center justify-center gap-1">
        <button
          type="button"
          onClick={() => onPage(safePage - 1)}
          disabled={safePage <= 1}
          aria-label="上一页"
          className="inline-grid size-9 place-items-center rounded-full text-ink-soft transition hover:bg-ink/[0.06] disabled:pointer-events-none disabled:opacity-35"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        {items.map((item, index) =>
          item === "gap" ? (
            <span
              key={`gap-${index}`}
              className="px-1 text-[0.72rem] text-muted"
              aria-hidden="true"
            >
              …
            </span>
          ) : (
            <button
              key={`page-${item}`}
              type="button"
              onClick={() => onPage(item)}
              aria-current={item === safePage ? "page" : undefined}
              className={cn(
                "inline-grid size-9 place-items-center rounded-full text-[0.76rem] font-semibold transition",
                item === safePage
                  ? "bg-primary text-on-primary"
                  : "text-ink-soft hover:bg-ink/[0.06]",
              )}
            >
              {item}
            </button>
          ),
        )}
        <button
          type="button"
          onClick={() => onPage(safePage + 1)}
          disabled={safePage >= totalPages}
          aria-label="下一页"
          className="inline-grid size-9 place-items-center rounded-full text-ink-soft transition hover:bg-ink/[0.06] disabled:pointer-events-none disabled:opacity-35"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

function BulkMoveModal({
  open,
  ids,
  defaultSubjectId,
  subjects,
  onClose,
  onMoved,
}: {
  open: boolean;
  ids: string[];
  defaultSubjectId: string;
  subjects: SubjectListItem[];
  onClose: () => void;
  onMoved: () => void;
}) {
  const { showToast } = useToast();
  const uid = useId();
  const formId = `${uid}-form`;
  const [subjectId, setSubjectId] = useState(defaultSubjectId);
  const [chapterId, setChapterId] = useState("");
  const [chapters, setChapters] = useState<FlatChapter[]>([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [chaptersError, setChaptersError] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setSubjectId(defaultSubjectId);
    setChapterId("");
    setError("");
    setSaving(false);
  }, [open, defaultSubjectId]);

  useEffect(() => {
    if (!open || !subjectId) {
      setChapters([]);
      setChaptersError("");
      setChaptersLoading(false);
      return;
    }
    let active = true;
    setChaptersLoading(true);
    setChaptersError("");
    getSubjectDetail(subjectId)
      .then((detail) => {
        if (active) setChapters(flattenChapters(detail.chapters));
      })
      .catch((cause) => {
        if (!active) return;
        setChapters([]);
        setChaptersError(getErrorMessage(cause));
      })
      .finally(() => {
        if (active) setChaptersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, subjectId]);

  function handleClose() {
    if (!saving) onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subjectId) {
      setError("请选择目标科目。");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await bulkMoveQuestions({ ids, subjectId, chapterId: chapterId || null });
      showToast(`已移动 ${response.moved} 道题目。`, "success");
      onMoved();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="批量移动题目"
      description={`把选中的 ${ids.length} 道题目移动到新的科目与章节。`}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={saving}>
            取消
          </Button>
          <Button type="submit" form={formId} disabled={saving || !subjectId}>
            {saving ? "正在移动…" : "确认移动"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-5 px-5 py-6 sm:px-6">
        {error ? <InlineAlert message={error} /> : null}
        <Field label="目标科目" htmlFor={`${uid}-subject`}>
          <Select
            id={`${uid}-subject`}
            value={subjectId}
            onChange={(event) => {
              setSubjectId(event.target.value);
              setChapterId("");
              setError("");
            }}
          >
            <option value="">请选择科目</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="目标章节"
          htmlFor={`${uid}-chapter`}
          optional
          error={chaptersError || undefined}
          hint={!subjectId ? "先选择目标科目。" : "不指定章节时，题目会只归属于目标科目。"}
        >
          <Select
            id={`${uid}-chapter`}
            value={chapterId}
            onChange={(event) => setChapterId(event.target.value)}
            disabled={!subjectId || chaptersLoading}
          >
            <option value="">{chaptersLoading ? "正在加载章节…" : "不指定章节"}</option>
            {chapters.map((chapter) => (
              <option key={chapter.id} value={chapter.id}>
                {"　".repeat(chapter.depth)}
                {chapter.depth > 0 ? "└ " : ""}
                {chapter.name}
              </option>
            ))}
          </Select>
        </Field>
        <p className="rounded-[12px] bg-paper px-3.5 py-3 text-[0.72rem] leading-6 text-muted">
          移动后，题目会归入新的科目与章节；如果它们不再符合当前筛选，会自动从列表里消失。
        </p>
      </form>
    </Modal>
  );
}

export default QuestionsPage;
