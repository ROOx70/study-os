import { ChevronDown, FolderTree, Lightbulb, Pencil, Plus, SquarePen, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useToast } from "../../../app/ToastProvider";
import { Button, buttonStyles, IconButton } from "../../../components/ui/Button";
import { cn } from "../../../lib/cn";
import {
  deleteChapter,
  deleteKnowledgePoint,
  deleteSubject,
  flattenChapters,
  getErrorMessage,
  getSubjectDetail,
  type ChapterNode,
  type KnowledgePoint,
  type Mastery,
  type SubjectDetail,
} from "../../../lib/content-api";
import { ChapterFormModal } from "./ChapterFormModal";
import { KnowledgePointFormModal } from "./KnowledgePointFormModal";
import { SubjectFormModal } from "./SubjectFormModal";
import {
  ConfirmDialog,
  ContentHeader,
  DifficultyMeter,
  EmptyBlock,
  ErrorBlock,
  formatAccuracy,
  LoadingBlock,
  MASTERY_LABELS,
  MasteryBadge,
  MetricTile,
  SectionHeading,
  SubjectGlyph,
} from "./shared";

type DeleteTarget =
  | { kind: "subject" }
  | { kind: "chapter"; chapter: ChapterNode }
  | { kind: "point"; point: KnowledgePoint };

const MASTERY_FILTERS: ("all" | Mastery)[] = ["all", "not_started", "learning", "mastered"];

export function SubjectDetailPage() {
  const params = useParams();
  const subjectId = params.subjectId ?? params.id ?? "";
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [detail, setDetail] = useState<SubjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [masteryFilter, setMasteryFilter] = useState<"all" | Mastery>("all");

  const [subjectEditOpen, setSubjectEditOpen] = useState(false);
  const [chapterModalOpen, setChapterModalOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<ChapterNode | null>(null);
  const [chapterDefaultParentId, setChapterDefaultParentId] = useState<string | null>(null);
  const [pointModalOpen, setPointModalOpen] = useState(false);
  const [editingPoint, setEditingPoint] = useState<KnowledgePoint | null>(null);
  const [pointDefaultChapterId, setPointDefaultChapterId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const load = useCallback(
    async (silent = false) => {
      if (!subjectId) {
        setLoading(false);
        setError("没有指定要查看的科目。");
        return;
      }
      if (!silent) {
        setLoading(true);
        setError("");
      }
      try {
        const data = await getSubjectDetail(subjectId);
        setDetail(data);
        setError("");
      } catch (cause) {
        if (silent) showToast(getErrorMessage(cause), "warning");
        else setError(getErrorMessage(cause));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [subjectId, showToast],
  );

  useEffect(() => {
    setDetail(null);
    setMasteryFilter("all");
    void load();
  }, [load]);

  const flatChapters = useMemo(() => (detail ? flattenChapters(detail.chapters) : []), [detail]);
  const chapterPathById = useMemo(
    () => new Map(flatChapters.map((chapter) => [chapter.id, chapter.path])),
    [flatChapters],
  );
  const masteryCounts = useMemo(() => {
    const counts: Record<Mastery, number> = { not_started: 0, learning: 0, mastered: 0 };
    for (const point of detail?.knowledgePoints ?? []) counts[point.mastery] += 1;
    return counts;
  }, [detail]);

  function openAddChapter(parentId: string | null = null) {
    setEditingChapter(null);
    setChapterDefaultParentId(parentId);
    setChapterModalOpen(true);
  }
  function openEditChapter(chapter: ChapterNode) {
    setEditingChapter(chapter);
    setChapterDefaultParentId(null);
    setChapterModalOpen(true);
  }
  function closeChapterModal() {
    setChapterModalOpen(false);
    setEditingChapter(null);
    setChapterDefaultParentId(null);
  }
  function handleChapterSaved() {
    closeChapterModal();
    void load(true);
  }

  function openAddPoint(chapterId: string | null = null) {
    setEditingPoint(null);
    setPointDefaultChapterId(chapterId);
    setPointModalOpen(true);
  }
  function openEditPoint(point: KnowledgePoint) {
    setEditingPoint(point);
    setPointDefaultChapterId(null);
    setPointModalOpen(true);
  }
  function closePointModal() {
    setPointModalOpen(false);
    setEditingPoint(null);
    setPointDefaultChapterId(null);
  }
  function handlePointSaved() {
    closePointModal();
    setMasteryFilter("all");
    void load(true);
  }

  function askDelete(target: DeleteTarget) {
    setDeleteError("");
    setDeleteTarget(target);
  }
  function closeDelete() {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteError("");
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !detail) return;
    setDeleting(true);
    setDeleteError("");
    try {
      if (deleteTarget.kind === "subject") {
        await deleteSubject(detail.subject.id);
        showToast(`科目「${detail.subject.name}」已删除。`, "success");
        setDeleteTarget(null);
        navigate("/app/subjects");
        return;
      }
      if (deleteTarget.kind === "chapter") {
        await deleteChapter(deleteTarget.chapter.id);
        showToast("章节已删除。", "success");
      } else {
        await deleteKnowledgePoint(deleteTarget.point.id);
        showToast("知识点已删除。", "success");
      }
      setDeleteTarget(null);
      await load(true);
    } catch (cause) {
      setDeleteError(getErrorMessage(cause));
    } finally {
      setDeleting(false);
    }
  }

  if (!detail || detail.subject.id !== subjectId) {
    return (
      <div className="page-stack page-enter">
        <ContentHeader
          kicker="SUBJECT / 科目详情"
          title={
            <>
              科目详情<span className="text-accent">。</span>
            </>
          }
          description="正在读取这个科目的章节、知识点与学习数据。"
          backTo="/app/subjects"
          backLabel="全部科目"
        />
        {loading ? (
          <LoadingBlock label="正在打开科目…" />
        ) : error ? (
          <ErrorBlock message={error} onRetry={() => void load()} />
        ) : (
          <LoadingBlock label="正在打开科目…" />
        )}
      </div>
    );
  }

  const { subject, chapters, knowledgePoints, stats } = detail;
  const totalPoints = knowledgePoints.length;
  const filteredPoints =
    masteryFilter === "all" ? knowledgePoints : knowledgePoints.filter((point) => point.mastery === masteryFilter);

  const deleteTitle =
    deleteTarget?.kind === "subject" ? "删除科目" : deleteTarget?.kind === "chapter" ? "删除章节" : "删除知识点";
  const deleteDescription =
    deleteTarget?.kind === "subject" ? (
      <>
        确定删除科目「{subject.name}」吗？如果科目下仍有题目，系统会阻止删除，请先移动或删除这些题目。删除后，它的章节与知识点也会一并移除，且无法恢复。
      </>
    ) : deleteTarget?.kind === "chapter" ? (
      <>
        确定删除章节「{deleteTarget.chapter.name}」吗？如果它还有子章节、知识点或题目，需要先移动或删除它们。此操作不可撤销。
      </>
    ) : deleteTarget?.kind === "point" ? (
      <>
        确定删除知识点「{deleteTarget.point.name}」吗？它会从已关联题目的知识点标注中移除，题目和作答记录不受影响。此操作不可撤销。
      </>
    ) : (
      ""
    );

  return (
    <div className="page-stack page-enter">
      <ContentHeader
        kicker="SUBJECT / 科目详情"
        backTo="/app/subjects"
        backLabel="全部科目"
        title={
          <span className="inline-flex flex-wrap items-center gap-3 sm:gap-4">
            <SubjectGlyph icon={subject.icon} color={subject.color} size="lg" />
            <span className="min-w-0 break-words">
              {subject.name}
              <span className="text-accent">。</span>
            </span>
          </span>
        }
        description={subject.description.trim() || "还没有科目介绍。可以点击「编辑科目」补充它的学习范围与目标。"}
        actions={
          <>
            <Link
              to={`/app/questions/new?subjectId=${encodeURIComponent(subject.id)}`}
              className={buttonStyles({ variant: "primary", size: "md" })}
            >
              <SquarePen className="size-4" aria-hidden="true" />
              新建题目
            </Link>
            <Button variant="secondary" onClick={() => setSubjectEditOpen(true)}>
              <Pencil className="size-4" aria-hidden="true" />
              编辑科目
            </Button>
            <Button
              variant="ghost"
              className="text-clay hover:bg-clay-wash hover:text-clay"
              onClick={() => askDelete({ kind: "subject" })}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              删除科目
            </Button>
          </>
        }
      />

      <section aria-label="科目学习数据" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile label="题目" value={stats.questions} hint="这个科目下的有效题目" />
        <MetricTile label="已作答" value={stats.answered} hint={`其中答对 ${stats.correct} 次`} />
        <MetricTile
          label="正确率"
          value={formatAccuracy(stats.accuracy)}
          hint={stats.answered > 0 ? "来自真实作答记录" : "完成练习后显示"}
        />
        <MetricTile label="错题" value={stats.wrongCount} hint="当前仍标记为错题" />
      </section>

      {stats.questions === 0 && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-5 py-4">
        <p className="flex-1 text-sm text-muted">此科目没有可用题目。新建科目或题目全部归档后会显示为空。</p>
        <Link to="/app/questions/import" className={buttonStyles({ variant: "secondary" })}>导入题目</Link>
      </div>}

      <div className="grid items-start gap-6 xl:grid-cols-12 xl:gap-7">
        <section
          aria-label="章节目录"
          className="paper-panel flex flex-col rounded-[26px] p-5 sm:p-6 xl:col-span-5"
        >
          <SectionHeading
            kicker="CHAPTERS"
            title="章节目录"
            description={`共 ${flatChapters.length} 个章节。点击「本节 N 道题」可以直接查看对应题目。`}
            action={
              <Button variant="secondary" size="sm" onClick={() => openAddChapter(null)}>
                <Plus className="size-3.5" aria-hidden="true" />
                添加章节
              </Button>
            }
          />
          <div className="mt-5 flex flex-col gap-1.5">
            {chapters.length === 0 ? (
              <EmptyBlock
                icon={FolderTree}
                title="还没有章节"
                description="按教材目录或自己的学习顺序，添加第一个章节。"
                action={
                  <Button size="sm" onClick={() => openAddChapter(null)}>
                    <Plus className="size-3.5" aria-hidden="true" />
                    添加第一个章节
                  </Button>
                }
              />
            ) : (
              <ChapterBranch
                nodes={chapters}
                depth={0}
                subjectId={subject.id}
                onAddChild={(chapter) => openAddChapter(chapter.id)}
                onEdit={openEditChapter}
                onDelete={(chapter) => askDelete({ kind: "chapter", chapter })}
              />
            )}
          </div>
        </section>

        <section
          aria-label="知识点"
          className="paper-panel flex flex-col rounded-[26px] p-5 sm:p-6 xl:col-span-7"
        >
          <SectionHeading
            kicker="KNOWLEDGE POINTS"
            title="知识点"
            description="记录要真正理解的概念、公式与方法，再用掌握状态和练习数据回看自己的进度。"
            action={
              <Button variant="secondary" size="sm" onClick={() => openAddPoint(null)}>
                <Plus className="size-3.5" aria-hidden="true" />
                添加知识点
              </Button>
            }
          />

          {totalPoints > 0 ? (
            <div className="mt-5 rounded-[16px] border border-line bg-paper/60 px-4 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[0.72rem] font-semibold text-ink-soft">掌握进度</p>
                <p className="text-[0.7rem] text-muted">
                  已掌握 {masteryCounts.mastered} / {totalPoints} 个知识点
                </p>
              </div>
              <div
                className="mt-3 flex h-2 overflow-hidden rounded-full bg-line/50"
                role="img"
                aria-label={`已掌握 ${masteryCounts.mastered} 个，学习中 ${masteryCounts.learning} 个，未开始 ${masteryCounts.not_started} 个`}
              >
                {masteryCounts.mastered > 0 ? (
                  <span
                    className="bg-success"
                    style={{ width: `${(masteryCounts.mastered / totalPoints) * 100}%` }}
                  />
                ) : null}
                {masteryCounts.learning > 0 ? (
                  <span
                    className="bg-highlight"
                    style={{ width: `${(masteryCounts.learning / totalPoints) * 100}%` }}
                  />
                ) : null}
                {masteryCounts.not_started > 0 ? (
                  <span
                    className="bg-line-strong"
                    style={{ width: `${(masteryCounts.not_started / totalPoints) * 100}%` }}
                  />
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.68rem] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                  已掌握 {masteryCounts.mastered}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-highlight" aria-hidden="true" />
                  学习中 {masteryCounts.learning}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-line-strong" aria-hidden="true" />
                  未开始 {masteryCounts.not_started}
                </span>
              </div>
            </div>
          ) : null}

          {totalPoints > 0 ? (
            <div
              className="mt-4 flex flex-wrap items-center gap-2"
              role="group"
              aria-label="按掌握状态筛选知识点"
            >
              {MASTERY_FILTERS.map((value) => {
                const active = masteryFilter === value;
                const count = value === "all" ? totalPoints : masteryCounts[value];
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMasteryFilter(value)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[0.7rem] font-semibold transition",
                      active
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-raised text-ink-soft hover:border-line-strong",
                    )}
                  >
                    {value === "all" ? "全部" : MASTERY_LABELS[value]}
                    <span className={cn("font-mono text-[0.62rem]", active ? "text-on-primary/70" : "text-muted")}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="mt-4 flex flex-col gap-3">
            {totalPoints === 0 ? (
              <EmptyBlock
                icon={Lightbulb}
                title="还没有知识点"
                description="把这一科要掌握的概念、公式或方法记下来。之后可以在题目里关联它们，并回看每个知识点的正确率。"
                action={
                  <Button size="sm" onClick={() => openAddPoint(null)}>
                    <Plus className="size-3.5" aria-hidden="true" />
                    添加第一个知识点
                  </Button>
                }
              />
            ) : filteredPoints.length === 0 ? (
              <div className="rounded-[16px] border border-dashed border-line px-4 py-10 text-center text-[0.78rem] leading-6 text-muted">
                这个掌握状态下还没有知识点，换一个筛选看看。
              </div>
            ) : (
              filteredPoints.map((point) => (
                <KnowledgePointCard
                  key={point.id}
                  point={point}
                  chapterPath={point.chapterId ? chapterPathById.get(point.chapterId) : undefined}
                  onEdit={() => openEditPoint(point)}
                  onDelete={() => askDelete({ kind: "point", point })}
                />
              ))
            )}
          </div>
        </section>
      </div>

      <SubjectFormModal
        open={subjectEditOpen}
        subject={subject}
        onClose={() => setSubjectEditOpen(false)}
        onSaved={() => {
          setSubjectEditOpen(false);
          void load(true);
        }}
      />
      <ChapterFormModal
        open={chapterModalOpen}
        subjectId={subject.id}
        chapters={chapters}
        chapter={editingChapter}
        defaultParentId={chapterDefaultParentId}
        onClose={closeChapterModal}
        onSaved={handleChapterSaved}
      />
      <KnowledgePointFormModal
        open={pointModalOpen}
        subjectId={subject.id}
        chapters={chapters}
        point={editingPoint}
        defaultChapterId={pointDefaultChapterId}
        onClose={closePointModal}
        onSaved={handlePointSaved}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTitle}
        description={deleteDescription}
        confirmLabel="确认删除"
        onConfirm={() => void handleConfirmDelete()}
        onClose={closeDelete}
        busy={deleting}
        error={deleteError}
      />
    </div>
  );
}

function ChapterBranch({
  nodes,
  depth,
  subjectId,
  onAddChild,
  onEdit,
  onDelete,
}: {
  nodes: ChapterNode[];
  depth: number;
  subjectId: string;
  onAddChild: (chapter: ChapterNode) => void;
  onEdit: (chapter: ChapterNode) => void;
  onDelete: (chapter: ChapterNode) => void;
}) {
  return (
    <div className={cn("flex flex-col gap-1", depth > 0 && "ml-3 border-l border-line pl-3 sm:ml-4 sm:pl-4")}>
      {nodes.map((node) => (
        <div key={node.id} className="flex flex-col gap-1">
          <div className="rounded-[14px] border border-transparent px-2 py-2.5 transition hover:border-line hover:bg-surface-raised">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[9px] bg-paper text-ink-soft"
                  aria-hidden="true"
                >
                  <FolderTree className="size-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="break-words text-[0.84rem] font-semibold leading-6 text-ink">{node.name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.66rem] text-muted">
                    <Link
                      to={`/app/questions?subjectId=${encodeURIComponent(subjectId)}&chapterId=${encodeURIComponent(node.id)}`}
                      className="underline decoration-line-strong underline-offset-[3px] transition hover:text-accent hover:decoration-accent"
                    >
                      本节 {node.questionCount} 道题
                    </Link>
                    <span>{node.children.length > 0 ? `下级 ${node.children.length} 个章节` : "暂无下级章节"}</span>
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <IconButton
                  label={`为「${node.name}」添加下级章节`}
                  className="size-8"
                  onClick={() => onAddChild(node)}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                </IconButton>
                <IconButton label={`编辑章节「${node.name}」`} className="size-8" onClick={() => onEdit(node)}>
                  <Pencil className="size-3.5" aria-hidden="true" />
                </IconButton>
                <IconButton label={`删除章节「${node.name}」`} className="size-8" onClick={() => onDelete(node)}>
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </IconButton>
              </div>
            </div>
          </div>
          {node.children.length > 0 ? (
            <ChapterBranch
              nodes={node.children}
              depth={depth + 1}
              subjectId={subjectId}
              onAddChild={onAddChild}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}

function KnowledgePointCard({
  point,
  chapterPath,
  onEdit,
  onDelete,
}: {
  point: KnowledgePoint;
  chapterPath?: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="rounded-[16px] border border-line bg-surface-raised p-4 transition hover:border-line-strong sm:p-5">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <h3 className="break-words font-serif text-[1.08rem] font-semibold leading-6 tracking-[-0.01em] text-ink">
              {point.name}
            </h3>
            <MasteryBadge value={point.mastery} />
            <DifficultyMeter value={point.difficulty} />
          </div>
          <p className="mt-1.5 break-words text-[0.68rem] leading-5 text-muted">
            {chapterPath ? `章节：${chapterPath}` : "未归入章节"} · 关联题目 {point.questionCount} 道
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 self-end sm:self-start">
          <IconButton label={`编辑知识点「${point.name}」`} className="size-8" onClick={onEdit}>
            <Pencil className="size-3.5" aria-hidden="true" />
          </IconButton>
          <IconButton label={`删除知识点「${point.name}」`} className="size-8" onClick={onDelete}>
            <Trash2 className="size-3.5" aria-hidden="true" />
          </IconButton>
        </div>
      </div>

      {point.description ? (
        <p className="mt-3 whitespace-pre-wrap break-words text-[0.8rem] leading-6 text-ink-soft">
          {point.description}
        </p>
      ) : null}

      {point.notes ? (
        <details className="group mt-3 rounded-[10px] border border-line bg-paper/70 px-3.5 py-2.5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[0.72rem] font-semibold text-ink-soft [&::-webkit-details-marker]:hidden">
            学习笔记
            <ChevronDown className="size-3.5 shrink-0 transition group-open:rotate-180" aria-hidden="true" />
          </summary>
          <p className="mt-2 whitespace-pre-wrap break-words border-t border-line/70 pt-2 text-[0.78rem] leading-7 text-ink-soft">
            {point.notes}
          </p>
        </details>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line/70 pt-3 text-[0.7rem] text-muted">
        <span>作答 {point.stats.attempts} 次</span>
        <span>答对 {point.stats.correct} 次</span>
        <span>正确率 {formatAccuracy(point.stats.accuracy)}</span>
      </div>
    </article>
  );
}

export default SubjectDetailPage;
