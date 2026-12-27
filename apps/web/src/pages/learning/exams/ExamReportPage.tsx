import QuickNote from "../../library/QuickNote";
import {
  ArrowLeft,
  Check,
  Clock3,
  Flag,
  LoaderCircle,
  RefreshCw,
  Save,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useToast } from "../../../app/ToastProvider";
import { BrandLoader } from "../../../components/Brand";
import { Button, buttonStyles } from "../../../components/ui/Button";
import { Field, Input, TextArea } from "../../../components/ui/Form";
import { ApiError } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import {
  getExamReport,
  gradeExamQuestion,
  type ExamQuestionOption,
  type ExamQuestionType,
  type ExamReport,
  type ExamReportQuestion,
} from "../../../lib/exams-api";
import {
  ExamAlert,
  ExamErrorPanel,
  answerIsAnswered,
  answerKeys,
  answerText,
  choiceOptions,
  examErrorMessage,
  examTypeLabel,
  formatExamDateTime,
  formatPercent,
  formatScore,
  sessionStatusLabel,
} from "./exam-shared";

const CHOICE_TYPES = new Set(["single_choice", "multiple_choice", "true_false"]);

function formatChoiceKeys(keys: string[], options: ExamQuestionOption[], emptyText: string): string {
  const normalized = [...new Set(keys.map((key) => key.toUpperCase()))];
  if (normalized.length === 0) return emptyText;
  return normalized
    .map((key) => {
      const option = options.find((entry) => entry.key.toUpperCase() === key);
      return option ? `${key}. ${option.content}` : key;
    })
    .join("；");
}

function ResultBadge({ item }: { item: ExamReportQuestion }) {
  if (item.needsManual) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-clay-wash px-2.5 py-1 text-[0.64rem] font-semibold text-clay">
        <Clock3 className="size-3" aria-hidden="true" />
        待评分
      </span>
    );
  }
  if (!answerIsAnswered(item.selectedAnswer)) {
    return (
      <span className="inline-flex items-center rounded-full border border-line bg-paper px-2.5 py-1 text-[0.64rem] font-semibold text-muted">
        未作答
      </span>
    );
  }
  if (item.isCorrect === true) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success-wash px-2.5 py-1 text-[0.64rem] font-semibold text-success">
        <Check className="size-3" aria-hidden="true" />
        答对
      </span>
    );
  }
  if (item.awardedScore !== null && item.awardedScore > 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-clay-wash px-2.5 py-1 text-[0.64rem] font-semibold text-clay">
        部分得分
      </span>
    );
  }
  if (item.isCorrect === false) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-clay-wash px-2.5 py-1 text-[0.64rem] font-semibold text-clay">
        <X className="size-3" aria-hidden="true" />
        答错
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-line bg-paper px-2.5 py-1 text-[0.64rem] font-semibold text-muted">
      已记录
    </span>
  );
}

function GradeForm({
  item,
  sessionId,
  onRefreshReport,
}: {
  item: ExamReportQuestion;
  sessionId: string;
  onRefreshReport: () => Promise<boolean>;
}) {
  const { showToast } = useToast();
  const [score, setScore] = useState(item.awardedScore === null ? "" : String(item.awardedScore));
  const [comment, setComment] = useState(item.gradingComment);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const maxScore = item.score;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const raw = score.trim();
    if (!/^\d+$/.test(raw)) {
      setError(`评分需为 0–${formatScore(maxScore)} 的整数。`);
      return;
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 0 || value > maxScore) {
      setError(`评分需为 0–${formatScore(maxScore)} 的整数。`);
      return;
    }
    if (comment.trim().length > 500) {
      setError("评语最多 500 个字符。");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await gradeExamQuestion(sessionId, item.itemId, { awardedScore: value, comment: comment.trim() });
      showToast("评分已保存。", "success");
      const refreshed = await onRefreshReport();
      if (!refreshed) {
        setError("评分已保存，但报告暂时没有刷新成功，请稍后点击页面上的「重新加载报告」。");
      }
    } catch (caught) {
      setError(examErrorMessage(caught, "评分保存失败，请稍后再试。"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      noValidate
      className="mt-4 rounded-[16px] border border-accent/30 bg-clay-wash/50 p-4 sm:p-5"
      aria-label={`第 ${item.position} 题人工评分`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.8rem] font-semibold text-ink">人工评分</p>
        <p className="text-[0.68rem] text-muted">本题满分 {formatScore(maxScore)} 分</p>
      </div>
      <p className="mt-1 text-[0.72rem] leading-6 text-muted">
        对照参考答案与评分要点，给出 0–{formatScore(maxScore)} 的整数分；保存后成绩与统计会自动更新。
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
        <Field label="得分" htmlFor={`grade-score-${item.itemId}`}>
          <Input
            id={`grade-score-${item.itemId}`}
            type="number"
            inputMode="numeric"
            min={0}
            max={maxScore}
            step={1}
            value={score}
            onChange={(event) => {
              setScore(event.target.value);
              if (error) setError("");
            }}
            disabled={saving}
            invalid={Boolean(error)}
          />
        </Field>
        <Field label="评语" htmlFor={`grade-comment-${item.itemId}`} optional>
          <TextArea
            id={`grade-comment-${item.itemId}`}
            rows={2}
            value={comment}
            onChange={(event) => {
              setComment(event.target.value);
              if (error) setError("");
            }}
            maxLength={500}
            disabled={saving}
            placeholder="可选：写下得分理由或改进建议"
            className="min-h-[4.75rem]"
          />
        </Field>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-[0.74rem] leading-6 text-clay">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <span className="text-[0.68rem] text-muted">评分会用于成绩统计与错题回顾。</span>
        <Button type="submit" variant="primary" size="sm" disabled={saving}>
          {saving ? (
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="size-3.5" aria-hidden="true" />
          )}
          {saving ? "正在保存…" : "保存评分"}
        </Button>
      </div>
    </form>
  );
}

function ReviewCard({
  item,
  sessionId,
  onRefreshReport,
}: {
  item: ExamReportQuestion;
  sessionId: string;
  onRefreshReport: () => Promise<boolean>;
}) {
  const question = item.question;
  const isChoice = CHOICE_TYPES.has(question.type);
  const options = isChoice ? choiceOptions(question) : [];
  const selectedKeys = answerKeys(item.selectedAnswer);
  const selectedKeySet = new Set(selectedKeys);
  const correctKeySet = new Set(question.correctKeys.map((key) => key.toUpperCase()));

  const selectedDisplay = isChoice
    ? formatChoiceKeys(selectedKeys, options, "未作答")
    : answerText(item.selectedAnswer).trim() || "未作答";
  const correctDisplay = isChoice
    ? formatChoiceKeys([...correctKeySet], options, "—")
    : question.type === "fill_blank"
      ? question.acceptedAnswers.length > 0
        ? question.acceptedAnswers.join(" 或 ")
        : "—"
      : question.referenceAnswer.trim() || "—";

  return (
    <li>
      <article className="paper-panel rounded-[24px] p-5 sm:p-6" aria-labelledby={`report-question-${item.itemId}`}>
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-2">
            <h3
              id={`report-question-${item.itemId}`}
              className="font-serif text-[1.15rem] font-semibold tracking-[-0.02em] text-ink"
            >
              第 {item.position} 题
            </h3>
            <span className="rounded-full bg-clay-wash px-2.5 py-1 text-[0.64rem] font-semibold text-clay">
              {examTypeLabel(question.type)}
            </span>
            <span className="text-[0.68rem] text-muted">{question.subject.name}</span>
            {item.markedForReview ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 px-2.5 py-1 text-[0.62rem] font-semibold text-accent">
                <Flag className="size-3" aria-hidden="true" />
                考试时已标记
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ResultBadge item={item} />
            <span className="text-[0.72rem] text-muted">
              得分{" "}
              <span className="font-mono text-[0.8rem] font-semibold text-ink">
                {item.awardedScore === null ? "—" : formatScore(item.awardedScore)}
              </span>
              <span className="font-mono"> / {formatScore(item.score)}</span>
            </span>
          </div>
        </header>

        <p className="mt-4 whitespace-pre-wrap break-words text-[0.92rem] font-medium leading-8 text-ink">
          {question.stem}
        </p>

        {isChoice && options.length > 0 ? (
          <ul className="mt-4 flex flex-col gap-2" aria-label="选项回顾">
            {options.map((option) => {
              const optionKey = option.key.toUpperCase();
              const isCorrectOption = correctKeySet.has(optionKey);
              const isSelectedOption = selectedKeySet.has(optionKey);
              return (
                <li
                  key={option.key}
                  className={cn(
                    "flex flex-wrap items-start gap-x-3 gap-y-2 rounded-[12px] border px-3.5 py-2.5",
                    isCorrectOption
                      ? "border-success/40 bg-success-wash"
                      : isSelectedOption
                        ? "border-clay/40 bg-clay-wash"
                        : "border-line bg-surface-raised",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 grid size-5 shrink-0 place-items-center rounded-[6px] border font-mono text-[0.64rem] font-semibold leading-none",
                      isCorrectOption
                        ? "border-success bg-success text-paper"
                        : isSelectedOption
                          ? "border-clay bg-clay text-paper"
                          : "border-line bg-paper text-ink-soft",
                    )}
                    aria-hidden="true"
                  >
                    {option.key}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[0.8rem] leading-6 text-ink">
                    {option.content}
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center gap-1.5 pl-8 sm:pl-0">
                    {isSelectedOption ? (
                      <span className="rounded-full bg-ink/10 px-2 py-0.5 text-[0.6rem] font-semibold text-ink-soft">
                        你的选择
                      </span>
                    ) : null}
                    {isCorrectOption ? (
                      <span className="rounded-full bg-success px-2 py-0.5 text-[0.6rem] font-semibold text-paper">
                        正确答案
                      </span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}

        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-[12px] border border-line bg-surface-raised px-3.5 py-3">
            <dt className="text-[0.66rem] font-semibold text-muted">你的答案</dt>
            <dd className="mt-1 whitespace-pre-wrap break-words text-[0.82rem] leading-6 text-ink">
              {selectedDisplay}
            </dd>
          </div>
          <div className="rounded-[12px] border border-success/30 bg-success-wash/60 px-3.5 py-3">
            <dt className="text-[0.66rem] font-semibold text-success">正确答案</dt>
            <dd className="mt-1 whitespace-pre-wrap break-words text-[0.82rem] leading-6 text-ink">
              {correctDisplay}
            </dd>
          </div>
        </dl>

        {question.explanation.trim() ? (
          <div className="mt-4 rounded-[14px] bg-paper px-4 py-3.5">
            <p className="font-mono text-[0.56rem] uppercase tracking-[0.14em] text-muted">解析 / EXPLANATION</p>
            <p className="mt-2 whitespace-pre-wrap break-words text-[0.8rem] leading-7 text-ink-soft">
              {question.explanation}
            </p>
          </div>
        ) : null}

        {question.type === "short_answer" && question.rubric.trim() ? (
          <div className="mt-3 rounded-[14px] bg-paper px-4 py-3.5">
            <p className="font-mono text-[0.56rem] uppercase tracking-[0.14em] text-muted">评分要点 / RUBRIC</p>
            <p className="mt-2 whitespace-pre-wrap break-words text-[0.8rem] leading-7 text-ink-soft">
              {question.rubric}
            </p>
          </div>
        ) : null}

        {item.needsManual ? (
          <GradeForm item={item} sessionId={sessionId} onRefreshReport={onRefreshReport} />
        ) : item.gradingComment.trim() ? (
          <div className="mt-4 rounded-[12px] border border-line bg-paper px-3.5 py-3">
            <p className="text-[0.66rem] font-semibold text-muted">评分备注</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-[0.8rem] leading-6 text-ink-soft">
              {item.gradingComment}
            </p>
          </div>
        ) : null}
      </article>
    </li>
  );
}

type BreakdownRow = {
  key: string;
  label: string;
  total: number;
  correct: number;
  score: number;
  maxScore: number;
};

function BreakdownTable({ title, rows }: { title: string; rows: BreakdownRow[] }) {
  return (
    <div className="paper-panel min-w-0 overflow-hidden rounded-[22px]">
      <div className="border-b border-line px-5 py-4">
        <h3 className="font-serif text-[1.1rem] font-semibold tracking-[-0.02em] text-ink">{title}</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[0.78rem]">
          <caption className="sr-only">{title}：各分类的题数、答对数量与得分</caption>
          <thead>
            <tr className="border-b border-line bg-paper/60 text-[0.66rem] text-muted">
              <th scope="col" className="px-5 py-2.5 font-semibold">分类</th>
              <th scope="col" className="px-2.5 py-2.5 text-right font-semibold">题数</th>
              <th scope="col" className="px-2.5 py-2.5 text-right font-semibold">答对</th>
              <th scope="col" className="px-5 py-2.5 text-right font-semibold">得分 / 满分</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-6 text-center text-[0.74rem] text-muted">
                  暂无分类统计。
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.key} className="border-b border-line last:border-0">
                  <th scope="row" className="break-words px-5 py-3 font-medium text-ink">
                    {row.label}
                  </th>
                  <td className="whitespace-nowrap px-2.5 py-3 text-right font-mono text-[0.72rem] text-ink-soft">
                    {row.total}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-3 text-right font-mono text-[0.72rem] text-ink-soft">
                    {row.correct}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-[0.72rem] text-ink">
                    <span className="font-semibold">{formatScore(row.score)}</span>
                    <span className="text-muted"> / {formatScore(row.maxScore)}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ExamReportPage() {
  const { sessionId = "" } = useParams<{ sessionId: string }>();
  return <ExamReportRunner key={sessionId} sessionId={sessionId} />;
}

function ExamReportRunner({ sessionId }: { sessionId: string }) {
  const [report, setReport] = useState<ExamReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadErrorCode, setLoadErrorCode] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshError, setRefreshError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    setLoadErrorCode("");
    setRefreshError("");
    getExamReport(sessionId)
      .then((loaded) => {
        if (cancelled) return;
        setReport(loaded);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setReport(null);
        setLoadError(examErrorMessage(error, "暂时无法加载成绩报告，请稍后再试。"));
        setLoadErrorCode(error instanceof ApiError ? error.code : "");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, reloadKey]);

  async function refreshReport(): Promise<boolean> {
    try {
      const next = await getExamReport(sessionId);
      setReport(next);
      setRefreshError("");
      return true;
    } catch (error) {
      setRefreshError(examErrorMessage(error, "报告暂时无法刷新，请稍后再试。"));
      return false;
    }
  }

  async function handleRefresh() {
    if (refreshing) return;
    setRefreshing(true);
    await refreshReport();
    setRefreshing(false);
  }

  if (loading) {
    return (
      <div className="page-enter">
        <BrandLoader label="正在整理成绩报告…" />
      </div>
    );
  }

  if (loadError || !report) {
    return (
      <div className="page-enter">
        <ExamErrorPanel
          title="成绩报告暂时打不开"
          message={loadError || "没有找到这场考试的成绩报告。"}
          onRetry={() => setReloadKey((key) => key + 1)}
        >
          {loadErrorCode === "EXAM_IN_PROGRESS" ? (
            <Link
              to={`/app/exams/sessions/${encodeURIComponent(sessionId)}`}
              className={buttonStyles({ variant: "primary", size: "sm" })}
            >
              继续考试
            </Link>
          ) : null}
          <Link to="/app/exams" className={buttonStyles({ variant: "secondary", size: "sm" })}>
            返回模拟考试
          </Link>
        </ExamErrorPanel>
      </div>
    );
  }

  const stats = report.stats;
  const typeRows: BreakdownRow[] = report.byType.map((row) => ({
    key: row.type,
    label: examTypeLabel(row.type as ExamQuestionType),
    total: row.total,
    correct: row.correct,
    score: row.score,
    maxScore: row.maxScore,
  }));
  const subjectRows: BreakdownRow[] = report.bySubject.map((row) => ({
    key: row.subject,
    label: row.subject,
    total: row.total,
    correct: row.correct,
    score: row.score,
    maxScore: row.maxScore,
  }));
  const percentValue = Number.isFinite(report.percent) ? Math.min(100, Math.max(0, report.percent)) : 0;

  const statCells: { label: string; value: number; tone: string }[] = [
    { label: "总题数", value: stats.total, tone: "text-ink" },
    { label: "答对", value: stats.correct, tone: "text-success" },
    { label: "答错", value: stats.wrong, tone: "text-clay" },
    { label: "未作答", value: stats.unanswered, tone: "text-ink" },
    { label: "待人工评分", value: stats.pendingManual, tone: "text-accent" },
  ];

  return (
    <div className="page-stack page-enter">
      <header className="border-b border-line pb-6">
        <Link
          to="/app/exams"
          className="inline-flex items-center gap-1.5 rounded-full text-[0.74rem] font-semibold text-muted transition hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          返回模拟考试
        </Link>
        <p className="mt-5 font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">EXAM REPORT / 成绩报告</p>
        <h1 className="mt-3 break-words text-balance font-serif text-[clamp(2rem,3.8vw,3.6rem)] font-semibold leading-[1.12] tracking-[-0.04em] text-ink">
          {report.title}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[0.74rem] text-muted">
          <span className="rounded-full border border-line px-2.5 py-1 text-[0.66rem] font-semibold text-ink-soft">
            {sessionStatusLabel(report.status)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock3 className="size-3.5" aria-hidden="true" />
            交卷时间 {formatExamDateTime(report.submittedAt)}
          </span>
          <span className="text-line-strong" aria-hidden="true">/</span>
          <span>时长 {report.durationMinutes} 分钟</span>
        </div>

        {report.autoSubmitted ? (
          <div
            role="status"
            className="mt-5 flex items-start gap-2.5 rounded-[14px] border border-accent/30 bg-clay-wash px-4 py-3 text-[0.78rem] leading-6 text-clay"
          >
            <Clock3 className="mt-1 size-4 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">本次考试为自动交卷。</span>
              考试时间结束时，系统按当时已保存的作答自动交卷并生成这份成绩；未及时保存的作答不会计入成绩。
            </p>
          </div>
        ) : null}
      </header>

      {refreshError ? (
        <ExamAlert tone="error">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{refreshError}</span>
            <Button variant="secondary" size="sm" onClick={() => void handleRefresh()} disabled={refreshing}>
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} aria-hidden="true" />
              {refreshing ? "刷新中…" : "重新加载报告"}
            </Button>
          </div>
        </ExamAlert>
      ) : null}

      <QuickNote />
      <section className="paper-panel overflow-hidden rounded-[26px]" aria-labelledby="exam-score-heading">
        <div className="grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <div className="relative overflow-hidden bg-primary p-6 text-on-primary sm:p-8">
            <span className="dot-grid pointer-events-none absolute inset-0 opacity-20" aria-hidden="true" />
            <span
              className="pointer-events-none absolute -bottom-16 -right-10 size-56 rounded-full border border-on-primary/15"
              aria-hidden="true"
            />
            <div className="relative">
              <p className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-on-primary/70">
                FINAL SCORE / 最终得分
              </p>
              <h2 id="exam-score-heading" className="sr-only">
                最终得分
              </h2>
              <p className="mt-4 flex flex-wrap items-baseline gap-x-2">
                <span className="font-serif text-[clamp(3.6rem,7vw,5.6rem)] font-semibold leading-[0.95] tracking-[-0.05em]">
                  {formatScore(report.finalScore)}
                </span>
                <span className="font-mono text-[0.92rem] text-on-primary/75">/ {formatScore(report.maxScore)} 分</span>
              </p>
              <p className="mt-4 text-[0.82rem] text-on-primary/85">
                得分率{" "}
                <span className="font-mono text-[1.05rem] font-semibold text-on-primary">
                  {formatPercent(report.percent)}%
                </span>
              </p>
              <div
                className="mt-3 h-2 w-full overflow-hidden rounded-full bg-on-primary/15"
                role="progressbar"
                aria-label="得分率"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percentValue}
              >
                <div className="h-full rounded-full bg-highlight" style={{ width: `${percentValue}%` }} />
              </div>
              <p className="mt-4 text-[0.72rem] leading-6 text-on-primary/75">
                {report.status === "partially_graded"
                  ? "还有简答题等待人工评分，评分后总分和得分率会自动更新。"
                  : "成绩已全部评定，逐题回顾就在下方。"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-px bg-line">
            <div className="bg-surface p-5 sm:p-6">
              <p className="text-[0.68rem] text-muted">客观题得分</p>
              <p className="mt-2 font-serif text-[1.9rem] font-semibold leading-none tracking-[-0.03em] text-ink">
                {formatScore(report.objectiveScore)}
                <span className="ml-1 font-sans text-[0.66rem] font-normal tracking-normal text-muted">分</span>
              </p>
            </div>
            <div className="bg-surface p-5 sm:p-6">
              <p className="text-[0.68rem] text-muted">主观题得分</p>
              <p className="mt-2 font-serif text-[1.9rem] font-semibold leading-none tracking-[-0.03em] text-ink">
                {formatScore(report.subjectiveScore)}
                <span className="ml-1 font-sans text-[0.66rem] font-normal tracking-normal text-muted">分</span>
              </p>
            </div>
            <div className="bg-surface p-5 sm:p-6">
              <p className="text-[0.68rem] text-muted">考试时长</p>
              <p className="mt-2 text-[0.92rem] font-semibold leading-7 text-ink">
                {report.durationMinutes} 分钟
              </p>
            </div>
            <div className="bg-surface p-5 sm:p-6">
              <p className="text-[0.68rem] text-muted">交卷时间</p>
              <p className="mt-2 text-[0.82rem] font-semibold leading-7 text-ink">
                {formatExamDateTime(report.submittedAt)}
              </p>
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-5">
          {statCells.map((cell) => (
            <div key={cell.label} className="bg-surface px-5 py-4">
              <dt className="text-[0.66rem] text-muted">{cell.label}</dt>
              <dd className={cn("mt-1.5 font-serif text-[1.6rem] font-semibold leading-none tracking-[-0.03em]", cell.tone)}>
                {cell.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="exam-breakdown-heading">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
          <div>
            <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">01 / BREAKDOWN</p>
            <h2 id="exam-breakdown-heading" className="mt-1.5 font-serif text-[1.4rem] font-semibold tracking-[-0.025em] text-ink">
              得分分布
            </h2>
          </div>
          <span className="text-[0.7rem] text-muted">按题型与科目统计</span>
        </div>
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
          <BreakdownTable title="按题型" rows={typeRows} />
          <BreakdownTable title="按科目" rows={subjectRows} />
        </div>
      </section>

      <section aria-labelledby="exam-review-heading">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
          <div>
            <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">02 / QUESTION REVIEW</p>
            <h2 id="exam-review-heading" className="mt-1.5 font-serif text-[1.4rem] font-semibold tracking-[-0.025em] text-ink">
              逐题回顾
            </h2>
          </div>
          <span className="text-[0.7rem] text-muted">
            共 {report.questions.length} 题
            {stats.pendingManual > 0 ? ` · ${stats.pendingManual} 题待人工评分` : ""}
          </span>
        </div>

        {report.questions.length === 0 ? (
          <div className="paper-panel mt-4 rounded-[24px] px-6 py-8 text-center text-[0.78rem] leading-7 text-muted">
            这场考试没有题目可供回顾。
          </div>
        ) : (
          <ol className="mt-4 flex flex-col gap-4">
            {report.questions.map((item) => (
              <ReviewCard key={item.itemId} item={item} sessionId={sessionId} onRefreshReport={refreshReport} />
            ))}
          </ol>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        <Link to="/app/exams" className={buttonStyles({ variant: "secondary", size: "md" })}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          返回模拟考试
        </Link>
        <p className="text-[0.7rem] leading-6 text-muted">成绩与统计来自你的真实作答，并已保存到账户。</p>
      </div>
    </div>
  );
}
