import {
  ArrowUpRight,
  BookX,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileCheck2,
  Flame,
  Info,
  Lightbulb,
  ListChecks,
  LoaderCircle,
  NotebookPen,
  RefreshCw,
  ShieldCheck,
  Target,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import {
  aiErrorMessage,
  getAiLearningAnalysis,
  type AiInsight,
  type AiLearningAnalysis,
} from "../../../lib/ai-api";
import { cn } from "../../../lib/cn";
import { formatDuration, formatUpdatedAt } from "../stats/stats-format";
import { formatOptionalPercent, safeActionPath } from "./ai-shared";

/* -------------------------------------------------------------------------- */
/* Metric cards                                                               */
/* -------------------------------------------------------------------------- */

type MetricCardModel = {
  key: string;
  icon: LucideIcon;
  tone: string;
  label: string;
  value: string;
  note: string;
};

function MetricCard({ icon: Icon, tone, label, value, note }: Omit<MetricCardModel, "key">) {
  return (
    <article className="paper-panel flex min-w-0 flex-col rounded-[20px] p-4 sm:p-5">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={cn("grid size-7 shrink-0 place-items-center rounded-full", tone)}
          aria-hidden="true"
        >
          <Icon className="size-3.5" />
        </span>
        <h4 className="min-w-0 break-words text-[0.7rem] font-semibold leading-5 text-muted">{label}</h4>
      </div>
      <p className="mt-3 break-words font-serif text-[clamp(1.2rem,1.7vw,1.5rem)] font-semibold leading-snug tracking-[-0.025em] text-ink tabular-nums">
        {value}
      </p>
      <p className="mt-1 break-words text-[0.68rem] leading-5 text-muted [overflow-wrap:anywhere]">
        {note}
      </p>
    </article>
  );
}

function buildMetricCards(analysis: AiLearningAnalysis): MetricCardModel[] {
  const metrics = analysis.metrics;
  const cards: MetricCardModel[] = [
    {
      key: "study",
      icon: Clock3,
      tone: "bg-primary text-on-primary",
      label: "学习时长",
      value: formatDuration(metrics.totalStudySeconds),
      note: `今日 ${formatDuration(metrics.todayStudySeconds)} · 近 ${analysis.rangeDays} 天合计`,
    },
    {
      key: "practice",
      icon: ListChecks,
      tone: "bg-success-wash text-success",
      label: "练习与正确率",
      value: `${metrics.practiceTotal} 次`,
      note: `正确率 ${formatOptionalPercent(metrics.accuracy)}`,
    },
    {
      key: "exam",
      icon: FileCheck2,
      tone: "bg-ink/[0.06] text-ink-soft",
      label: "模拟考试",
      value: `${metrics.examSubmitted} 场`,
      note: `平均分 ${formatOptionalPercent(metrics.averageExamPercent)}`,
    },
    {
      key: "wrong",
      icon: BookX,
      tone: "bg-clay-wash text-clay",
      label: "待复习错题",
      value: `${metrics.dueWrongCount} 道`,
      note: `已掌握 ${metrics.masteredWrongCount} 道`,
    },
    {
      key: "streak",
      icon: Flame,
      tone: "bg-highlight/15 text-accent",
      label: "连续学习",
      value: `${metrics.streakDays} 天`,
      note: "按真实学习记录连续计算",
    },
  ];

  if (metrics.dailyGoalMinutes > 0) {
    const goalSeconds = metrics.dailyGoalMinutes * 60;
    const goalPercent =
      goalSeconds > 0
        ? Math.min(100, Math.max(0, Math.round((metrics.todayStudySeconds / goalSeconds) * 100)))
        : 0;
    const goalAchieved = goalSeconds > 0 && metrics.todayStudySeconds >= goalSeconds;
    cards.push({
      key: "goal",
      icon: Target,
      tone: "bg-primary/10 text-primary",
      label: "今日目标",
      value: `${metrics.dailyGoalMinutes} 分钟`,
      note: goalAchieved
        ? "今日目标已达成"
        : `今日已学 ${formatDuration(metrics.todayStudySeconds)} · 已完成 ${goalPercent}%`,
    });
  }

  return cards;
}

/* -------------------------------------------------------------------------- */
/* Insight sections                                                           */
/* -------------------------------------------------------------------------- */

function InsightItem({ item, first }: { item: AiInsight; first: boolean }) {
  const actionPath = safeActionPath(item.actionPath);
  return (
    <li className={cn("min-w-0", !first && "border-t border-line pt-4")}>
      <h4 className="break-words text-[0.82rem] font-semibold leading-6 text-ink [overflow-wrap:anywhere]">
        {item.title}
      </h4>
      <p className="mt-1 break-words text-[0.76rem] leading-6 text-muted [overflow-wrap:anywhere]">
        {item.detail}
      </p>
      {actionPath ? (
        <Link
          to={actionPath}
          className="mt-1 inline-flex min-h-10 max-w-full items-center gap-1 text-[0.76rem] font-semibold text-accent underline decoration-line-strong underline-offset-4 transition-colors hover:text-accent-strong"
        >
          去查看
          <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
        </Link>
      ) : null}
    </li>
  );
}

type SectionModel = {
  key: "strengths" | "needsAttention" | "studyHabits";
  title: string;
  emptyText: string;
  icon: LucideIcon;
  tone: string;
};

const SECTIONS: SectionModel[] = [
  {
    key: "strengths",
    title: "优势",
    emptyText: "暂时还没有识别到稳定的优势。继续积累真实的练习与学习记录，这里会出现值得保持的做法。",
    icon: CheckCircle2,
    tone: "bg-success-wash text-success",
  },
  {
    key: "needsAttention",
    title: "需要关注",
    emptyText: "目前没有需要特别关注的事项，按自己的节奏继续学习即可。",
    icon: CircleAlert,
    tone: "bg-clay-wash text-clay",
  },
  {
    key: "studyHabits",
    title: "学习习惯",
    emptyText: "完成更多学习计时、练习或考试后，这里会出现你的学习习惯观察。",
    icon: Lightbulb,
    tone: "bg-highlight/15 text-accent",
  },
];

function InsightSection({ section, items }: { section: SectionModel; items: AiInsight[] }) {
  const Icon = section.icon;
  const headingId = `ai-analysis-${section.key}-heading`;
  return (
    <section
      aria-labelledby={headingId}
      className="paper-panel flex min-w-0 flex-col rounded-[22px] p-5"
      data-testid={`ai-analysis-${section.key}`}
    >
      <header className="flex min-w-0 items-center gap-2.5">
        <span
          className={cn("grid size-8 shrink-0 place-items-center rounded-full", section.tone)}
          aria-hidden="true"
        >
          <Icon className="size-4" />
        </span>
        <h3
          id={headingId}
          className="min-w-0 font-serif text-[1.15rem] font-semibold tracking-[-0.02em] text-ink"
        >
          {section.title}
        </h3>
        <span className="ml-auto rounded-full border border-line px-2 py-0.5 text-[0.62rem] font-semibold tabular-nums text-muted">
          {items.length}
        </span>
      </header>

      {items.length === 0 ? (
        <p className="mt-4 rounded-[14px] border border-dashed border-line px-3.5 py-4 text-[0.74rem] leading-6 text-muted">
          {section.emptyText}
        </p>
      ) : (
        <ul className="mt-4 flex list-none flex-col gap-4 p-0">
          {items.map((item, index) => (
            <InsightItem key={`${item.title}-${index}`} item={item} first={index === 0} />
          ))}
        </ul>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Loading / error                                                            */
/* -------------------------------------------------------------------------- */

function AnalysisLoading() {
  return (
    <div
      className="paper-panel mt-4 flex flex-col items-center justify-center gap-3 rounded-[24px] px-5 py-16 text-center"
      role="status"
      aria-live="polite"
      data-testid="ai-analysis-loading"
    >
      <LoaderCircle className="size-5 animate-spin text-accent" aria-hidden="true" />
      <p className="text-[0.8rem] leading-6 text-muted">正在读取真实学习记录并整理规则分析…</p>
    </div>
  );
}

function AnalysisError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      className="paper-panel mt-4 rounded-[24px] px-5 py-12 text-center sm:px-8"
      role="alert"
      data-testid="ai-analysis-error"
    >
      <span className="mx-auto grid size-11 place-items-center rounded-full border border-clay/30 bg-clay-wash text-clay">
        <CircleAlert className="size-5" aria-hidden="true" />
      </span>
      <h3 className="mt-3 font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink">
        学习分析没有加载成功
      </h3>
      <p className="mx-auto mt-2 max-w-md break-words text-[0.78rem] leading-7 text-muted [overflow-wrap:anywhere]">
        {message}
      </p>
      <Button variant="secondary" size="md" className="mt-4" onClick={onRetry}>
        <RefreshCw className="size-3.5" aria-hidden="true" />
        重新加载
      </Button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Panel                                                                      */
/* -------------------------------------------------------------------------- */

export function LearningAnalysisPanel({ active }: { active: boolean }) {
  const [analysis, setAnalysis] = useState<AiLearningAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    getAiLearningAnalysis()
      .then((data) => {
        if (!cancelled) setAnalysis(data);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(aiErrorMessage(cause, "学习分析暂时没有加载出来，请稍后重试。"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active, reloadKey]);

  return (
    <section
      aria-labelledby="ai-analysis-heading"
      className="min-w-0"
      data-testid="ai-learning-analysis"
    >
      <div className="flex min-w-0 flex-col gap-4 border-b border-line pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">
            RULE-BASED REVIEW / 学习分析
          </p>
          <h2
            id="ai-analysis-heading"
            className="mt-1.5 font-serif text-[1.5rem] font-semibold tracking-[-0.025em] text-ink"
          >
            近期学习分析
          </h2>
          <p className="mt-1 text-[0.74rem] leading-6 text-muted">
            从真实记录中整理出的观察与下一步建议，随学习记录更新。
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
          {analysis ? (
            <p className="text-[0.68rem] leading-5 text-muted">
              近 {analysis.rangeDays} 天 · 更新于 {formatUpdatedAt(analysis.generatedAt, analysis.timezone)}
            </p>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={loading || !active}
            aria-label="刷新学习分析"
          >
            {loading ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-3.5" aria-hidden="true" />
            )}
            {loading ? "正在分析…" : "刷新分析"}
          </Button>
        </div>
      </div>

      <p className="mt-4 flex min-w-0 items-start gap-2.5 rounded-[14px] border border-line bg-paper px-4 py-3 text-[0.74rem] leading-6 text-ink-soft">
        <ShieldCheck className="mt-1 size-4 shrink-0 text-success" aria-hidden="true" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="font-semibold text-ink">规则分析，基于真实记录，不代表 AI 判断。</span>
          <span className="text-muted">
            {" "}
            结论由固定规则根据学习计时、练习、考试与错题记录生成，不受 AI 模型是否配置影响。
          </span>
        </span>
      </p>

      {loading && !analysis ? (
        <AnalysisLoading />
      ) : error && !analysis ? (
        <AnalysisError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : analysis ? (
        <>
          {error ? (
            <div
              role="alert"
              className="mt-4 flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[14px] border border-clay/30 bg-clay-wash px-4 py-3 text-[0.76rem] leading-6 text-clay"
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">
                刷新学习分析失败：{error} 下面显示的是上一次的结果。
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setReloadKey((key) => key + 1)}
                disabled={loading}
              >
                重试
              </Button>
            </div>
          ) : null}

          {!analysis.hasEnoughData ? (
            <div
              className="mt-4 flex min-w-0 items-start gap-3 rounded-[18px] border border-dashed border-line-strong bg-paper px-4 py-4 sm:px-5"
              role="status"
              data-testid="ai-analysis-empty"
            >
              <span
                className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-accent"
                aria-hidden="true"
              >
                <NotebookPen className="size-4" />
              </span>
              <div className="min-w-0">
                <h3 className="font-serif text-[1.1rem] font-semibold tracking-[-0.02em] text-ink">
                  数据还不够
                </h3>
                <p className="mt-1 text-[0.76rem] leading-6 text-muted">
                  暂时还看不出稳定的学习模式。完成一次学习计时、练习或模拟考试后，分析会更有依据。下面的指标与提醒仍然来自你的真实记录。
                </p>
              </div>
            </div>
          ) : null}

          <section aria-labelledby="ai-analysis-metrics-heading" className="mt-5 min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3
                id="ai-analysis-metrics-heading"
                className="font-serif text-[1.15rem] font-semibold tracking-[-0.02em] text-ink"
              >
                关键指标
              </h3>
              <p className="text-[0.68rem] leading-5 text-muted">
                近 {analysis.rangeDays} 天 · 全部来自真实记录
              </p>
            </div>
            <div className="mt-3 grid min-w-0 grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              {buildMetricCards(analysis).map(({ key, ...card }) => (
                <MetricCard key={key} {...card} />
              ))}
            </div>
          </section>

          <div className="mt-5 grid min-w-0 gap-4 lg:grid-cols-3">
            {SECTIONS.map((section) => (
              <InsightSection key={section.key} section={section} items={analysis[section.key]} />
            ))}
          </div>

          <p className="mt-4 flex min-w-0 items-start gap-2 text-[0.68rem] leading-6 text-muted">
            <Info className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              按 {analysis.timezone} 时区统计；分析只读取已保存的计时、练习、考试与错题记录，不会修改任何学习数据。
            </span>
          </p>
        </>
      ) : null}
    </section>
  );
}
