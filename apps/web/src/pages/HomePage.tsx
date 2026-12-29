import {
  ArrowRight,
  ArrowUpRight,
  Circle,
  CircleCheck,
  Clock3,
  ListChecks,
  NotebookPen,
  RefreshCw,
  Timer,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAccount, SUBJECT_OPTIONS } from "../app/AccountProvider";
import { EmptyStateArt } from "../components/Illustrations";
import { LogoMark } from "../components/Brand";
import { Button, buttonStyles } from "../components/ui/Button";
import { cn } from "../lib/cn";
import { daysUntilExam, formatExamDate, formatTodayKicker, getGreeting, getTodayParts, pad2 } from "../lib/date";
import { getTimer, listTasks, planErrorMessage, type ActiveTimer, type StudyTask } from "../lib/planning-api";
import { computeTimerElapsed, formatHms, timerOffsetMs } from "./learning/plan/timer-utils";

const weekDays = ["一", "二", "三", "四", "五", "六", "日"];

const subjectSubtitles = ["语言与阅读", "逻辑与运算", "词汇与表达", "专业基础"] as const;

export function HomePage() {
  const { account } = useAccount();
  if (!account) return null;
  const profile = account.profile;
  const now = new Date();
  const today = formatTodayKicker(profile.timezone, now);
  const todayParts = getTodayParts(profile.timezone, now);
  const dayNumber = todayParts.day;
  const greeting = getGreeting(profile.timezone, now);
  const displayName = profile.nickname.trim();
  const daysLeft = profile.examDate ? daysUntilExam(profile.examDate, profile.timezone, now) : null;
  const todayWeekday = today.weekday.slice(-1);
  const todayDate = `${todayParts.year}-${pad2(todayParts.month)}-${pad2(todayParts.day)}`;

  return (
    <div className="page-stack page-enter">
      <header className="flex flex-col gap-7 border-b border-line pb-7 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
        <div className="min-w-0">
          <p className="font-mono text-[0.6rem] uppercase tracking-[0.21em] text-muted">
            {today.monthDay} <span className="mx-2 text-line-strong">/</span> {today.year} <span className="mx-2 text-line-strong">/</span>{" "}
            {today.weekday}
          </p>
          <p className="mt-5 text-[0.86rem] font-medium text-ink-soft">
            {greeting}
            {displayName ? `，${displayName}` : ""}。
          </p>
          <h1 className="mt-1.5 text-balance font-serif text-[clamp(2.3rem,4.6vw,4.5rem)] font-semibold leading-[1.1] tracking-[-0.045em] text-ink">
            把今天，学扎实<span className="text-accent">。</span>
          </h1>
          <p className="mt-4 max-w-xl text-[0.84rem] leading-7 text-muted">
            {account.user.role === "guest" ? "你正在浏览示例内容，可以试答题目。登录或注册后即可使用自己的题库和笔记。" : "不必一次看完整座山。先安排今天最重要的一件事，然后从这一页开始。"}
          </p>
        </div>
        <div className="hidden shrink-0 border-l border-line pl-7 text-right lg:block">
          <p className="font-serif text-[3.5rem] font-medium leading-none tracking-[-0.06em] text-ink">{dayNumber}</p>
          <p className="mt-2 font-mono text-[0.56rem] uppercase tracking-[0.18em] text-muted">{today.year} / {today.weekday}</p>
          <p className="mt-4 text-[0.7rem] text-muted">一天一页，慢慢积累。</p>
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-12 xl:gap-7">
        <div className="flex min-w-0 flex-col gap-6 xl:col-span-8 xl:gap-8">
          <TodayPlanPanel todayDate={todayDate} />
          <QuickStart />
          <SubjectTemplateStrip />
        </div>

        <aside className="flex min-w-0 flex-col gap-6 xl:col-span-4 xl:gap-7" aria-label="学习概况">
          <CountdownPanel
            examDate={profile.examDate}
            examName={profile.examName}
            timezone={profile.timezone}
            daysLeft={daysLeft}
          />

          <section className="border-y border-line py-5" aria-labelledby="rhythm-heading">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">03 / WEEKLY RHYTHM</p>
                <h2 id="rhythm-heading" className="mt-1.5 font-serif text-[1.15rem] font-semibold tracking-[-0.02em] text-ink">
                  这一周的学习节奏
                </h2>
              </div>
              <span className="mt-0.5 shrink-0 rounded-full border border-line px-2.5 py-1 text-[0.64rem] text-muted">等待记录</span>
            </div>
            <div className="mt-5 grid grid-cols-7 gap-1.5" aria-label="本周尚无学习时间记录">
              {weekDays.map((day) => {
                const isToday = day === todayWeekday;
                return (
                  <div key={day} className="flex flex-col items-center gap-2">
                    <span className={cn("text-[0.64rem]", isToday ? "font-semibold text-accent" : "text-muted")}>
                      {day}
                    </span>
                    <span
                      className={cn(
                        "grid h-12 w-full place-items-center rounded-[8px] border text-[0.6rem]",
                        isToday ? "border-accent/50 bg-clay-wash text-accent" : "border-dashed border-line text-muted/55",
                      )}
                      aria-hidden="true"
                    >
                      —
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="mt-4 text-[0.73rem] leading-6 text-muted">完成第一次练习后，真实的每日学习时长会在这里慢慢累积。</p>
            <Link
              to="/app/stats"
              className="mt-3 inline-flex items-center gap-1.5 text-[0.76rem] font-semibold text-ink-soft underline decoration-line-strong underline-offset-4 transition hover:decoration-accent"
            >
              了解学习统计
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Link>
          </section>

          <LearningLedger />
        </aside>
      </div>
    </div>
  );
}

const HOME_TASK_STATUS_LABELS: Record<StudyTask["status"], string> = {
  todo: "待办",
  in_progress: "进行中",
  completed: "已完成",
};

const HOME_STATUS_ORDER: Record<StudyTask["status"], number> = {
  in_progress: 0,
  todo: 1,
  completed: 2,
};

function homeSubjectDotClass(color: string): string {
  if (color === "clay") return "bg-clay";
  if (color === "pine") return "bg-success";
  if (color === "ochre") return "bg-highlight";
  if (color === "slate") return "bg-muted";
  return "bg-line-strong";
}

function TodayPlanPanel({ todayDate }: { todayDate: string }) {
  const [tasks, setTasks] = useState<StudyTask[] | null>(null);
  const [active, setActive] = useState<ActiveTimer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [offsetMs, setOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    // A timer failure should not hide real tasks (and vice versa); the timer
    // summary is simply omitted when its state cannot be read.
    Promise.all([listTasks({ from: todayDate, to: todayDate }), getTimer().catch(() => null)])
      .then(([taskList, timerState]) => {
        if (cancelled) return;
        const localNow = Date.now();
        const nextActive = timerState?.active ?? null;
        setTasks(taskList);
        setActive(nextActive);
        setNowMs(localNow);
        setOffsetMs(nextActive ? timerOffsetMs(nextActive.serverNow, localNow) : 0);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(planErrorMessage(cause, "今日任务暂时没有加载出来，请稍后再试。"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [todayDate, reloadKey]);

  useEffect(() => {
    if (active?.status !== "running") return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [active?.id, active?.status, active?.elapsedSeconds, offsetMs]);

  const taskList = tasks ?? [];
  const hasTasks = taskList.length > 0;
  const completedCount = taskList.filter((task) => task.status === "completed").length;
  const previewTasks = [...taskList]
    .sort((a, b) => {
      const byStatus = HOME_STATUS_ORDER[a.status] - HOME_STATUS_ORDER[b.status];
      if (byStatus !== 0) return byStatus;
      return (a.createdAt ?? "").localeCompare(b.createdAt ?? "");
    })
    .slice(0, 3);
  const elapsedSeconds = active ? computeTimerElapsed(active, offsetMs, nowMs) : 0;
  const timerSummary = active
    ? `${active.status === "running" ? "专注计时中" : "计时已暂停"} · ${formatHms(elapsedSeconds)}`
    : null;
  const completionSummary = hasTasks ? `今日任务 ${completedCount} / ${taskList.length} 已完成` : "";
  const showEmptyArt = !loading && !error && tasks !== null && tasks.length === 0;

  return (
    <section className="paper-panel relative overflow-hidden rounded-[26px]" aria-labelledby="today-plan-heading">
      <span className="absolute left-0 top-7 h-16 w-[3px] rounded-r-full bg-highlight" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-10 -top-12 size-48 rounded-full border border-line/60" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-3 -top-4 size-28 rounded-full border border-line/50" aria-hidden="true" />
      <div
        className={cn(
          "density-pad relative grid gap-5 p-6 sm:p-8",
          showEmptyArt && "xl:grid-cols-[minmax(0,1.15fr)_minmax(14rem,0.85fr)] xl:items-center xl:gap-8 xl:p-9",
        )}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="font-mono text-[0.58rem] tracking-[0.18em] text-accent">01 / TODAY</span>
            <span className="h-3 w-px bg-line-strong" aria-hidden="true" />
            <span className="rounded-full border border-line px-2.5 py-1 text-[0.64rem] text-muted">今日任务</span>
            {hasTasks ? (
              <span className="rounded-full bg-success-wash px-2.5 py-1 text-[0.62rem] text-success">
                已安排 {taskList.length} 项
              </span>
            ) : (
              <span className="rounded-full bg-clay-wash px-2.5 py-1 text-[0.62rem] text-clay">学习计划</span>
            )}
          </div>
          <h2 id="today-plan-heading" className="mt-5 font-serif text-[clamp(1.8rem,2.5vw,2.5rem)] font-semibold leading-[1.25] tracking-[-0.035em] text-ink">
            今天要做什么<span className="text-accent">？</span>
          </h2>

          {loading && tasks === null ? (
            <p className="mt-3 max-w-[32rem] text-[0.83rem] leading-7 text-ink-soft" aria-busy="true">
              正在读取今日安排…
            </p>
          ) : error ? (
            <>
              <p role="alert" className="mt-3 max-w-[32rem] break-words text-[0.83rem] leading-7 text-ink-soft">
                今日任务暂时没有加载出来：{error}
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <Button variant="secondary" size="md" onClick={() => setReloadKey((key) => key + 1)}>
                  <RefreshCw className="size-4" aria-hidden="true" />
                  重新加载
                </Button>
                <Link to="/app/plan" className={buttonStyles({ variant: "primary", size: "md" })}>
                  打开学习计划
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </>
          ) : hasTasks ? (
            <>
              <p className="mt-3 max-w-[32rem] text-[0.83rem] leading-7 text-ink-soft">
                {completedCount === taskList.length
                  ? "今天的任务已经全部完成，给自己留一点肯定。"
                  : "今天安排好的任务都在这里。挑一件最重要的，先开始。"}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {timerSummary ? (
                  <span className="inline-flex items-center gap-2 rounded-full border border-line bg-paper px-3 py-1.5 text-[0.72rem] font-medium text-ink-soft">
                    <Clock3 className="size-3.5 text-accent" aria-hidden="true" />
                    <span className="font-mono tabular-nums">{timerSummary}</span>
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-2 rounded-full border border-line bg-paper px-3 py-1.5 text-[0.72rem] text-ink-soft">
                  <ListChecks className="size-3.5 text-success" aria-hidden="true" />
                  {completionSummary}
                </span>
              </div>

              <ul className="mt-5 flex flex-col gap-2.5" aria-label="今日任务">
                {previewTasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex min-w-0 items-start gap-3 rounded-[14px] border border-line bg-surface-raised px-3.5 py-3"
                  >
                    {task.status === "completed" ? (
                      <CircleCheck className="mt-0.5 size-[1.1rem] shrink-0 text-success" aria-hidden="true" />
                    ) : task.status === "in_progress" ? (
                      <Clock3 className="mt-0.5 size-[1.1rem] shrink-0 text-accent" aria-hidden="true" />
                    ) : (
                      <Circle className="mt-0.5 size-[1.1rem] shrink-0 text-muted/70" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          "break-words text-[0.86rem] font-semibold leading-6 text-ink",
                          task.status === "completed" && "text-muted line-through decoration-line-strong",
                        )}
                      >
                        {task.title}
                        {task.checklist?.length ? <span className="ml-2 text-sm text-muted">{task.checklist.filter(item => item.done).length}/{task.checklist.length}</span> : null}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.67rem] text-muted">
                        <span
                          className={cn(
                            "font-semibold",
                            task.status === "completed"
                              ? "text-success"
                              : task.status === "in_progress"
                                ? "text-accent"
                                : "text-muted",
                          )}
                        >
                          {HOME_TASK_STATUS_LABELS[task.status]}
                        </span>
                        {task.subject ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className={cn("size-1.5 rounded-full", homeSubjectDotClass(task.subject.color))}
                              aria-hidden="true"
                            />
                            {task.subject.name}
                          </span>
                        ) : (
                          <span>未关联科目</span>
                        )}
                        {task.plan ? <span className="truncate">· {task.plan.title}</span> : null}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <Link to="/app/plan" className={buttonStyles({ variant: "primary", size: "md" })}>
                  {taskList.length > 3 ? `查看全部 ${taskList.length} 项任务` : "打开学习计划"}
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </Link>
                <Link to="/app/profile" className={buttonStyles({ variant: "ghost", size: "md" })}>
                  设置考试目标
                </Link>
              </div>
              <p className="mt-5 flex items-center gap-2 text-[0.68rem] text-muted">
                <span className="size-1.5 rounded-full border border-line-strong" aria-hidden="true" />
                任务与计时均来自你的真实学习记录
              </p>
            </>
          ) : (
            <>
              <p className="mt-3 max-w-[32rem] text-[0.83rem] leading-7 text-ink-soft">
                今天还没有安排。打开学习计划，把今天最重要的任务放进来，完成情况与专注时长都会如实记在这里。
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <Link to="/app/plan" className={buttonStyles({ variant: "primary", size: "md" })}>
                  看看学习计划
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </Link>
                <Link to="/app/profile" className={buttonStyles({ variant: "ghost", size: "md" })}>
                  设置考试目标
                </Link>
              </div>
              <p className="mt-5 flex items-center gap-2 text-[0.68rem] text-muted">
                <span className="size-1.5 rounded-full border border-line-strong" aria-hidden="true" />
                当前没有虚构的任务、时长或完成率
              </p>
            </>
          )}
        </div>
        {showEmptyArt ? <EmptyStateArt className="mx-auto hidden h-auto w-full max-w-[18rem] xl:block" /> : null}
      </div>
    </section>
  );
}

function QuickStart() {
  return (
    <section aria-labelledby="quick-start-heading">
      <div className="flex items-end justify-between gap-4 border-b border-line pb-3">
        <div>
          <p className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-accent">02 / START FROM HERE</p>
          <h2 id="quick-start-heading" className="mt-1.5 font-serif text-[1.3rem] font-semibold tracking-[-0.025em] text-ink">
            从哪里开始
          </h2>
        </div>
        <span className="hidden text-[0.68rem] text-muted sm:block">两个快速入口</span>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Link
          to="/app/practice"
          className="group relative isolate overflow-hidden rounded-[21px] bg-primary p-5 text-on-primary transition duration-300 hover:-translate-y-0.5 sm:p-6"
        >
          <span className="dot-grid pointer-events-none absolute inset-0 -z-10 opacity-25" aria-hidden="true" />
          <span className="absolute -bottom-12 -right-8 size-40 rounded-full border border-on-primary/15" aria-hidden="true" />
          <div className="flex items-start justify-between gap-4">
            <span className="font-mono text-[0.58rem] uppercase tracking-[0.17em] text-on-primary/60">A / PRACTICE</span>
            <span className="grid size-10 place-items-center rounded-full border border-on-primary/20">
              <ListChecks className="size-[1.05rem]" strokeWidth={1.6} aria-hidden="true" />
            </span>
          </div>
          <h3 className="mt-9 font-serif text-[1.65rem] font-semibold tracking-[-0.03em]">开始一次刷题</h3>
          <p className="mt-2 max-w-[15rem] text-[0.77rem] leading-6 text-on-primary/70">按章节或知识点，留出十分钟专注。</p>
          <span className="mt-5 inline-flex items-center gap-2 text-[0.72rem] font-semibold">
            第四阶段接入
            <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </Link>

        <Link
          to="/app/exams"
          className="paper-panel group relative isolate overflow-hidden rounded-[21px] p-5 text-ink transition duration-300 hover:-translate-y-0.5 hover:border-line-strong sm:p-6"
        >
          <span className="absolute right-6 top-0 h-8 w-9 rounded-b-[9px] bg-clay-wash" aria-hidden="true" />
          <div className="flex items-start justify-between gap-4">
            <span className="font-mono text-[0.58rem] uppercase tracking-[0.17em] text-muted">B / MOCK EXAM</span>
            <span className="grid size-10 place-items-center rounded-full border border-line bg-paper text-ink-soft">
              <Timer className="size-[1.05rem]" strokeWidth={1.6} aria-hidden="true" />
            </span>
          </div>
          <h3 className="mt-9 font-serif text-[1.65rem] font-semibold tracking-[-0.03em]">开始一场模拟考试</h3>
          <p className="mt-2 max-w-[16rem] text-[0.77rem] leading-6 text-muted">组一份自己的卷子，把节奏和结果都看清楚。</p>
          <span className="mt-5 inline-flex items-center gap-2 text-[0.72rem] font-semibold text-ink-soft">
            第四阶段接入
            <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </Link>
      </div>
    </section>
  );
}

function SubjectTemplateStrip() {
  return (
    <section aria-labelledby="subjects-template-heading">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
        <div>
          <p className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-accent">STARTING POINTS / 初始模板</p>
          <h2 id="subjects-template-heading" className="mt-1.5 font-serif text-[1.3rem] font-semibold tracking-[-0.025em] text-ink">
            四门基础科目，将在题库阶段落位
          </h2>
        </div>
        <p className="text-[0.68rem] text-muted">科目管理将在第四阶段接入</p>
      </div>
      <div className="grid grid-cols-2 border-b border-line sm:grid-cols-4">
        {SUBJECT_OPTIONS.map((subject, index) => (
          <div
            key={subject.value}
            className="group relative border-line px-1 py-4 transition-colors even:border-l sm:border-l sm:px-3 sm:first:border-l-0 lg:px-4"
          >
            <span className="font-mono text-[0.57rem] tracking-[0.12em] text-muted/75">0{index + 1}</span>
            <p className="mt-2 font-serif text-[1.12rem] font-semibold tracking-[-0.02em] text-ink">{subject.label}</p>
            <p className="mt-1 text-[0.68rem] text-muted">{subjectSubtitles[index]}</p>
            <span className="absolute bottom-0 left-0 h-[2px] w-0 bg-highlight transition-all duration-300 group-hover:w-full" aria-hidden="true" />
          </div>
        ))}
      </div>
    </section>
  );
}

function CountdownPanel({
  examDate,
  examName,
  timezone,
  daysLeft,
}: {
  examDate: string | null;
  examName: string;
  timezone: string;
  daysLeft: number | null;
}) {
  const targetDate = examDate ?? "";
  const hasDate = targetDate !== "" && daysLeft !== null;
  const isPast = hasDate && (daysLeft ?? 0) < 0;

  return (
    <section className="relative isolate overflow-hidden rounded-[25px] bg-rail p-6 text-rail-ink sm:p-7" aria-labelledby="countdown-heading">
      <span className="dot-grid pointer-events-none absolute inset-0 -z-10 opacity-35" aria-hidden="true" />
      <LogoMark variant="rail" className="pointer-events-none absolute -bottom-10 -right-9 -z-10 size-44 rotate-[9deg] opacity-35" />
      <div className="pointer-events-none absolute -right-20 -top-24 -z-10 size-64 rounded-full border border-rail-line" aria-hidden="true" />
      <div className="flex items-center justify-between gap-4">
        <p className="font-mono text-[0.58rem] uppercase tracking-[0.2em] text-rail-muted">EXAM COUNTDOWN</p>
        <span className="size-2 rounded-full bg-rail-accent shadow-[0_0_0_5px_rgb(238_124_70_/_0.12)]" aria-hidden="true" />
      </div>

      {hasDate ? (
        <>
          <div className="mt-6 flex items-end gap-3">
            <span className="font-serif text-[clamp(4.2rem,6vw,5.8rem)] font-medium leading-[0.82] tracking-[-0.06em] text-rail-ink">
              {isPast ? "0" : daysLeft}
            </span>
            <span className="pb-1.5 text-[0.78rem] text-rail-muted">{isPast ? "已超过考试日期" : "天后"}</span>
          </div>
          <h2 id="countdown-heading" className="mt-4 truncate font-serif text-[1.35rem] font-semibold tracking-[-0.02em]">
            {examName.trim() || "我的目标考试"}
          </h2>
          <p className="mt-2 text-[0.74rem] text-rail-muted">{formatExamDate(targetDate)}</p>
          <Link
            to="/app/profile"
            className="mt-6 inline-flex items-center gap-2 text-[0.76rem] font-semibold text-rail-ink underline decoration-rail-accent underline-offset-[5px] transition hover:text-rail-accent"
          >
            {isPast ? "重新设定考试日期" : "调整考试目标"}
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        </>
      ) : (
        <>
          <p className="mt-7 font-serif text-[4.4rem] font-medium leading-none tracking-[-0.06em] text-rail-ink/85">—</p>
          <h2 id="countdown-heading" className="mt-5 font-serif text-[1.35rem] font-semibold tracking-[-0.02em]">
            还没有设定考试日期
          </h2>
          <p className="mt-2 max-w-[17rem] text-[0.76rem] leading-6 text-rail-muted">
            去个人资料写下考试名称和日期，这里会按你的时区计算倒计时。
          </p>
          <Link
            to="/app/profile"
            className="mt-6 inline-flex items-center gap-2 text-[0.76rem] font-semibold text-rail-ink underline decoration-rail-accent underline-offset-[5px] transition hover:text-rail-accent"
          >
            设置考试目标
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        </>
      )}
      <p className="mt-6 flex items-center gap-2 border-t border-rail-line pt-4 text-[0.66rem] leading-5 text-rail-muted">
        <span className="font-mono text-[0.58rem] text-rail-accent">TZ</span>
        {timezone}
      </p>
    </section>
  );
}

function LearningLedger() {
  return (
    <section aria-labelledby="ledger-heading">
      <div className="flex items-start justify-between gap-4 border-b border-line pb-3">
        <div>
          <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">04 / YOUR LEDGER</p>
          <h2 id="ledger-heading" className="mt-1.5 font-serif text-[1.15rem] font-semibold tracking-[-0.02em] text-ink">
            学习现场
          </h2>
        </div>
      </div>
      <div className="divide-y divide-line">
        <LedgerRow
          icon={NotebookPen}
          title="错题待复习"
          description="做错后自动收集，按间隔安排回访。"
          to="/app/wrong-book"
        />
        <LedgerRow
          icon={Timer}
          title="最近一次模拟考试"
          description="交卷之后，成绩与题型得分会出现在这里。"
          to="/app/exams"
        />
        <LedgerRow
          icon={ListChecks}
          title="最近学习记录"
          description="每次真实练习、考试与计时都会留下痕迹。"
          to="/app/stats"
        />
      </div>
    </section>
  );
}

function LedgerRow({
  icon: Icon,
  title,
  description,
  to,
}: {
  icon: typeof NotebookPen;
  title: string;
  description: string;
  to: string;
}) {
  return (
    <Link to={to} className="group flex items-start gap-3 py-4">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink-soft">
        <Icon className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="text-[0.8rem] font-semibold text-ink">{title}</span>
          <ArrowRight className="size-3.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden="true" />
        </span>
        <span className="mt-1 block text-[0.7rem] leading-6 text-muted">{description}</span>
      </span>
    </Link>
  );
}
