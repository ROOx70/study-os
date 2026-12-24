import { ArrowRight, ArrowUpRight, BookOpen, FolderTree, Lightbulb, Library, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useToast } from "../../../app/ToastProvider";
import { Button, buttonStyles } from "../../../components/ui/Button";
import { cn } from "../../../lib/cn";
import { getErrorMessage, listSubjects, type Subject, type SubjectListItem } from "../../../lib/content-api";
import { SubjectFormModal } from "./SubjectFormModal";
import {
  ContentHeader,
  EmptyBlock,
  ErrorBlock,
  formatAccuracy,
  LoadingBlock,
  MetricTile,
  SectionHeading,
  SubjectGlyph,
  subjectBarClass,
} from "./shared";

export function SubjectsPage() {
  const { showToast } = useToast();
  const [subjects, setSubjects] = useState<SubjectListItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError("");
      }
      try {
        const data = await listSubjects();
        setSubjects(data);
        setError("");
      } catch (cause) {
        if (silent) showToast(getErrorMessage(cause), "warning");
        else setError(getErrorMessage(cause));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const totals = (subjects ?? []).reduce(
    (accumulator, subject) => ({
      chapters: accumulator.chapters + (subject.counts?.chapters ?? 0),
      knowledgePoints: accumulator.knowledgePoints + (subject.counts?.knowledgePoints ?? 0),
      questions: accumulator.questions + (subject.counts?.questions ?? 0),
    }),
    { chapters: 0, knowledgePoints: 0, questions: 0 },
  );

  function handleSaved(_subject: Subject) {
    setCreateOpen(false);
    void load(true);
  }

  return (
    <div className="page-stack page-enter">
      <ContentHeader
        kicker="SUBJECTS & KNOWLEDGE / 我的科目"
        title={
          <>
            我的科目<span className="text-accent">。</span>
          </>
        }
        description="按科目整理章节与知识点，再让每道题回到它所属的位置。掌握状态与正确率只来自你的真实练习记录。"
        actions={
          <>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              新建科目
            </Button>
            <Link to="/app/questions" className={buttonStyles({ variant: "secondary", size: "md" })}>
              <Library className="size-4" aria-hidden="true" />
              进入题库
            </Link>
          </>
        }
      />

      {subjects === null ? (
        loading ? (
          <LoadingBlock label="正在整理你的科目…" />
        ) : error ? (
          <ErrorBlock message={error} onRetry={() => void load()} />
        ) : (
          <LoadingBlock />
        )
      ) : subjects.length === 0 ? (
        <div className="paper-panel rounded-[26px] p-5 sm:p-7">
          <EmptyBlock
            icon={BookOpen}
            title="还没有科目"
            description="先创建一个科目，再从章节目录和知识点开始搭建你的学习地图。也可以按教材顺序添加语文、数学、英语等基础科目。"
            action={
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="size-4" aria-hidden="true" />
                创建第一个科目
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <section aria-label="内容总览" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricTile label="科目" value={subjects.length} hint="正在学习的科目数量" />
            <MetricTile
              label="章节"
              value={totals.chapters}
              hint={
                <span className="inline-flex items-center gap-1.5">
                  <FolderTree className="size-3" aria-hidden="true" />
                  所有科目下的章节总数
                </span>
              }
            />
            <MetricTile
              label="知识点"
              value={totals.knowledgePoints}
              hint={
                <span className="inline-flex items-center gap-1.5">
                  <Lightbulb className="size-3" aria-hidden="true" />
                  已经整理的知识点
                </span>
              }
            />
            <MetricTile label="题目" value={totals.questions} hint="题库中的有效题目" />
          </section>

          <section aria-label="科目列表" className="flex flex-col gap-4">
            <SectionHeading
              kicker="YOUR SUBJECTS"
              title="科目列表"
              description="点击任意科目，进入它的章节目录、知识点与学习数据。"
            />

            {error ? (
              <p role="alert" className="text-[0.76rem] text-clay">
                {error}
              </p>
            ) : null}

            <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
              {subjects.map((subject) => (
                <article
                  key={subject.id}
                  className="paper-panel relative flex flex-col overflow-hidden rounded-[24px] transition duration-200 hover:-translate-y-0.5 hover:border-line-strong"
                >
                  <span
                    className={cn("absolute inset-y-0 left-0 w-1", subjectBarClass(subject.color))}
                    aria-hidden="true"
                  />
                  <div className="flex flex-1 flex-col gap-5 p-5 pl-6 sm:p-6 sm:pl-7">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <SubjectGlyph icon={subject.icon} color={subject.color} size="lg" />
                        <div className="min-w-0">
                          <h2 className="truncate font-serif text-[1.35rem] font-semibold leading-tight tracking-[-0.025em] text-ink">
                            <Link
                              to={`/app/subjects/${subject.id}`}
                              className="transition hover:text-accent focus-visible:text-accent"
                            >
                              {subject.name}
                            </Link>
                          </h2>
                          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.68rem] text-muted">
                            <span>章节 {subject.counts.chapters}</span>
                            <span aria-hidden="true">·</span>
                            <span>知识点 {subject.counts.knowledgePoints}</span>
                            <span aria-hidden="true">·</span>
                            <span>题目 {subject.counts.questions}</span>
                          </p>
                        </div>
                      </div>
                      <Link
                        to={`/app/subjects/${subject.id}`}
                        aria-label={`打开科目「${subject.name}」`}
                        className="grid size-9 shrink-0 place-items-center rounded-full border border-line text-ink-soft transition hover:border-accent/40 hover:text-accent"
                      >
                        <ArrowUpRight className="size-4" aria-hidden="true" />
                      </Link>
                    </div>

                    <p className="line-clamp-2 min-h-[3rem] text-[0.8rem] leading-6 text-ink-soft">
                      {(subject.description ?? "").trim() || "还没有科目介绍，可以在科目详情里补充。"}
                    </p>

                    <dl className="grid grid-cols-3 gap-2 border-t border-line pt-4">
                      <div>
                        <dt className="text-[0.64rem] text-muted">已作答</dt>
                        <dd className="mt-1.5 font-serif text-[1.25rem] font-semibold leading-none text-ink">
                          {subject.stats.answered}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[0.64rem] text-muted">正确率</dt>
                        <dd className="mt-1.5 font-serif text-[1.25rem] font-semibold leading-none text-ink">
                          {formatAccuracy(subject.stats.accuracy)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[0.64rem] text-muted">错题</dt>
                        <dd className="mt-1.5 font-serif text-[1.25rem] font-semibold leading-none text-ink">
                          {subject.stats.wrongCount}
                        </dd>
                      </div>
                    </dl>

                    <Link
                      to={`/app/subjects/${subject.id}`}
                      className={buttonStyles({ variant: "secondary", size: "md", full: true })}
                    >
                      进入科目
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}

      <SubjectFormModal
        open={createOpen}
        subject={null}
        onClose={() => setCreateOpen(false)}
        onSaved={handleSaved}
      />
    </div>
  );
}

export default SubjectsPage;
