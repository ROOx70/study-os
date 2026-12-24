import { BookOpen, ChartColumn } from "lucide-react";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { buttonStyles } from "../../../components/ui/Button";
import { cn } from "../../../lib/cn";
import type { StatsDailyPoint, StatsQuestionTypeRow, StatsSubjectRow } from "../../../lib/stats-api";
import {
  buildDailyAxis,
  buildDailyTickIndices,
  clampPercent,
  dailyTotals,
  formatAxisTick,
  formatDayTick,
  formatDayWithWeekday,
  formatDuration,
  formatPercent,
  questionTypeLabel,
  subjectToneClass,
} from "./stats-format";

/* -------------------------------------------------------------------------- */
/* Daily study time                                                           */
/* -------------------------------------------------------------------------- */

type DailyStudyChartProps = {
  daily: StatsDailyPoint[];
  days: number;
  className?: string;
};

export function DailyStudyChart({ daily, days, className }: DailyStudyChartProps) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const barRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const totals = useMemo(() => dailyTotals(daily), [daily]);
  const axis = useMemo(
    () => buildDailyAxis(daily.reduce((max, day) => Math.max(max, day.studySeconds), 0)),
    [daily],
  );
  const tickIndices = useMemo(() => buildDailyTickIndices(daily.length), [daily.length]);

  const locatedIndex = selectedDate ? daily.findIndex((day) => day.date === selectedDate) : -1;
  const activeIndex = daily.length === 0 ? -1 : locatedIndex >= 0 ? locatedIndex : daily.length - 1;
  const activeDay: StatsDailyPoint | undefined = activeIndex >= 0 ? daily[activeIndex] : undefined;

  function moveSelection(index: number) {
    const clamped = Math.max(0, Math.min(daily.length - 1, index));
    const day = daily[clamped];
    if (!day) return;
    setSelectedDate(day.date);
    barRefs.current[clamped]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      moveSelection(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveSelection(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveSelection(0);
    } else if (event.key === "End") {
      event.preventDefault();
      moveSelection(daily.length - 1);
    }
  }

  return (
    <figure
      className={cn("paper-panel flex min-w-0 flex-col rounded-[24px] p-4 sm:p-6", className)}
      aria-labelledby="stats-daily-heading"
      data-testid="stats-daily-chart"
    >
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
        <div className="min-w-0">
          <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">
            DAILY RHYTHM / 每日节奏
          </p>
          <h2
            id="stats-daily-heading"
            className="mt-1.5 font-serif text-[1.35rem] font-semibold leading-snug tracking-[-0.025em] text-ink"
          >
            每日学习时长
          </h2>
        </div>
        <p className="text-[0.7rem] leading-6 text-muted">
          近 {days} 天 · 合计{" "}
          <span className="font-semibold tabular-nums text-ink">{formatDuration(totals.studySeconds)}</span>
          {" · "}练习 <span className="font-semibold tabular-nums text-ink">{totals.practiceCount}</span> 次
        </p>
      </header>

      <p id="stats-daily-chart-hint" className="mt-2 text-[0.68rem] leading-6 text-muted">
        柱高表示当天的学习时长，橙色为当前查看的一天。悬停、点按柱形，或聚焦后用左右方向键，可查看当天的练习与考试次数。
      </p>

      {daily.length === 0 ? (
        <div className="mt-5 flex min-h-48 items-center justify-center rounded-[18px] border border-dashed border-line-strong px-4 py-8 text-center">
          <p className="text-[0.76rem] leading-6 text-muted">这段时间还没有每日学习记录。</p>
        </div>
      ) : (
        <>
          <div className="relative mt-5 flex flex-1 flex-col">
            <div className="relative min-h-48 flex-1 sm:min-h-56">
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                {axis.ticks.map((tick) => (
                  <div
                    key={tick}
                    className="absolute inset-x-0 flex translate-y-1/2 items-center"
                    style={{ bottom: `${(tick / axis.maxSeconds) * 100}%` }}
                  >
                    <span className="w-11 shrink-0 pr-2 text-right font-mono text-[0.56rem] leading-none tabular-nums text-muted sm:w-12">
                      {formatAxisTick(tick)}
                    </span>
                    <span className={cn("h-px flex-1", tick === 0 ? "bg-line-strong" : "bg-line")} />
                  </div>
                ))}
              </div>

              <div
                role="group"
                aria-label="每日学习时长柱状图"
                aria-describedby="stats-daily-chart-hint"
                className={cn(
                  "relative ml-11 flex h-full items-end sm:ml-12",
                  daily.length > 31 ? "gap-px" : "gap-1 sm:gap-1.5",
                )}
              >
                {daily.map((day, index) => {
                  const heightPercent =
                    axis.maxSeconds > 0
                      ? Math.min(100, (Math.max(0, day.studySeconds) / axis.maxSeconds) * 100)
                      : 0;
                  const active = index === activeIndex;
                  const label = `${formatDayWithWeekday(day.date)}：学习 ${formatDuration(day.studySeconds)}，练习 ${day.practiceCount} 次，考试 ${day.examCount} 次`;
                  return (
                    <button
                      key={day.date}
                      ref={(node) => {
                        barRefs.current[index] = node;
                      }}
                      type="button"
                      title={label}
                      aria-label={label}
                      aria-pressed={active}
                      tabIndex={active ? 0 : -1}
                      onClick={() => setSelectedDate(day.date)}
                      onFocus={() => setSelectedDate(day.date)}
                      onMouseEnter={() => setSelectedDate(day.date)}
                      onKeyDown={(event) => handleKeyDown(event, index)}
                      className="group relative flex h-full min-w-0 flex-1 cursor-pointer items-end justify-center rounded-t-[6px] focus-visible:outline-none"
                      data-testid={`stats-day-${day.date}`}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "pointer-events-none absolute inset-0 rounded-[6px] transition-colors group-hover:bg-ink/[0.04] group-focus-visible:bg-ink/[0.05]",
                          active && "bg-ink/[0.035]",
                        )}
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-[6px] group-focus-visible:shadow-[inset_0_0_0_2px_var(--focus)]"
                      />
                      <span
                        aria-hidden="true"
                        style={{ height: `${heightPercent}%` }}
                        className={cn(
                          "pointer-events-none relative block min-h-[2px] w-full max-w-[2.5rem] rounded-t-[4px] transition-colors duration-200",
                          day.studySeconds > 0
                            ? active
                              ? "bg-accent"
                              : "bg-primary/80 group-hover:bg-primary"
                            : "bg-line-strong/70",
                        )}
                      />
                    </button>
                  );
                })}

                {totals.studySeconds === 0 ? (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-2">
                    <p className="rounded-full border border-dashed border-line-strong bg-surface/95 px-3 py-1.5 text-center text-[0.72rem] leading-6 text-muted">
                      这段时间还没有学习计时记录
                    </p>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="relative ml-11 mt-2 h-4 shrink-0 sm:ml-12" aria-hidden="true">
              {tickIndices.map((index) => {
                const day = daily[index];
                if (!day) return null;
                return (
                  <span
                    key={day.date}
                    className="absolute top-0 -translate-x-1/2 whitespace-nowrap font-mono text-[0.58rem] leading-4 tabular-nums text-muted"
                    style={{ left: `${((index + 0.5) / daily.length) * 100}%` }}
                  >
                    {formatDayTick(day.date)}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-[14px] border border-line bg-paper px-3.5 py-2.5 text-[0.72rem] leading-6">
            {activeDay ? (
              <>
                <span className="font-semibold text-ink">
                  {formatDayWithWeekday(activeDay.date)}
                  {activeIndex === daily.length - 1 ? " · 今天" : ""}
                </span>
                <span className="text-muted">
                  学习{" "}
                  <span className="font-semibold tabular-nums text-ink">
                    {formatDuration(activeDay.studySeconds)}
                  </span>
                </span>
                <span className="text-muted">
                  练习 <span className="font-semibold tabular-nums text-ink">{activeDay.practiceCount}</span> 次
                </span>
                <span className="text-muted">
                  考试 <span className="font-semibold tabular-nums text-ink">{activeDay.examCount}</span> 次
                </span>
              </>
            ) : (
              <span className="text-muted">暂无每日记录</span>
            )}
          </div>
        </>
      )}
    </figure>
  );
}

/* -------------------------------------------------------------------------- */
/* Question type accuracy                                                     */
/* -------------------------------------------------------------------------- */

type QuestionTypeAccuracyProps = {
  rows: StatsQuestionTypeRow[];
  className?: string;
};

export function QuestionTypeAccuracy({ rows, className }: QuestionTypeAccuracyProps) {
  const sorted = useMemo(
    () =>
      [...rows].sort(
        (a, b) => b.total - a.total || questionTypeLabel(a.type).localeCompare(questionTypeLabel(b.type), "zh-CN"),
      ),
    [rows],
  );
  const totalAttempts = rows.reduce((sum, row) => sum + row.total, 0);

  return (
    <section
      className={cn("paper-panel flex min-w-0 flex-col rounded-[24px] p-4 sm:p-6", className)}
      aria-labelledby="stats-types-heading"
      data-testid="stats-question-types"
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">
            BY QUESTION TYPE / 题型
          </p>
          <h2
            id="stats-types-heading"
            className="mt-1.5 font-serif text-[1.35rem] font-semibold leading-snug tracking-[-0.025em] text-ink"
          >
            题型正确率
          </h2>
        </div>
        {rows.length > 0 ? (
          <p className="text-[0.68rem] leading-6 text-muted">共 {totalAttempts} 次作答</p>
        ) : null}
      </header>

      {sorted.length === 0 ? (
        <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-[18px] border border-dashed border-line-strong px-4 py-8 text-center">
          <span
            className="grid size-11 place-items-center rounded-full border border-line bg-paper text-ink-soft"
            aria-hidden="true"
          >
            <ChartColumn className="size-5" strokeWidth={1.6} />
          </span>
          <h3 className="mt-3 font-serif text-[1.1rem] font-semibold tracking-[-0.02em] text-ink">
            还没有练习记录
          </h3>
          <p className="mt-1.5 max-w-xs text-[0.74rem] leading-6 text-muted">
            完成一组练习后，这里会按题型显示正确率和样本量。
          </p>
          <Link
            to="/app/practice"
            className={buttonStyles({ variant: "secondary", size: "sm", className: "mt-4" })}
          >
            去练习
          </Link>
        </div>
      ) : (
        <>
          <ul className="mt-4 flex flex-1 flex-col divide-y divide-line">
            {sorted.map((row) => {
              const label = questionTypeLabel(row.type);
              const percent = row.accuracy === null ? null : clampPercent(row.accuracy);
              return (
                <li key={row.type} className="py-3.5 first:pt-0.5 last:pb-0.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 break-words text-[0.82rem] font-semibold leading-6 text-ink">{label}</p>
                    <p
                      className={cn(
                        "shrink-0 tabular-nums",
                        percent === null
                          ? "text-[0.72rem] font-medium text-muted"
                          : "font-serif text-[1.08rem] font-semibold tracking-[-0.02em] text-ink",
                      )}
                    >
                      {percent === null ? "暂无记录" : formatPercent(row.accuracy)}
                    </p>
                  </div>
                  <div
                    className="mt-2 h-1.5 overflow-hidden rounded-full bg-line/70"
                    role={percent === null ? undefined : "progressbar"}
                    aria-label={percent === null ? undefined : `${label}正确率`}
                    aria-valuemin={percent === null ? undefined : 0}
                    aria-valuemax={percent === null ? undefined : 100}
                    aria-valuenow={percent === null ? undefined : Math.round(percent)}
                    aria-valuetext={
                      percent === null ? undefined : `${formatPercent(row.accuracy)}，答对 ${row.correct} / ${row.total} 题`
                    }
                  >
                    {percent !== null ? (
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-[0.66rem] leading-5 text-muted">
                    答对 <span className="font-semibold tabular-nums text-ink-soft">{row.correct}</span> / {row.total} 题
                  </p>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 border-t border-line pt-3 text-[0.66rem] leading-5 text-muted">
            正确率 = 答对次数 ÷ 练习作答次数，仅统计刷题记录。
          </p>
        </>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Subject breakdown                                                          */
/* -------------------------------------------------------------------------- */

const SUBJECT_GRID =
  "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,0.7fr)]";

export function SubjectBreakdown({ subjects, className }: { subjects: StatsSubjectRow[]; className?: string }) {
  return (
    <section
      className={cn("paper-panel min-w-0 rounded-[24px] p-4 sm:p-6", className)}
      aria-labelledby="stats-subjects-heading"
      data-testid="stats-subjects"
    >
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1.5">
        <div className="min-w-0">
          <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">
            BY SUBJECT / 科目
          </p>
          <h2
            id="stats-subjects-heading"
            className="mt-1.5 font-serif text-[1.35rem] font-semibold leading-snug tracking-[-0.025em] text-ink"
          >
            科目分布
          </h2>
        </div>
        <p className="text-[0.7rem] leading-6 text-muted">
          {subjects.length > 0 ? `共 ${subjects.length} 门科目 · 汇总全部学习记录` : "汇总全部学习记录"}
        </p>
      </header>

      {subjects.length === 0 ? (
        <div className="mt-4 rounded-[18px] border border-dashed border-line-strong px-4 py-8 text-center">
          <span
            className="mx-auto grid size-11 place-items-center rounded-full border border-line bg-paper text-ink-soft"
            aria-hidden="true"
          >
            <BookOpen className="size-5" strokeWidth={1.6} />
          </span>
          <h3 className="mt-3 font-serif text-[1.12rem] font-semibold tracking-[-0.02em] text-ink">还没有科目</h3>
          <p className="mx-auto mt-1.5 max-w-md text-[0.74rem] leading-6 text-muted">
            先建立自己的科目，练习、计时和错题就会按科目汇总在这里。
          </p>
          <Link
            to="/app/subjects"
            className={buttonStyles({ variant: "secondary", size: "sm", className: "mt-4" })}
          >
            去添加科目
          </Link>
        </div>
      ) : (
        <>
          <div
            className={cn(
              "mt-4 hidden items-center gap-4 border-b border-line px-1 pb-2 lg:grid",
              SUBJECT_GRID,
            )}
            aria-hidden="true"
          >
            <span className="text-[0.62rem] font-medium tracking-[0.08em] text-muted">科目</span>
            <span className="text-[0.62rem] font-medium tracking-[0.08em] text-muted">学习时长</span>
            <span className="text-[0.62rem] font-medium tracking-[0.08em] text-muted">练习次数</span>
            <span className="text-[0.62rem] font-medium tracking-[0.08em] text-muted">正确率</span>
            <span className="text-[0.62rem] font-medium tracking-[0.08em] text-muted">错题数</span>
          </div>

          <ul className="divide-y divide-line">
            {subjects.map((subject) => {
              const percent = subject.accuracy === null ? null : clampPercent(subject.accuracy);
              return (
                <li
                  key={subject.id}
                  className={cn(
                    "grid min-w-0 grid-cols-2 gap-x-4 gap-y-3 px-1 py-4 lg:items-center lg:gap-4",
                    SUBJECT_GRID,
                  )}
                >
                  <div className="col-span-2 flex min-w-0 items-center gap-3 lg:col-span-1">
                    <span
                      aria-hidden="true"
                      className={cn("h-9 w-1.5 shrink-0 rounded-full", subjectToneClass(subject.color))}
                    />
                    <div className="min-w-0">
                      <p className="break-words text-[0.86rem] font-semibold leading-6 text-ink">{subject.name}</p>
                      <p className="mt-0.5 text-[0.64rem] leading-5 text-muted">
                        题库 {subject.questionCount} 题 · 累计答对 {subject.correctCount} 题
                      </p>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[0.6rem] leading-4 text-muted lg:sr-only">学习时长</p>
                    <p className="mt-0.5 break-words text-[0.84rem] font-semibold leading-6 tabular-nums text-ink lg:mt-0">
                      {formatDuration(subject.studySeconds)}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[0.6rem] leading-4 text-muted lg:sr-only">练习次数</p>
                    <p className="mt-0.5 text-[0.84rem] font-semibold leading-6 tabular-nums text-ink lg:mt-0">
                      {subject.practiceCount} 次
                    </p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[0.6rem] leading-4 text-muted lg:sr-only">正确率</p>
                    <p
                      className={cn(
                        "mt-0.5 leading-6 tabular-nums lg:mt-0",
                        percent === null
                          ? "text-[0.72rem] font-medium text-muted"
                          : "text-[0.84rem] font-semibold text-ink",
                      )}
                    >
                      {percent === null ? "暂无记录" : formatPercent(subject.accuracy)}
                    </p>
                    {percent !== null ? (
                      <div
                        className="mt-1.5 h-1 w-full max-w-[6.5rem] overflow-hidden rounded-full bg-line/70"
                        role="progressbar"
                        aria-label={`${subject.name}正确率`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(percent)}
                        aria-valuetext={`${formatPercent(subject.accuracy)}，答对 ${subject.correctCount} / ${subject.practiceCount} 题`}
                      >
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                      </div>
                    ) : null}
                  </div>

                  <div className="min-w-0">
                    <p className="text-[0.6rem] leading-4 text-muted lg:sr-only">错题数</p>
                    <p className="mt-0.5 text-[0.84rem] font-semibold leading-6 tabular-nums text-ink lg:mt-0">
                      {subject.wrongCount} 道
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
