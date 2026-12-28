import { isGuest } from "../../../lib/guest";
import { ArrowRight, CircleAlert, ListChecks, LoaderCircle, NotebookPen, Play } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useDocumentTitle } from "../../../app/useDocumentTitle";
import { Button } from "../../../components/ui/Button";
import { Field, Input, Select } from "../../../components/ui/Form";
import { ApiError } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import {
  createPracticeSession,
  flattenChapterTree,
  getPracticeSubjectDetail,
  listPracticeSessions,
  listPracticeSubjects,
  PRACTICE_MODES,
  type CreatePracticeSessionInput,
  type PracticeMode,
  type PracticeOrder,
  type PracticeQuestionType,
  type PracticeSessionSummary,
  type PracticeSubjectDetail,
  type PracticeSubjectSummary,
} from "../../../lib/practice-api";
import {
  DIFFICULTY_OPTIONS,
  EmptyQuestionsNote,
  errorMessage,
  formatDateTime,
  isPracticeMode,
  LoadingBlock,
  MODE_DESCRIPTIONS,
  MODE_ICONS,
  MODE_LABELS,
  ORDER_LABELS,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPE_OPTIONS,
  accuracyPercent,
} from "./practice-shared";

const COUNT_HINTS: Record<PracticeMode, string> = {
  sequential: "默认 5 题，优先练习未答过的题目。",
  random: "留空则随机抽取 10 题。",
  chapter: "留空则按章节顺序最多取 200 题。",
  knowledge_point: "留空则按顺序最多取 200 题。",
  wrong: "留空则按复习时间优先抽取 20 题。",
  custom: "填写 1–200；留空默认最多取 20 题。",
};

type PracticeLocationState = { mode?: unknown; subjectId?: unknown } | null;

export function PracticePage() {
  useDocumentTitle("在线刷题");
  const navigate = useNavigate();
  const guest = isGuest();
  const location = useLocation();
  const navState = (location.state ?? null) as PracticeLocationState;
  const initialMode: PracticeMode = isPracticeMode(navState?.mode) ? navState.mode : "sequential";
  const initialSubjectId = typeof navState?.subjectId === "string" ? navState.subjectId : "";

  const [subjects, setSubjects] = useState<PracticeSubjectSummary[]>([]);
  const [subjectsLoading, setSubjectsLoading] = useState(true);
  const [subjectsError, setSubjectsError] = useState("");
  const [subjectsReloadKey, setSubjectsReloadKey] = useState(0);

  const [mode, setMode] = useState<PracticeMode>(initialMode);
  const [subjectId, setSubjectId] = useState(initialSubjectId);
  const [chapterId, setChapterId] = useState("");
  const [knowledgePointId, setKnowledgePointId] = useState("");
  const [questionType, setQuestionType] = useState<PracticeQuestionType | "">("");
  const [difficulty, setDifficulty] = useState("");
  const [count, setCount] = useState("");
  const [order, setOrder] = useState<PracticeOrder>("random");

  const [detail, setDetail] = useState<PracticeSubjectDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailReloadKey, setDetailReloadKey] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [noQuestions, setNoQuestions] = useState("");

  const [sessions, setSessions] = useState<PracticeSessionSummary[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState("");
  const [sessionsReloadKey, setSessionsReloadKey] = useState(0);

  const needsDetail = mode === "chapter" || mode === "knowledge_point" || mode === "custom";
  const showChapter = mode === "chapter" || mode === "custom";
  const showKnowledgePoint = mode === "knowledge_point" || mode === "custom";

  useEffect(() => {
    let cancelled = false;
    setSubjectsLoading(true);
    setSubjectsError("");
    listPracticeSubjects()
      .then((list) => {
        if (cancelled) return;
        setSubjects(list);
        setSubjectId((current) => (current === "" || list.some((subject) => subject.id === current) ? current : ""));
      })
      .catch((error: unknown) => {
        if (!cancelled) setSubjectsError(errorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setSubjectsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subjectsReloadKey]);

  useEffect(() => {
    if ((mode === "chapter" || mode === "knowledge_point") && subjectId === "" && subjects.length > 0) {
      const first = subjects[0];
      if (first) setSubjectId(first.id);
    }
  }, [mode, subjectId, subjects]);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setDetailError("");
    setChapterId("");
    setKnowledgePointId("");
    if (!needsDetail || !subjectId) {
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
  }, [subjectId, needsDetail, detailReloadKey]);

  useEffect(() => {
    let cancelled = false;
    setSessionsLoading(true);
    setSessionsError("");
    listPracticeSessions()
      .then((list) => {
        if (!cancelled) setSessions(list);
      })
      .catch((error: unknown) => {
        if (!cancelled) setSessionsError(errorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setSessionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionsReloadKey]);

  const chapters = useMemo(() => (detail ? flattenChapterTree(detail.chapters) : []), [detail]);
  const totalQuestions = useMemo(
    () => subjects.reduce((sum, subject) => sum + subject.counts.questions, 0),
    [subjects],
  );

  const selectedSubject = subjects.find((subject) => subject.id === subjectId);
  const available = selectedSubject?.counts.questions ?? totalQuestions;
  const empty = !subjectsLoading && !subjectsError && available === 0;
  const requested = count.trim() ? Number(count) : 5;
  const estimate = Math.min(requested, available);
  const estimateText = mode === "sequential" && Number.isInteger(requested) && requested > 0 && requested <= 200 && estimate > 0
    ? "预计 " + estimate + " 题 · 约 " + estimate * (questionType === "short_answer" ? 5 : 2) + " 分钟"
    : "";
  const chapterPlaceholder = !subjectId
    ? "先选择科目"
    : detailLoading
      ? "正在加载章节…"
      : detailError
        ? "章节加载失败"
        : chapters.length === 0
          ? "这个科目还没有章节"
          : mode === "custom"
            ? "不限章节"
            : "请选择章节";
  const knowledgePointPlaceholder = !subjectId
    ? "先选择科目"
    : detailLoading
      ? "正在加载知识点…"
      : detailError
        ? "知识点加载失败"
        : (detail?.knowledgePoints.length ?? 0) === 0
          ? "这个科目还没有知识点"
          : mode === "custom"
            ? "不限知识点"
            : "请选择知识点";

  function clearMessages() {
    setFormError("");
    setNoQuestions("");
  }

  function handleModeChange(next: PracticeMode) {
    if (next === mode) return;
    setMode(next);
    setChapterId("");
    setKnowledgePointId("");
    clearMessages();
    if ((next === "chapter" || next === "knowledge_point") && subjectId === "" && subjects.length > 0) {
      const first = subjects[0];
      if (first) setSubjectId(first.id);
    }
  }

  function handleSubjectChange(next: string) {
    setSubjectId(next);
    setChapterId("");
    setKnowledgePointId("");
    clearMessages();
  }

  async function handleStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    clearMessages();

    if (mode === "chapter") {
      if (!subjectId) {
        setFormError("章节练习需要先选择科目。");
        return;
      }
      if (detailLoading) {
        setFormError("章节还在加载，请稍候再试。");
        return;
      }
      if (!chapterId) {
        setFormError("请选择一个章节。");
        return;
      }
    }
    if (mode === "knowledge_point") {
      if (!subjectId) {
        setFormError("知识点专项需要先选择科目。");
        return;
      }
      if (detailLoading) {
        setFormError("知识点还在加载，请稍候再试。");
        return;
      }
      if (!knowledgePointId) {
        setFormError("请选择一个知识点。");
        return;
      }
    }

    let parsedCount: number | undefined;
    if (count.trim() !== "") {
      const value = Number(count);
      if (!Number.isInteger(value) || value < 1 || value > 200) {
        setFormError("题量请填写 1–200 之间的整数。");
        return;
      }
      parsedCount = value;
    }
    const parsedDifficulty = difficulty === "" ? undefined : Number(difficulty);

    const payload: CreatePracticeSessionInput = { mode };
    if (subjectId) payload.subjectId = subjectId;
    if (mode === "chapter" && chapterId) payload.chapterId = chapterId;
    if (mode === "knowledge_point" && knowledgePointId) payload.knowledgePointId = knowledgePointId;
    if (mode === "custom") {
      if (chapterId) payload.chapterId = chapterId;
      if (knowledgePointId) payload.knowledgePointId = knowledgePointId;
      if (!subjectId && !chapterId && !knowledgePointId && !questionType && parsedDifficulty === undefined) {
        setFormError("自定义练习至少需要设置一个筛选条件（科目、章节、知识点、题型或难度）。");
        return;
      }
      payload.order = order;
    }
    if (questionType) payload.questionType = questionType;
    if (parsedDifficulty !== undefined) payload.difficulty = parsedDifficulty;
    if (parsedCount !== undefined) payload.count = parsedCount;

    if (guest) {
      navigate("/app/practice/guest", { state: payload });
      return;
    }
    setSubmitting(true);
    try {
      const session = await createPracticeSession(payload);
      navigate(`/app/practice/session/${session.id}`);
    } catch (error: unknown) {
      if (error instanceof ApiError && error.code === "NO_QUESTIONS") {
        setNoQuestions(error.message || "这个范围暂时没有题目，请调整后再试。");
      } else {
        setFormError(errorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page-stack page-enter" data-testid="practice-page">
      <header className="flex flex-col gap-6 border-b border-line pb-7 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
        <div className="min-w-0">
          <p className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">PRACTICE / 在线刷题</p>
          <h1 className="mt-3 max-w-3xl text-balance font-serif text-[clamp(2.05rem,3.8vw,3.6rem)] font-semibold leading-[1.15] tracking-[-0.04em] text-ink">
            留一段时间，把一道题想明白<span className="text-accent">。</span>
          </h1>
          <p className="mt-3 max-w-2xl text-[0.82rem] leading-7 text-muted">
            {guest ? "选择示例题试答，结果只在当前页面展示。登录后可保存练习进度和错题。" : "选一个范围，开始一组专注练习。提交后会立即看到答案与解析，做错的题会自动收进错题本。"}
          </p>
        </div>
        <div className="flex shrink-0 items-end gap-3 lg:border-l lg:border-line lg:pb-1 lg:pl-6">
          <div className="text-left lg:text-right">
            <p className="font-serif text-[3.2rem] font-medium leading-[0.85] tracking-[-0.06em] text-ink/85">
              {subjectsLoading ? "—" : totalQuestions}
            </p>
            <p className="mt-2 text-[0.7rem] text-muted">
              道题可练<span className="mx-1.5 text-line-strong">/</span>
              {subjects.length} 门科目
            </p>
          </div>
        </div>
      </header>
      <Link className="text-accent font-medium" to="/app/points">积分练习 · 每组 15 题 →</Link>

      <div className="grid items-start gap-6 xl:grid-cols-12 xl:gap-7">
        <form
          onSubmit={handleStart}
          noValidate
          className="paper-panel rounded-[26px] p-5 sm:p-7 xl:col-span-7"
          aria-labelledby="practice-setup-heading"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-accent">01 / SET UP</p>
              <h2
                id="practice-setup-heading"
                className="mt-1.5 font-serif text-[1.5rem] font-semibold tracking-[-0.03em] text-ink"
              >
                组一组练习
              </h2>
            </div>
            <span className="hidden pt-1 text-[0.7rem] text-muted sm:block">一次只做一件事</span>
          </div>

          <div className="mt-5">
            <p id="practice-mode-label" className="mb-2 text-[0.8rem] font-semibold tracking-[0.01em] text-ink-soft">
              练习模式
            </p>
            <div role="radiogroup" aria-labelledby="practice-mode-label" className="grid gap-2.5 sm:grid-cols-2">
              {PRACTICE_MODES.map((value) => {
                const active = mode === value;
                const Icon = MODE_ICONS[value];
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={MODE_LABELS[value]}
                    aria-describedby={`practice-mode-desc-${value}`}
                    data-testid={`practice-mode-${value}`}
                    onClick={() => handleModeChange(value)}
                    className={cn(
                      "group relative flex items-start gap-3 rounded-[16px] border p-3.5 text-left transition duration-200",
                      active
                        ? "border-accent bg-clay-wash/70"
                        : "border-line bg-surface-raised hover:border-line-strong",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border transition",
                        active ? "border-accent/30 bg-surface text-accent" : "border-line bg-paper text-ink-soft",
                      )}
                      aria-hidden="true"
                    >
                      <Icon className="size-4" strokeWidth={1.7} />
                    </span>
                    <span className="min-w-0">
                      <span className={cn("block text-[0.8rem] font-semibold", active ? "text-accent" : "text-ink")}>
                        {MODE_LABELS[value]}
                      </span>
                      <span
                        id={`practice-mode-desc-${value}`}
                        className="mt-0.5 block text-[0.67rem] leading-5 text-muted"
                      >
                        {MODE_DESCRIPTIONS[value]}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute right-3 top-3 size-1.5 rounded-full",
                        active ? "bg-accent" : "bg-transparent",
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="科目" htmlFor="practice-subject">
              <Select
                id="practice-subject"
                value={subjectId}
                onChange={(event) => handleSubjectChange(event.target.value)}
                disabled={subjectsLoading}
              >
                {mode === "chapter" || mode === "knowledge_point" ? (
                  subjectId === "" ? <option value="">请选择科目</option> : null
                ) : (
                  <option value="">全部科目</option>
                )}
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}（{subject.counts.questions} 题）
                  </option>
                ))}
              </Select>
            </Field>

            {showChapter ? (
              <Field label="章节" htmlFor="practice-chapter" optional={mode === "custom"}>
                <Select
                  id="practice-chapter"
                  value={chapterId}
                  onChange={(event) => {
                    setChapterId(event.target.value);
                    clearMessages();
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
            ) : null}

            {showKnowledgePoint ? (
              <Field label="知识点" htmlFor="practice-knowledge-point" optional={mode === "custom"}>
                <Select
                  id="practice-knowledge-point"
                  value={knowledgePointId}
                  onChange={(event) => {
                    setKnowledgePointId(event.target.value);
                    clearMessages();
                  }}
                  disabled={
                    !subjectId ||
                    detailLoading ||
                    detailError !== "" ||
                    (detail?.knowledgePoints.length ?? 0) === 0
                  }
                >
                  <option value="">{knowledgePointPlaceholder}</option>
                  {(detail?.knowledgePoints ?? []).map((point) => (
                    <option key={point.id} value={point.id}>
                      {point.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}

            <Field label="题型" htmlFor="practice-question-type">
              <Select
                id="practice-question-type"
                value={questionType}
                onChange={(event) => {
                  setQuestionType(event.target.value as PracticeQuestionType | "");
                  clearMessages();
                }}
              >
                <option value="">全部题型</option>
                {QUESTION_TYPE_OPTIONS.map((type) => (
                  <option key={type} value={type}>
                    {QUESTION_TYPE_LABELS[type]}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="难度" htmlFor="practice-difficulty">
              <Select
                id="practice-difficulty"
                value={difficulty}
                onChange={(event) => {
                  setDifficulty(event.target.value);
                  clearMessages();
                }}
              >
                <option value="">全部难度</option>
                {DIFFICULTY_OPTIONS.map((option) => (
                  <option key={option.value} value={String(option.value)}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="题量" htmlFor="practice-count" hint={COUNT_HINTS[mode]}>
              <Input
                id="practice-count"
                type="number"
                inputMode="numeric"
                min={1}
                max={200}
                step={1}
                value={count}
                onChange={(event) => {
                  setCount(event.target.value);
                  clearMessages();
                }}
                placeholder={mode === "sequential" ? "5" : "按模式默认"}
              />
            </Field>

            {estimateText && <p className="text-sm font-medium text-ink-soft" role="status">{estimateText}</p>}
            {mode === "custom" ? (
              <Field label="出题顺序" htmlFor="practice-order">
                <Select
                  id="practice-order"
                  value={order}
                  onChange={(event) => {
                    setOrder(event.target.value as PracticeOrder);
                    clearMessages();
                  }}
                >
                  {(["random", "sequential"] as const).map((value) => (
                    <option key={value} value={value}>
                      {ORDER_LABELS[value]}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
          </div>

          {detailError ? (
            <p
              role="alert"
              className="mt-3 flex flex-wrap items-center gap-x-2 rounded-[12px] border border-clay/25 bg-clay-wash px-3.5 py-2.5 text-[0.73rem] leading-6 text-clay"
            >
              章节目录没有加载成功：{detailError}
              <button
                type="button"
                onClick={() => setDetailReloadKey((key) => key + 1)}
                className="font-semibold underline underline-offset-4"
              >
                重新加载
              </button>
            </p>
          ) : null}

          {subjectsError ? (
            <p
              role="alert"
              className="mt-3 flex flex-wrap items-center gap-x-2 rounded-[12px] border border-clay/25 bg-clay-wash px-3.5 py-2.5 text-[0.73rem] leading-6 text-clay"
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

          {empty ? (
            <div
              role="status"
              className="mt-4 rounded-[14px] border border-dashed border-line-strong bg-paper px-4 py-3.5 text-[0.74rem] leading-6 text-muted"
            >
              {selectedSubject ? selectedSubject.name + "还没有可用题目。" : subjects.length ? "已建立科目，但还没有可用题目。" : "还没有科目，请先建立科目再导入题目。"}
              <Link
                to={subjects.length ? "/app/questions/import" : "/app/subjects"}
                className="mx-1 font-semibold text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-accent"
              >
                {subjects.length ? "导入题目" : "新建科目"}
              </Link>
            </div>
          ) : null}

          {formError ? (
            <p
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-[14px] border border-clay/25 bg-clay-wash px-4 py-3 text-[0.78rem] leading-6 text-clay"
            >
              <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </p>
          ) : null}

          {noQuestions && !empty ? (
            <EmptyQuestionsNote detail={noQuestions} subjectName={selectedSubject?.name} />
          ) : null}

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5">
            <Button
              type="submit"
              size="lg"
              disabled={submitting || empty}
              className="min-w-40"
              data-testid="practice-start-button"
            >
              {submitting ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="size-4" aria-hidden="true" />
              )}
              {submitting ? "正在组题…" : guest ? "游客试答" : "开始练习"}
            </Button>
            <p className="max-w-xs text-[0.7rem] leading-6 text-muted">
              作答进度自动保存在账户中；做错的题会进入错题本。
            </p>
          </div>
        </form>

        <aside className="flex min-w-0 flex-col gap-5 xl:col-span-5" aria-label="最近练习">
          <section
            className="paper-panel rounded-[26px] p-5 sm:p-6"
            aria-labelledby="recent-practice-heading"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-accent">
                  02 / RECENT SESSIONS
                </p>
                <h2
                  id="recent-practice-heading"
                  className="mt-1.5 font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink"
                >
                  最近练习
                </h2>
              </div>
              <span className="mt-0.5 shrink-0 rounded-full border border-line px-2.5 py-1 text-[0.64rem] text-muted">
                {sessionsLoading ? "读取中" : `${sessions.length} 次`}
              </span>
            </div>
            <div className="mt-3">
              {sessionsLoading ? (
                <LoadingBlock label="正在读取练习记录…" />
              ) : sessionsError ? (
                <div
                  role="alert"
                  className="rounded-[14px] border border-clay/25 bg-clay-wash px-4 py-4 text-[0.76rem] leading-6 text-clay"
                >
                  <p>练习记录没有加载成功：{sessionsError}</p>
                  <button
                    type="button"
                    onClick={() => setSessionsReloadKey((key) => key + 1)}
                    className="mt-2 font-semibold underline underline-offset-4"
                  >
                    重新加载
                  </button>
                </div>
              ) : sessions.length === 0 ? (
                <div className="rounded-[16px] border border-dashed border-line-strong bg-paper px-4 py-7 text-center">
                  <span className="mx-auto grid size-11 place-items-center rounded-full border border-line bg-surface text-ink-soft">
                    <ListChecks className="size-5" aria-hidden="true" />
                  </span>
                  <p className="mt-3 font-serif text-[1.02rem] font-semibold text-ink">还没有练习记录</p>
                  <p className="mx-auto mt-1.5 max-w-[17rem] text-[0.72rem] leading-6 text-muted">
                    从左侧选择一种模式完成第一组练习，这里会留下每次作答的足迹。
                  </p>
                </div>
              ) : (
                <ul className="max-h-[34rem] divide-y divide-line overflow-y-auto pr-1">
                  {sessions.map((session) => (
                    <SessionRow key={session.id} session={session} />
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="rounded-[22px] border border-line bg-paper px-5 py-4">
            <p className="flex items-start gap-2 text-[0.73rem] leading-6 text-muted">
              <NotebookPen className="mt-1 size-3.5 shrink-0 text-accent" aria-hidden="true" />
              <span>
                做错的题会自动收进错题本，并按 1、3、7、14、30 天的间隔安排复习。
                <Link
                  to="/app/wrong-book"
                  className="ml-1 font-semibold text-ink-soft underline decoration-line-strong underline-offset-4 transition hover:text-accent"
                >
                  去错题本
                </Link>
              </span>
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function SessionRow({ session }: { session: PracticeSessionSummary }) {
  const completed = session.status === "completed";
  const answered = Math.min(session.correctCount + session.wrongCount, session.totalQuestions);
  const percent = accuracyPercent(session.correctCount, session.totalQuestions);
  const scoreLine = completed
    ? `得分 ${percent ?? 0}% · 答对 ${session.correctCount}/${session.totalQuestions}`
    : `已答 ${answered}/${session.totalQuestions} · 答对 ${session.correctCount} · 答错 ${session.wrongCount}`;
  return (
    <li>
      <Link to={`/app/practice/session/${session.id}`} className="group block py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.62rem] font-semibold",
                completed
                  ? "border-success/25 bg-success-wash text-success"
                  : "border-accent/30 bg-clay-wash text-accent",
              )}
            >
              <span
                className={cn("size-1.5 rounded-full", completed ? "bg-success" : "bg-accent")}
                aria-hidden="true"
              />
              {completed ? "已完成" : "进行中"}
            </span>
            <span className="text-[0.82rem] font-semibold text-ink">{session.isPoints ? "积分练习" : MODE_LABELS[session.mode]}</span>
          </div>
          <span className="text-[0.68rem] text-muted">{formatDateTime(session.startedAt)}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.7rem] leading-6 text-muted">
          <span>{session.subject?.name ?? "综合范围"}</span>
          <span aria-hidden="true" className="size-1 rounded-full bg-line-strong" />
          <span>{scoreLine}</span>
          {session.bestCombo > 0 ? (
            <>
              <span aria-hidden="true" className="size-1 rounded-full bg-line-strong" />
              <span>最佳连击 {session.bestCombo}</span>
            </>
          ) : null}
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 text-[0.72rem] font-semibold text-ink-soft">
          <span>{completed ? "查看完成情况与逐题解析" : "继续作答"}</span>
          <span className="inline-flex items-center gap-1 transition-colors group-hover:text-accent">
            打开
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </div>
      </Link>
    </li>
  );
}
