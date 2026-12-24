import {
  ArrowUpRight,
  BookX,
  CircleAlert,
  Clock3,
  FileCheck2,
  Flame,
  Info,
  ListChecks,
  LoaderCircle,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useDocumentTitle } from "../../../app/useDocumentTitle";
import { Button } from "../../../components/ui/Button";
import { cn } from "../../../lib/cn";
import {
  STATS_PERIODS,
  getStatsOverview,
  type StatsOverview,
  type StatsPeriod,
  type StatsSummary,
} from "../../../lib/stats-api";
import { ReviewSuggestions } from "./ReviewSuggestions";
import { DailyStudyChart, QuestionTypeAccuracy, SubjectBreakdown } from "./StatsCharts";
import {
  formatDuration,
  formatDurationSegments,
  formatPercent,
  formatUpdatedAt,
  statsErrorMessage,
} from "./stats-format";

/* -------------------------------------------------------------------------- */
/* Shared card pieces                                                         */
/* -------------------------------------------------------------------------- */

function CardHeading({
  icon: Icon,
  iconClass,
  children,
}: {
  icon: LucideIcon;
  iconClass: string;
  children: ReactNode;
}) {
  return (
    <h3 className="flex items-center gap-2.5 text-[0.82rem] font-semibold leading-6 text-ink">
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", iconClass)} aria-hidden="true">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 break-words">{children}</span>
    </h3>
  );
}

function StatBlock({
  label,
  value,
  unit,
  muted = false,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  muted?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.66rem] leading-5 text-muted">{label}</dt>
      <dd
        className={cn(
          "mt-1 break-words",
          muted
            ? "font-sans text-[0.98rem] font-medium leading-7 text-muted"
            : "font-serif text-[clamp(1.45rem,1.8vw,1.85rem)] font-semibold leading-tight tracking-[-0.03em] text-ink tabular-nums",
        )}
      >
        {value}
        {unit && !muted ? (
          <span className="ml-1 font-sans text-[0.72rem] font-medium tracking-normal text-muted">{unit}</span>
        ) : null}
      </dd>
    </div>
  );
}

const CARD_CLASS = "paper-panel flex min-w-0 flex-col rounded-[24px] p-5 sm:p-6";
const CARD_FOOTER_CLASS = "mt-3 border-t border-line pt-3 text-[0.68rem] leading-5 text-muted";

/* -------------------------------------------------------------------------- */
/* Summary cards                                                              */
/* -------------------------------------------------------------------------- */

function StudyTimeCard({ summary, className }: { summary: StatsSummary; className?: string }) {
  const segments = formatDurationSegments(summary.todayStudySeconds);
  const goalMinutes = Math.max(0, summary.dailyGoalMinutes);
  const goalSeconds = goalMinutes * 60;
  const goalPercent =
    goalSeconds > 0 ? Math.min(100, Math.max(0, Math.round((summary.todayStudySeconds / goalSeconds) * 100))) : 0;
  const goalAchieved = goalSeconds > 0 && summary.todayStudySeconds >= goalSeconds;

  return (
    <article
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-[24px] border border-primary bg-primary p-5 text-on-primary sm:p-6",
        className,
      )}
      data-testid="stats-study-time"
    >
      <span aria-hidden="true" className="dot-grid pointer-events-none absolute inset-0 opacity-50" />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full border border-on-primary/10"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 -top-8 size-32 rounded-full border border-on-primary/10"
      />

      <div className="relative flex flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-2 text-[0.82rem] font-semibold tracking-[0.02em]">
            <Clock3 className="size-4" aria-hidden="true" />
            今日学习时长
          </h3>
          <span className="rounded-full border border-on-primary/25 px-2.5 py-1 font-mono text-[0.56rem] uppercase tracking-[0.16em] text-on-primary/80">
            TODAY
          </span>
        </header>

        <p className="mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-1.5">
          {segments.map((segment, index) => (
            <span key={segment.unit} className="inline-flex items-baseline gap-1.5">
              <span
                className={cn(
                  "font-serif font-semibold leading-none tracking-[-0.04em] tabular-nums",
                  index === 0 ? "text-[clamp(2.65rem,5vw,3.9rem)]" : "text-[clamp(1.55rem,2.6vw,2.1rem)]",
                )}
              >
                {segment.value}
              </span>
              <span className={cn("font-medium", index === 0 ? "text-[0.82rem]" : "text-[0.72rem]")}>
                {segment.unit}
              </span>
            </span>
          ))}
        </p>
        <p className="mt-2.5 text-[0.7rem] leading-6 text-on-primary/80">只计入今天已经结束的学习计时。</p>

        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-on-primary/20 pt-4">
          <div className="min-w-0">
            <dt className="text-[0.66rem] leading-5 text-on-primary/80" title="按最近 7 天滚动合计">
              本周学习时长
            </dt>
            <dd className="mt-1 break-words text-[0.98rem] font-semibold leading-7 tabular-nums">
              {formatDuration(summary.weekStudySeconds)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[0.66rem] leading-5 text-on-primary/80">累计学习时长</dt>
            <dd className="mt-1 break-words text-[0.98rem] font-semibold leading-7 tabular-nums">
              {formatDuration(summary.totalStudySeconds)}
            </dd>
          </div>
        </dl>

        {goalSeconds > 0 ? (
          <div className="mt-auto pt-5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[0.68rem] leading-5">
              <span className="text-on-primary/80">每日目标 {goalMinutes} 分钟</span>
              <span className="font-semibold tabular-nums">
                {goalAchieved ? "今日已达成" : `已完成 ${goalPercent}%`}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="今日学习目标进度"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={goalPercent}
              aria-valuetext={goalAchieved ? "今日目标已达成" : `已完成 ${goalPercent}%`}
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-on-primary/15"
            >
              <span className="block h-full rounded-full bg-highlight" style={{ width: `${goalPercent}%` }} />
            </div>
          </div>
        ) : null}
      </div>
    </article>
  );
}

function PracticeCard({ summary }: { summary: StatsSummary }) {
  const accuracyMissing = summary.accuracy === null;
  const todayNote =
    summary.todayPracticeCount > 0
      ? `今日练习 ${summary.todayPracticeCount} 次，正确率 ${formatPercent(summary.todayAccuracy)}`
      : "今日还没有练习记录";

  return (
    <article className={CARD_CLASS} data-testid="stats-practice">
      <CardHeading icon={ListChecks} iconClass="bg-success-wash text-success">
        练习与正确率
      </CardHeading>
      <dl className="mt-4 grid flex-1 grid-cols-2 gap-x-4 gap-y-2">
        <StatBlock label="累计练习次数" value={summary.practiceTotal} unit="次" />
        <StatBlock
          label="累计正确率"
          value={accuracyMissing ? "暂无记录" : formatPercent(summary.accuracy)}
          muted={accuracyMissing}
        />
      </dl>
      <p className={CARD_FOOTER_CLASS}>
        累计答对 {summary.practiceCorrect} 题 · {todayNote}
      </p>
    </article>
  );
}

function ExamCard({ summary }: { summary: StatsSummary }) {
  const averageMissing = summary.averageExamPercent === null;

  return (
    <article className={CARD_CLASS} data-testid="stats-exams">
      <CardHeading icon={FileCheck2} iconClass="bg-ink/[0.06] text-ink-soft">
        模拟考试
      </CardHeading>
      <dl className="mt-4 grid flex-1 grid-cols-2 gap-x-4 gap-y-2">
        <StatBlock label="考试次数" value={summary.examSubmitted} unit="次" />
        <StatBlock
          label="已评分平均分"
          value={averageMissing ? "暂无" : formatPercent(summary.averageExamPercent)}
          muted={averageMissing}
        />
      </dl>
      <p className={CARD_FOOTER_CLASS}>已评分 {summary.gradedExamCount} 次 · 平均分按得分率计算</p>
    </article>
  );
}

function StreakCard({ summary }: { summary: StatsSummary }) {
  return (
    <article className={CARD_CLASS} data-testid="stats-streak">
      <CardHeading icon={Flame} iconClass="bg-highlight/15 text-accent">
        连续学习天数
      </CardHeading>
      <div className="mt-4 flex flex-1 flex-wrap items-baseline gap-x-1.5">
        <p className="font-serif text-[clamp(2.3rem,3vw,2.75rem)] font-semibold leading-none tracking-[-0.04em] tabular-nums text-ink">
          {summary.streakDays}
        </p>
        <span className="text-[0.74rem] font-medium text-muted">天</span>
      </div>
      <p className={CARD_FOOTER_CLASS}>
        {summary.streakDays > 0
          ? "按学习计时、练习与考试记录连续计算。"
          : "今天还没有学习记录，完成一次学习即可开始累计。"}
      </p>
    </article>
  );
}

function WrongCard({ summary }: { summary: StatsSummary }) {
  return (
    <article className={CARD_CLASS} data-testid="stats-wrong">
      <CardHeading icon={BookX} iconClass="bg-clay-wash text-clay">
        错题复习
      </CardHeading>
      <dl className="mt-4 grid flex-1 grid-cols-2 gap-x-4 gap-y-2">
        <StatBlock label="错题待复习" value={summary.dueWrongCount} unit="道" />
        <StatBlock label="已掌握" value={summary.masteredWrongCount} unit="道" />
      </dl>
      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-3 text-[0.68rem] leading-5 text-muted">
        <span>错题本共 {summary.wrongCount} 道</span>
        <span aria-hidden="true" className="text-line-strong">
          ·
        </span>
        <Link
          to="/app/wrong-book"
          className="inline-flex min-h-10 items-center gap-0.5 font-semibold text-accent underline decoration-line-strong underline-offset-4 transition-colors hover:text-accent-strong"
        >
          打开错题本
          <ArrowUpRight className="size-3" aria-hidden="true" />
        </Link>
      </p>
    </article>
  );
}

function SummaryCards({ overview }: { overview: StatsOverview }) {
  const { summary, days } = overview;
  return (
    <section aria-labelledby="stats-summary-heading" data-testid="stats-summary" className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1.5 border-b border-line pb-3">
        <div className="min-w-0">
          <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">
            AT A GLANCE / 概览
          </p>
          <h2
            id="stats-summary-heading"
            className="mt-1.5 font-serif text-[1.4rem] font-semibold tracking-[-0.025em] text-ink"
          >
            学习概览
          </h2>
        </div>
        <p className="text-[0.7rem] leading-6 text-muted">近 {days} 天 · 来自计时、练习、考试与错题记录</p>
      </div>

      <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-12">
        <StudyTimeCard summary={summary} className="xl:col-span-5" />
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:col-span-7">
          <PracticeCard summary={summary} />
          <ExamCard summary={summary} />
          <StreakCard summary={summary} />
          <WrongCard summary={summary} />
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Loading / error panels                                                     */
/* -------------------------------------------------------------------------- */

function OverviewLoading({ days }: { days: StatsPeriod }) {
  return (
    <div
      className="paper-panel flex flex-col items-center justify-center gap-3 rounded-[24px] px-5 py-16 text-center"
      role="status"
      aria-live="polite"
      data-testid="stats-loading"
    >
      <LoaderCircle className="size-5 animate-spin text-accent" aria-hidden="true" />
      <p className="text-[0.8rem] leading-6 text-muted">正在汇总近 {days} 天的学习记录…</p>
    </div>
  );
}

function OverviewError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      className="paper-panel rounded-[24px] px-5 py-12 text-center sm:px-8"
      role="alert"
      data-testid="stats-error"
    >
      <span className="mx-auto grid size-11 place-items-center rounded-full border border-clay/30 bg-clay-wash text-clay">
        <CircleAlert className="size-5" aria-hidden="true" />
      </span>
      <h2 className="mt-3 font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink">
        学习统计没有加载成功
      </h2>
      <p className="mx-auto mt-2 max-w-md break-words text-[0.78rem] leading-7 text-muted">{message}</p>
      <Button variant="secondary" size="md" className="mt-4" onClick={onRetry} data-testid="stats-retry">
        <RefreshCw className="size-3.5" aria-hidden="true" />
        重新加载
      </Button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

export function StatsPage() {
  useDocumentTitle("学习统计");

  const [period, setPeriod] = useState<StatsPeriod>(14);
  const [overview, setOverview] = useState<StatsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    getStatsOverview(period)
      .then((data) => {
        if (!cancelled) setOverview(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setOverview(null);
          setLoadError(statsErrorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period, reloadKey]);

  const metaText = loading
    ? `正在汇总近 ${period} 天的记录…`
    : overview
      ? `近 ${overview.days} 天 · 更新于 ${formatUpdatedAt(overview.generatedAt, overview.timezone)}`
      : "学习统计暂时不可用";

  return (
    <div className="page-stack page-enter" data-testid="stats-page">
      <header className="flex flex-col gap-6 border-b border-line pb-7 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
        <div className="min-w-0">
          <p className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">
            EVIDENCE OF PROGRESS / 学习统计
          </p>
          <h1 className="mt-3 max-w-3xl text-balance font-serif text-[clamp(2.05rem,3.8vw,3.6rem)] font-semibold leading-[1.15] tracking-[-0.04em] text-ink">
            学习统计
            <span aria-hidden="true" className="text-accent">
              。
            </span>
          </h1>
          <p className="mt-3 max-w-2xl text-[0.82rem] leading-7 text-muted">
            只从真实的练习、考试与学习记录出发。看看时间花在了哪里，哪些地方值得再看一眼。
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-start gap-2.5 lg:items-end">
          <div
            role="group"
            aria-label="统计时间范围"
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-surface p-1"
            data-testid="stats-period-switch"
          >
            {STATS_PERIODS.map((value) => {
              const active = period === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  aria-label={`近 ${value} 天`}
                  onClick={() => setPeriod(value)}
                  data-testid={`stats-period-${value}`}
                  className={cn(
                    "h-9 rounded-full px-3 text-[0.78rem] font-semibold tabular-nums transition-colors duration-200 sm:px-4",
                    active
                      ? "bg-primary text-on-primary"
                      : "text-ink-soft hover:bg-ink/[0.06] hover:text-ink",
                  )}
                >
                  {value} 天
                </button>
              );
            })}
          </div>
          <p className="min-h-5 text-[0.68rem] leading-5 text-muted" data-testid="stats-meta">
            {metaText}
          </p>
        </div>
      </header>

      {loading ? (
        <OverviewLoading days={period} />
      ) : loadError ? (
        <OverviewError message={loadError} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : overview ? (
        <>
          <SummaryCards overview={overview} />
          <div className="grid min-w-0 gap-4 xl:grid-cols-12">
            <DailyStudyChart daily={overview.daily} days={overview.days} className="xl:col-span-8" />
            <QuestionTypeAccuracy rows={overview.questionTypes} className="xl:col-span-4" />
          </div>
          <SubjectBreakdown subjects={overview.subjects} />
        </>
      ) : (
        <OverviewError
          message="学习统计暂时没有加载出来，请稍后重试。"
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      )}

      <ReviewSuggestions />

      {overview && !loading && !loadError ? (
        <p className="flex items-start gap-2 rounded-[14px] border border-line bg-paper px-4 py-3 text-[0.72rem] leading-6 text-muted">
          <Info className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">
            统计按 {overview.timezone} 时区的自然日汇总；“本周学习时长”为最近 7 天的滚动合计，学习时长只计入已结束的计时记录。
          </span>
        </p>
      ) : null}
    </div>
  );
}
