import {
  ArrowRight,
  ArrowUpRight,
  Clock3,
  FilePlus2,
  ListChecks,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useToast } from "../../../app/ToastProvider";
import { BrandLoader } from "../../../components/Brand";
import { Button, IconButton, buttonStyles } from "../../../components/ui/Button";
import { Modal } from "../../../components/ui/Modal";
import { ApiError } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import {
  deleteExamPaper,
  listExamPapers,
  listExamSessions,
  startExamSession,
  type ExamPaper,
  type ExamSessionSummary,
} from "../../../lib/exams-api";
import {
  ExamAlert,
  ExamErrorPanel,
  assemblyModeLabel,
  examErrorMessage,
  formatExamDateTime,
  formatScore,
  sessionStatusLabel,
} from "./exam-shared";

export function ExamsPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [papers, setPapers] = useState<ExamPaper[]>([]);
  const [sessions, setSessions] = useState<ExamSessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [deletingPaper, setDeletingPaper] = useState<ExamPaper | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    Promise.all([listExamPapers(), listExamSessions()])
      .then(([paperList, sessionList]) => {
        if (cancelled) return;
        setPapers(paperList);
        setSessions(sessionList);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadError(examErrorMessage(error, "暂时无法取回试卷与考试记录，请稍后再试。"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  async function handleStart(paper: ExamPaper) {
    if (startingId) return;
    setStartingId(paper.id);
    try {
      const sessionId = await startExamSession(paper.id);
      navigate(`/app/exams/sessions/${encodeURIComponent(sessionId)}`);
    } catch (error) {
      setStartingId(null);
      showToast(examErrorMessage(error, "暂时无法开始考试，请稍后再试。"), "warning");
    }
  }

  function openDelete(paper: ExamPaper) {
    setDeletingPaper(paper);
    setDeleteError("");
  }

  function closeDelete() {
    if (deleteBusy) return;
    setDeletingPaper(null);
    setDeleteError("");
  }

  async function handleDelete() {
    const paper = deletingPaper;
    if (!paper || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await deleteExamPaper(paper.id);
      setPapers((current) => current.filter((item) => item.id !== paper.id));
      setDeletingPaper(null);
      showToast(`试卷「${paper.title}」已删除。`, "success");
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setDeleteError(error.message || "这张试卷已有考试记录，不能删除。");
      } else {
        setDeleteError(examErrorMessage(error, "删除失败，请稍后再试。"));
      }
    } finally {
      setDeleteBusy(false);
    }
  }

  const hasData = papers.length > 0 || sessions.length > 0;

  return (
    <div className="page-stack page-enter">
      <header className="flex flex-col gap-6 border-b border-line pb-7 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
        <div className="min-w-0">
          <p className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">EXAMS / 模拟考试</p>
          <h1 className="mt-4 text-balance font-serif text-[clamp(2.3rem,4.6vw,4.5rem)] font-semibold leading-[1.1] tracking-[-0.045em] text-ink">
            把练习，变成一次正式的检验<span className="text-accent">。</span>
          </h1>
          <p className="mt-4 max-w-2xl text-[0.86rem] leading-8 text-ink-soft">
            组一份自己的卷子，限时独立作答。答案会自动保存；交卷后客观题即时判分，简答题可逐题评分，再回头看清每一道题。
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:pb-1">
          <Link to="/app/exams/new" className={buttonStyles({ variant: "primary", size: "lg" })}>
            <Plus className="size-4" aria-hidden="true" />
            新建试卷
          </Link>
        </div>
      </header>

      {loading ? (
        <BrandLoader label="正在取回你的试卷与考试记录…" />
      ) : loadError ? (
        <ExamErrorPanel
          title="试卷列表暂时没有加载出来"
          message={loadError}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      ) : (
        <>
          <section aria-labelledby="exam-papers-heading">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
              <div>
                <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">01 / YOUR PAPERS</p>
                <h2 id="exam-papers-heading" className="mt-1.5 font-serif text-[1.4rem] font-semibold tracking-[-0.025em] text-ink">
                  我的试卷
                  <span className="ml-2 font-mono text-[0.68rem] font-normal tracking-normal text-muted">{papers.length} 份</span>
                </h2>
              </div>
              {papers.length > 0 ? <span className="text-[0.7rem] text-muted">选一份试卷，随时开始</span> : null}
            </div>

            {papers.length === 0 ? (
              <div className="paper-panel mt-4 rounded-[24px] px-6 py-10 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-clay-wash text-clay" aria-hidden="true">
                  <FilePlus2 className="size-5" />
                </span>
                <h3 className="mt-4 font-serif text-[1.4rem] font-semibold tracking-[-0.025em] text-ink">还没有试卷</h3>
                <p className="mx-auto mt-2 max-w-md text-[0.78rem] leading-7 text-muted">
                  从题库按科目、题型自动抽题，或逐题挑选并设定分值。先在在线题库里准备好题目，再回来组一份自己的模拟卷。
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <Link to="/app/exams/new" className={buttonStyles({ variant: "primary", size: "md" })}>
                    <Plus className="size-4" aria-hidden="true" />
                    新建第一份试卷
                  </Link>
                  <Link to="/app/questions" className={buttonStyles({ variant: "secondary", size: "md" })}>
                    去在线题库准备题目
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            ) : (
              <div className="mt-4 grid items-stretch gap-4 md:grid-cols-2 2xl:grid-cols-3">
                {papers.map((paper, index) => {
                  const starting = startingId === paper.id;
                  return (
                    <article
                      key={paper.id}
                      className="paper-panel relative flex min-w-0 flex-col overflow-hidden rounded-[24px] p-5 sm:p-6"
                    >
                      <span className="absolute right-0 top-0 h-1.5 w-20 rounded-bl-[12px] bg-highlight" aria-hidden="true" />
                      <div className="flex flex-wrap items-center gap-2 pr-20">
                        <span className="rounded-full bg-clay-wash px-2.5 py-1 text-[0.64rem] font-semibold text-clay">
                          {assemblyModeLabel(paper.assemblyMode)}
                        </span>
                        <span className="font-mono text-[0.56rem] uppercase tracking-[0.16em] text-muted">
                          PAPER {String(index + 1).padStart(2, "0")}
                        </span>
                      </div>
                      <h3 className="mt-4 break-words font-serif text-[1.32rem] font-semibold leading-snug tracking-[-0.025em] text-ink">
                        {paper.title}
                      </h3>
                      <p className="mt-2 line-clamp-2 min-h-[3.25rem] text-[0.76rem] leading-6 text-muted">
                        {paper.description.trim() || "这份试卷还没有填写说明。"}
                      </p>

                      <dl className="mt-4 grid grid-cols-3 divide-x divide-line border-y border-line py-3">
                        <div className="pr-2">
                          <dt className="text-[0.62rem] text-muted">题量</dt>
                          <dd className="mt-1 text-[0.86rem] font-semibold text-ink">{paper.questionCount} 题</dd>
                        </div>
                        <div className="px-2">
                          <dt className="text-[0.62rem] text-muted">时长</dt>
                          <dd className="mt-1 text-[0.86rem] font-semibold text-ink">{paper.durationMinutes} 分钟</dd>
                        </div>
                        <div className="pl-2">
                          <dt className="text-[0.62rem] text-muted">总分</dt>
                          <dd className="mt-1 text-[0.86rem] font-semibold text-ink">{formatScore(paper.totalScore)} 分</dd>
                        </div>
                      </dl>

                      <div className="mt-4 flex flex-1 flex-wrap items-end justify-between gap-3">
                        <span className="text-[0.68rem] text-muted">
                          {paper.sessionCount > 0 ? `已考 ${paper.sessionCount} 次` : "尚未开考"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <IconButton
                            label={`删除试卷「${paper.title}」`}
                            onClick={() => openDelete(paper)}
                            disabled={deleteBusy || startingId !== null}
                            className="hover:bg-clay-wash hover:text-clay"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </IconButton>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => void handleStart(paper)}
                            disabled={startingId !== null || deleteBusy}
                          >
                            <Play className="size-3.5" aria-hidden="true" />
                            {starting ? "正在发卷…" : "开始考试"}
                          </Button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section aria-labelledby="exam-sessions-heading">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
              <div>
                <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">02 / RECENT SESSIONS</p>
                <h2 id="exam-sessions-heading" className="mt-1.5 font-serif text-[1.4rem] font-semibold tracking-[-0.025em] text-ink">
                  最近的考试
                  <span className="ml-2 font-mono text-[0.68rem] font-normal tracking-normal text-muted">
                    {sessions.length} 次记录
                  </span>
                </h2>
              </div>
              {sessions.length > 0 ? <span className="text-[0.7rem] text-muted">按开考时间由近到远</span> : null}
            </div>

            {sessions.length === 0 ? (
              <div className="paper-panel mt-4 rounded-[24px] px-6 py-8 text-center">
                <span className="mx-auto grid size-11 place-items-center rounded-full bg-paper text-muted" aria-hidden="true">
                  <ListChecks className="size-5" />
                </span>
                <h3 className="mt-3 font-serif text-[1.15rem] font-semibold tracking-[-0.02em] text-ink">还没有考试记录</h3>
                <p className="mx-auto mt-1.5 max-w-md text-[0.76rem] leading-7 text-muted">
                  {hasData
                    ? "从上面选一份试卷开始考试，交卷后的成绩和逐题解析会保留在这里。"
                    : "创建一份试卷后开始考试，交卷后的成绩和逐题解析会保留在这里。"}
                </p>
              </div>
            ) : (
              <ul className="paper-panel mt-4 divide-y divide-line overflow-hidden rounded-[24px]">
                {sessions.map((session) => {
                  const inProgress = session.status === "in_progress";
                  const reportHref = `/app/exams/sessions/${encodeURIComponent(session.id)}/report`;
                  const resumeHref = `/app/exams/sessions/${encodeURIComponent(session.id)}`;
                  return (
                    <li
                      key={session.id}
                      className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.64rem] font-semibold",
                              inProgress && "bg-success-wash text-success",
                              session.status === "partially_graded" && "bg-clay-wash text-clay",
                              session.status === "graded" && "border border-line bg-paper text-ink-soft",
                            )}
                          >
                            {inProgress ? <span className="size-1.5 rounded-full bg-success" aria-hidden="true" /> : null}
                            {sessionStatusLabel(session.status)}
                          </span>
                          {session.autoSubmitted ? (
                            <span className="rounded-full border border-line px-2.5 py-1 text-[0.62rem] text-muted">时间到自动交卷</span>
                          ) : null}
                        </div>
                        <h3 className="mt-2 break-words font-serif text-[1.16rem] font-semibold leading-snug tracking-[-0.02em] text-ink">
                          {session.title}
                        </h3>
                        <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] text-muted">
                          <Clock3 className="size-3" aria-hidden="true" />
                          开考 {formatExamDateTime(session.startedAt)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4 sm:shrink-0 sm:justify-end">
                        <div className="text-left sm:min-w-[6.5rem] sm:text-right">
                          {inProgress ? (
                            <p className="text-[0.74rem] text-muted">尚未交卷</p>
                          ) : (
                            <p className="font-serif text-[1.55rem] font-semibold leading-none tracking-[-0.03em] text-ink">
                              {formatScore(session.finalScore)}
                              <span className="ml-1 font-sans text-[0.66rem] font-medium tracking-normal text-muted">
                                / {formatScore(session.maxScore)} 分
                              </span>
                            </p>
                          )}
                        </div>
                        {inProgress ? (
                          <Link to={resumeHref} className={buttonStyles({ variant: "primary", size: "sm" })}>
                            继续考试
                            <ArrowRight className="size-3.5" aria-hidden="true" />
                          </Link>
                        ) : (
                          <Link to={reportHref} className={buttonStyles({ variant: "secondary", size: "sm" })}>
                            查看报告
                            <ArrowRight className="size-3.5" aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <p className="flex items-start gap-2 rounded-[14px] border border-line bg-paper px-4 py-3 text-[0.72rem] leading-6 text-muted">
            <Clock3 className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
            考试开始后倒计时不可暂停，到点会自动交卷。考试进行中不会显示答案或解析；所有题目回顾都在交卷后的成绩报告里。
          </p>
        </>
      )}

      <Modal
        open={deletingPaper !== null}
        onClose={closeDelete}
        title="删除这份试卷？"
        description={deletingPaper ? `「${deletingPaper.title}」将从试卷列表中移除。` : undefined}
        footer={
          <>
            <Button variant="secondary" size="md" onClick={closeDelete} disabled={deleteBusy}>
              取消
            </Button>
            <Button variant="primary" size="md" onClick={() => void handleDelete()} disabled={deleteBusy}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              {deleteBusy ? "正在删除…" : "确认删除"}
            </Button>
          </>
        }
      >
        <div className="px-5 py-5 sm:px-6">
          <p className="text-[0.8rem] leading-7 text-ink-soft">
            删除后无法恢复。已经产生考试记录的试卷会被保留，不能删除；如果只是想重新组一份，可以新建试卷。
          </p>
          {deleteError ? (
            <ExamAlert className="mt-4" tone="error">
              {deleteError}
            </ExamAlert>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
