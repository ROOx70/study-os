import { isGuest, promptGuestLogin } from "../../../lib/guest";
import { ArrowLeft, FilePlus2, LoaderCircle, RefreshCw, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useToast } from "../../../app/ToastProvider";
import { Button, buttonStyles } from "../../../components/ui/Button";
import { Checkbox, Field, Input, Select, TextArea } from "../../../components/ui/Form";
import { ApiError } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import {
  EXAM_QUESTION_CAP,
  createExamPaper,
  listExamQuestionBank,
  listExamSubjects,
  type CreateExamPaperInput,
  type ExamAssemblyMode,
  type ExamBankQuestion,
  type ExamPaperItemInput,
  type ExamQuestionType,
  type ExamSubject,
} from "../../../lib/exams-api";
import {
  ASSEMBLY_MODE_DESCRIPTIONS,
  ASSEMBLY_MODE_LABELS,
  EXAM_TYPE_OPTIONS,
  ExamAlert,
  examErrorMessage,
  examTypeLabel,
} from "./exam-shared";

type FieldKey = "title" | "description" | "durationMinutes" | "count" | "perQuestionScore" | "selection";
type BuilderErrors = Partial<Record<FieldKey, string>>;

const MAX_MANUAL_QUESTIONS = 200;
const MIXED_MODES: ExamAssemblyMode[] = ["auto", "manual"];

/** Strict base-10 integer parsing for form inputs: no decimals, signs, or exponents. */
function parseIntegerInRange(raw: string, min: number, max: number): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value < min || value > max) return null;
  return value;
}

export function ExamBuilderPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("60");
  const [assemblyMode, setAssemblyMode] = useState<ExamAssemblyMode>("auto");

  // Automatic assembly settings
  const [subjectId, setSubjectId] = useState("");
  const [types, setTypes] = useState<ExamQuestionType[]>([]);
  const [count, setCount] = useState("10");
  const [perQuestionScore, setPerQuestionScore] = useState("5");

  // Subjects (also power the optional manual-picker filter)
  const [subjects, setSubjects] = useState<ExamSubject[]>([]);
  const [subjectsLoading, setSubjectsLoading] = useState(true);
  const [subjectsError, setSubjectsError] = useState("");
  const [subjectsReloadKey, setSubjectsReloadKey] = useState(0);

  // Manual question bank
  const [bankQuestions, setBankQuestions] = useState<ExamBankQuestion[]>([]);
  const [bankTotal, setBankTotal] = useState(0);
  const [bankLoaded, setBankLoaded] = useState(false);
  const [bankLoading, setBankLoading] = useState(false);
  const [bankError, setBankError] = useState("");
  const [bankSubjectFilter, setBankSubjectFilter] = useState("");
  const [bankSearch, setBankSearch] = useState("");
  const [selectedItems, setSelectedItems] = useState<Record<string, string>>({});
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});
  const bankLoadingRef = useRef(false);
  const bankLoadedRef = useRef(false);

  const [errors, setErrors] = useState<BuilderErrors>({});
  const [apiError, setApiError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSubjectsLoading(true);
    setSubjectsError("");
    listExamSubjects()
      .then((list) => {
        if (cancelled) return;
        setSubjects(list);
        setSubjectsLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSubjectsError(examErrorMessage(error, "科目列表暂时无法加载。"));
        setSubjectsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subjectsReloadKey]);

  const loadBank = useCallback(async () => {
    if (bankLoadingRef.current) return;
    bankLoadingRef.current = true;
    setBankLoading(true);
    setBankError("");
    try {
      const result = await listExamQuestionBank();
      bankLoadedRef.current = true;
      setBankQuestions(result.questions);
      setBankTotal(result.total);
      setBankLoaded(true);
    } catch (error) {
      setBankError(examErrorMessage(error, "题库暂时无法加载，请稍后再试。"));
    } finally {
      bankLoadingRef.current = false;
      setBankLoading(false);
    }
  }, []);

  useEffect(() => {
    if (assemblyMode !== "manual" || bankLoadedRef.current) return;
    void loadBank();
  }, [assemblyMode, loadBank]);

  const bankSubjects = useMemo(() => {
    const map = new Map<string, string>();
    for (const question of bankQuestions) map.set(question.subject.id, question.subject.name);
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [bankQuestions]);

  const filteredQuestions = useMemo(() => {
    const needle = bankSearch.trim().toLowerCase();
    return bankQuestions.filter((question) => {
      if (bankSubjectFilter && question.subject.id !== bankSubjectFilter) return false;
      if (needle && !question.stem.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [bankQuestions, bankSubjectFilter, bankSearch]);

  const selectedIds = Object.keys(selectedItems);
  const selectedCount = selectedIds.length;
  const manualTotalScore = selectedIds.reduce((sum, id) => sum + (parseIntegerInRange(selectedItems[id] ?? "", 1, 100) ?? 0), 0);

  const durationValue = parseIntegerInRange(durationMinutes, 1, 600);
  const autoCountValue = parseIntegerInRange(count, 1, 200);
  const autoScoreValue = parseIntegerInRange(perQuestionScore, 1, 100);
  const autoTotalScore = autoCountValue !== null && autoScoreValue !== null ? autoCountValue * autoScoreValue : null;

  const selectedSubjectName = subjects.find((subject) => subject.id === subjectId)?.name;

  function clearError(key: FieldKey) {
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function dismissApiError() {
    if (apiError) setApiError("");
  }

  function handleModeChange(mode: ExamAssemblyMode) {
    if (mode === assemblyMode) return;
    setAssemblyMode(mode);
    setErrors({});
    setItemErrors({});
    dismissApiError();
  }

  function toggleType(type: ExamQuestionType, checked: boolean) {
    setTypes((current) => {
      if (checked) return current.includes(type) ? current : [...current, type];
      return current.filter((item) => item !== type);
    });
    dismissApiError();
  }

  function toggleQuestion(questionId: string, checked: boolean) {
    clearError("selection");
    dismissApiError();
    if (checked) {
      if (questionId in selectedItems) return;
      if (selectedCount >= MAX_MANUAL_QUESTIONS) {
        showToast(`一份试卷最多选择 ${MAX_MANUAL_QUESTIONS} 道题。`, "warning");
        return;
      }
      setSelectedItems({ ...selectedItems, [questionId]: "5" });
      return;
    }
    const next = { ...selectedItems };
    delete next[questionId];
    setSelectedItems(next);
    setItemErrors((current) => {
      if (!(questionId in current)) return current;
      const nextErrors = { ...current };
      delete nextErrors[questionId];
      return nextErrors;
    });
  }

  function setItemScore(questionId: string, value: string) {
    setSelectedItems((current) => (questionId in current ? { ...current, [questionId]: value } : current));
    setItemErrors((current) => {
      if (!(questionId in current)) return current;
      const next = { ...current };
      delete next[questionId];
      return next;
    });
    clearError("selection");
    dismissApiError();
  }

  function clearSelection() {
    setSelectedItems({});
    setItemErrors({});
    clearError("selection");
    dismissApiError();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (isGuest()) return promptGuestLogin("登录或注册后可创建试卷。");

    const nextErrors: BuilderErrors = {};
    const trimmedTitle = title.trim();
    if (!trimmedTitle) nextErrors.title = "请输入试卷名称。";
    else if (trimmedTitle.length > 100) nextErrors.title = "试卷名称最多 100 个字符。";

    const trimmedDescription = description.trim();
    if (trimmedDescription.length > 500) nextErrors.description = "试卷说明最多 500 个字符。";

    const duration = parseIntegerInRange(durationMinutes, 1, 600);
    if (duration === null) nextErrors.durationMinutes = "考试时长需为 1–600 的整数。";

    const normalizedItems: ExamPaperItemInput[] = [];
    let autoCount: number | null = null;
    let autoScore: number | null = null;

    if (assemblyMode === "auto") {
      autoCount = parseIntegerInRange(count, 1, 200);
      if (autoCount === null) nextErrors.count = "抽题数量需为 1–200 的整数。";
      autoScore = parseIntegerInRange(perQuestionScore, 1, 100);
      if (autoScore === null) nextErrors.perQuestionScore = "每题分值需为 1–100 的整数。";
    } else {
      const entries = Object.entries(selectedItems);
      if (entries.length === 0) nextErrors.selection = "手动组卷至少需要选择一道题。";
      else if (entries.length > MAX_MANUAL_QUESTIONS) nextErrors.selection = `一份试卷最多选择 ${MAX_MANUAL_QUESTIONS} 道题。`;
      const nextItemErrors: Record<string, string> = {};
      for (const [questionId, rawScore] of entries) {
        const score = parseIntegerInRange(rawScore, 1, 100);
        if (score === null) nextItemErrors[questionId] = "分值需为 1–100 的整数。";
        else normalizedItems.push({ questionId, score });
      }
      setItemErrors(nextItemErrors);
      if (Object.keys(nextItemErrors).length > 0) {
        nextErrors.selection = "请检查已选题目的分值，需为 1–100 的整数。";
      }
    }

    setErrors(nextErrors);
    setApiError("");
    if (Object.keys(nextErrors).length > 0 || duration === null) return;

    const payload: CreateExamPaperInput = {
      title: trimmedTitle,
      description: trimmedDescription,
      durationMinutes: duration,
      assemblyMode,
    };
    if (assemblyMode === "auto") {
      if (subjectId) payload.subjectId = subjectId;
      if (types.length > 0) payload.types = types;
      if (autoCount !== null) payload.count = autoCount;
      if (autoScore !== null) payload.perQuestionScore = autoScore;
    } else {
      payload.items = normalizedItems;
    }

    setSubmitting(true);
    try {
      await createExamPaper(payload);
      showToast("试卷已创建，可以开始考试了。", "success");
      navigate("/app/exams");
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        const mapped: BuilderErrors = {};
        for (const key of ["title", "description", "durationMinutes", "count", "perQuestionScore"] as const) {
          const message = error.fieldErrors[key];
          if (message) mapped[key] = message;
        }
        const itemFieldMessage = Object.entries(error.fieldErrors).find(([key]) => key === "items" || key.startsWith("items."))?.[1];
        if (itemFieldMessage) mapped.selection = itemFieldMessage;
        if (Object.keys(mapped).length > 0) setErrors(mapped);
      }
      const message = examErrorMessage(error, "组卷失败，请稍后再试。");
      setApiError(message);
      showToast(message, "warning");
    } finally {
      setSubmitting(false);
    }
  }

  const summaryRows: { label: string; value: string }[] = [
    { label: "组卷方式", value: ASSEMBLY_MODE_LABELS[assemblyMode] },
    { label: "考试时长", value: durationValue !== null ? `${durationValue} 分钟` : "待填写" },
  ];
  if (assemblyMode === "auto") {
    summaryRows.push(
      { label: "抽题范围", value: subjectId ? selectedSubjectName ?? "指定科目" : "全部科目" },
      { label: "题型", value: types.length > 0 ? types.map((type) => examTypeLabel(type)).join("、") : "全部题型" },
      { label: "抽题数量", value: autoCountValue !== null ? `${autoCountValue} 题` : "待填写" },
      { label: "每题分值", value: autoScoreValue !== null ? `${autoScoreValue} 分` : "待填写" },
      { label: "预计总分", value: autoTotalScore !== null ? `${autoTotalScore} 分` : "待定" },
    );
  } else {
    summaryRows.push(
      { label: "已选题目", value: `${selectedCount} 题` },
      { label: "预计总分", value: selectedCount > 0 && manualTotalScore > 0 ? `${manualTotalScore} 分` : "待定" },
      { label: "题目来源", value: "在线题库 · 当前可用题目" },
    );
  }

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
        <p className="mt-5 font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">EXAMS / 新建试卷</p>
        <h1 className="mt-3 text-balance font-serif text-[clamp(2.1rem,4vw,3.8rem)] font-semibold leading-[1.12] tracking-[-0.045em] text-ink">
          先定规则，再开始作答<span className="text-accent">。</span>
        </h1>
        <p className="mt-3 max-w-2xl text-[0.85rem] leading-8 text-muted">
          自动组卷只需设置抽题条件；手动选题可以逐题挑选并设定分值。创建后会回到模拟考试列表，由你决定什么时候开始计时。
        </p>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-12 xl:gap-7">
        <form
          id="exam-builder-form"
          noValidate
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          className="flex min-w-0 flex-col gap-5 xl:col-span-8"
        >
          <section className="paper-panel rounded-[26px] p-5 sm:p-7" aria-labelledby="exam-basic-heading">
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-[0.6rem] tracking-[0.18em] text-accent">01</span>
              <h2 id="exam-basic-heading" className="font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink">
                基本信息
              </h2>
            </div>
            <p className="mt-1.5 text-[0.74rem] leading-6 text-muted">名称、说明和时长会显示在试卷卡片与考试页顶部。</p>

            <div className="mt-5 flex flex-col gap-5">
              <Field
                label="试卷名称"
                htmlFor="exam-title"
                error={errors.title}
                hint="给这份卷子起一个容易辨认的名字，最多 100 个字符。"
              >
                <Input
                  id="exam-title"
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    clearError("title");
                    dismissApiError();
                  }}
                  placeholder="例如：高等数学 · 第三章模拟测验"
                  maxLength={100}
                  autoComplete="off"
                  required
                  aria-required="true"
                  invalid={Boolean(errors.title)}
                />
              </Field>

              <Field
                label="试卷说明"
                htmlFor="exam-description"
                optional
                error={errors.description}
                hint="写一点考试范围或注意事项，最多 500 个字符。"
              >
                <TextArea
                  id="exam-description"
                  rows={2}
                  value={description}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    clearError("description");
                    dismissApiError();
                  }}
                  placeholder="例如：覆盖第一至第三章，重点检验概念理解与计算。"
                  maxLength={500}
                  className="min-h-[5.5rem]"
                  invalid={Boolean(errors.description)}
                />
              </Field>

              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  label="考试时长（分钟）"
                  htmlFor="exam-duration"
                  error={errors.durationMinutes}
                  hint="1–600 分钟，开始考试后倒计时不可暂停。"
                >
                  <Input
                    id="exam-duration"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={600}
                    step={1}
                    value={durationMinutes}
                    onChange={(event) => {
                      setDurationMinutes(event.target.value);
                      clearError("durationMinutes");
                      dismissApiError();
                    }}
                    invalid={Boolean(errors.durationMinutes)}
                  />
                </Field>
                <div className="hidden sm:flex sm:flex-col sm:justify-end sm:pb-1">
                  <p className="rounded-[12px] bg-paper px-3.5 py-3 text-[0.7rem] leading-6 text-muted">
                    交卷前可以随时修改答案；考试开始后，页面会按服务端时间倒计时。
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="paper-panel rounded-[26px] p-5 sm:p-7" aria-labelledby="exam-rules-heading">
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-[0.6rem] tracking-[0.18em] text-accent">02</span>
              <h2 id="exam-rules-heading" className="font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink">
                组卷规则
              </h2>
            </div>
            <p className="mt-1.5 text-[0.74rem] leading-6 text-muted">选择组卷方式，再设置对应的抽题条件或逐题挑选题目。</p>

            <fieldset className="mt-5">
              <legend className="text-[0.8rem] font-semibold tracking-[0.01em] text-ink-soft">组卷方式</legend>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {MIXED_MODES.map((mode) => {
                  const active = assemblyMode === mode;
                  return (
                    <label
                      key={mode}
                      className={cn(
                        "relative flex cursor-pointer items-start gap-3 rounded-[16px] border p-4 transition",
                        active
                          ? "border-accent bg-clay-wash/60"
                          : "border-line bg-surface-raised hover:border-line-strong",
                      )}
                    >
                      <input
                        type="radio"
                        name="exam-assembly-mode"
                        value={mode}
                        checked={active}
                        onChange={() => handleModeChange(mode)}
                        aria-label={ASSEMBLY_MODE_LABELS[mode]}
                        className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--accent)]"
                      />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-serif text-[1.05rem] font-semibold tracking-[-0.015em] text-ink">
                            {ASSEMBLY_MODE_LABELS[mode]}
                          </span>
                          <span className="rounded-full border border-line px-2 py-0.5 text-[0.6rem] text-muted">
                            {mode === "auto" ? "按规则抽题" : "逐题挑选"}
                          </span>
                        </span>
                        <span className="mt-1 block text-[0.72rem] leading-6 text-muted">
                          {ASSEMBLY_MODE_DESCRIPTIONS[mode]}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {assemblyMode === "auto" ? (
              <div className="mt-6 flex flex-col gap-5 border-t border-line pt-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field
                    label="科目"
                    htmlFor="exam-subject"
                    optional
                    hint="不选择时，从全部科目的题目中抽取。"
                  >
                    {subjectsLoading ? (
                      <div className="flex h-12 items-center gap-2 rounded-[10px] border border-line bg-surface-raised px-3.5 text-[0.8rem] text-muted">
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        正在加载科目…
                      </div>
                    ) : (
                      <Select
                        id="exam-subject"
                        value={subjectId}
                        onChange={(event) => {
                          setSubjectId(event.target.value);
                          dismissApiError();
                        }}
                        disabled={Boolean(subjectsError) && subjects.length === 0}
                      >
                        <option value="">不限科目</option>
                        {subjects.map((subject) => (
                          <option key={subject.id} value={subject.id}>
                            {subject.name}
                            {subject.counts ? `（${subject.counts.questions} 题）` : ""}
                          </option>
                        ))}
                      </Select>
                    )}
                    {subjectsError ? (
                      <p role="alert" className="text-[0.72rem] leading-5 text-clay">
                        {subjectsError}{" "}
                        <button
                          type="button"
                          onClick={() => setSubjectsReloadKey((key) => key + 1)}
                          className="font-semibold underline underline-offset-2"
                        >
                          重试
                        </button>
                      </p>
                    ) : null}
                  </Field>
                  <div className="hidden flex-col justify-end sm:flex">
                    <p className="rounded-[12px] bg-paper px-3.5 py-3 text-[0.7rem] leading-6 text-muted">
                      自动组卷会从当前账户的可用题目中随机抽取；符合条件的题目不足时，接口会返回当前可用题量。
                    </p>
                  </div>
                </div>

                <fieldset aria-describedby="exam-types-hint">
                  <legend className="text-[0.8rem] font-semibold tracking-[0.01em] text-ink-soft">题型（可多选）</legend>
                  <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3.5 sm:grid-cols-3">
                    {EXAM_TYPE_OPTIONS.map((option) => (
                      <Checkbox
                        key={option.value}
                        id={`exam-type-${option.value}`}
                        label={option.label}
                        checked={types.includes(option.value)}
                        onChange={(checked) => toggleType(option.value, checked)}
                      />
                    ))}
                  </div>
                  <p id="exam-types-hint" className="mt-2.5 text-[0.72rem] leading-5 text-muted">
                    不勾选表示包含全部题型。
                  </p>
                </fieldset>

                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="抽题数量" htmlFor="exam-count" error={errors.count} hint="1–200 道。">
                    <Input
                      id="exam-count"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={200}
                      step={1}
                      value={count}
                      onChange={(event) => {
                        setCount(event.target.value);
                        clearError("count");
                        dismissApiError();
                      }}
                      invalid={Boolean(errors.count)}
                    />
                  </Field>
                  <Field label="每题分值" htmlFor="exam-per-score" error={errors.perQuestionScore} hint="1–100 分。">
                    <Input
                      id="exam-per-score"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={100}
                      step={1}
                      value={perQuestionScore}
                      onChange={(event) => {
                        setPerQuestionScore(event.target.value);
                        clearError("perQuestionScore");
                        dismissApiError();
                      }}
                      invalid={Boolean(errors.perQuestionScore)}
                    />
                  </Field>
                </div>
              </div>
            ) : (
              <div className="mt-6 border-t border-line pt-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[0.8rem] font-semibold tracking-[0.01em] text-ink-soft">从题库选择题目</p>
                    <p className="mt-1 max-w-2xl text-[0.72rem] leading-6 text-muted">
                      勾选题目后可以调整本题分值（1–100，默认 5 分）。切换筛选不会丢失已经选中的题目。
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="rounded-full bg-clay-wash px-3 py-1 text-[0.68rem] font-semibold text-clay">
                      已选 {selectedCount} 题 · 合计 {manualTotalScore} 分
                    </span>
                    {selectedCount > 0 ? (
                      <button
                        type="button"
                        onClick={clearSelection}
                        className="rounded-full border border-line px-3 py-1 text-[0.66rem] font-semibold text-ink-soft transition hover:border-accent hover:text-accent"
                      >
                        清空选择
                      </button>
                    ) : null}
                  </div>
                </div>

                {errors.selection ? (
                  <ExamAlert className="mt-4" tone="error">
                    {errors.selection}
                  </ExamAlert>
                ) : null}

                <div className="paper-panel mt-4 overflow-hidden rounded-[22px]">
                  <div className="grid gap-2.5 border-b border-line p-3.5 sm:grid-cols-[minmax(0,1fr)_12rem] sm:p-4">
                    <Input
                      id="exam-bank-search"
                      leadingIcon={<Search aria-hidden="true" />}
                      placeholder="按题干搜索题目…"
                      aria-label="按题干搜索题目"
                      value={bankSearch}
                      onChange={(event) => setBankSearch(event.target.value)}
                      className="h-10 text-[0.8rem]"
                    />
                    <Select
                      id="exam-bank-subject"
                      aria-label="按科目筛选题目"
                      value={bankSubjectFilter}
                      onChange={(event) => setBankSubjectFilter(event.target.value)}
                      className="h-10 text-[0.8rem]"
                    >
                      <option value="">全部科目</option>
                      {bankSubjects.map((subject) => (
                        <option key={subject.id} value={subject.id}>
                          {subject.name}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {bankLoading ? (
                    <div role="status" className="flex items-center justify-center gap-2.5 px-4 py-10 text-[0.78rem] text-muted">
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      正在翻阅题库…
                    </div>
                  ) : bankError ? (
                    <div className="p-4">
                      <ExamAlert tone="error">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>{bankError}</span>
                          <Button variant="secondary" size="sm" onClick={() => void loadBank()}>
                            <RefreshCw className="size-3.5" aria-hidden="true" />
                            重新加载题库
                          </Button>
                        </div>
                      </ExamAlert>
                    </div>
                  ) : bankLoaded && bankQuestions.length === 0 ? (
                    <div className="px-4 py-10 text-center">
                      <p className="font-serif text-[1.15rem] font-semibold tracking-[-0.02em] text-ink">题库里还没有可用题目</p>
                      <p className="mx-auto mt-1.5 max-w-md text-[0.74rem] leading-7 text-muted">
                        先到在线题库添加或导入题目，再回来手动选题；也可以改用自动组卷（同样需要题库里有题）。
                      </p>
                      <Link to="/app/questions" className={buttonStyles({ variant: "secondary", size: "sm", className: "mt-4" })}>
                        去在线题库添加题目
                      </Link>
                    </div>
                  ) : bankLoaded ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper/60 px-4 py-2.5 text-[0.68rem] text-muted">
                        <span>
                          {bankTotal > bankQuestions.length
                            ? `题库共 ${bankTotal} 道，当前最多加载前 ${bankQuestions.length} 道（上限 ${EXAM_QUESTION_CAP} 道）`
                            : `题库中共 ${bankQuestions.length} 道可用题目`}
                        </span>
                        <span>当前筛选显示 {filteredQuestions.length} 道</span>
                      </div>
                      {bankTotal > bankQuestions.length ? (
                        <div className="border-b border-line px-4 py-3">
                          <ExamAlert tone="info">
                            题目超过 {EXAM_QUESTION_CAP} 道时，手动选题只列出前 {EXAM_QUESTION_CAP} 道。可以改用自动组卷，或先到在线题库整理题目。
                          </ExamAlert>
                        </div>
                      ) : null}
                      {filteredQuestions.length === 0 ? (
                        <div className="px-4 py-10 text-center">
                          <p className="text-[0.82rem] font-semibold text-ink">没有符合筛选条件的题目</p>
                          <p className="mt-1.5 text-[0.74rem] text-muted">试试清空搜索关键词，或切换到其他科目。</p>
                          <button
                            type="button"
                            onClick={() => {
                              setBankSearch("");
                              setBankSubjectFilter("");
                            }}
                            className="mt-3 rounded-full border border-line px-3.5 py-1.5 text-[0.7rem] font-semibold text-ink-soft transition hover:border-accent hover:text-accent"
                          >
                            清空筛选
                          </button>
                        </div>
                      ) : (
                        <ul className="max-h-[42rem] divide-y divide-line overflow-y-auto">
                          {filteredQuestions.map((question, index) => {
                            const isSelected = question.id in selectedItems;
                            const scoreId = `exam-item-score-${question.id}`;
                            const checkboxId = `exam-item-check-${question.id}`;
                            return (
                              <li
                                key={question.id}
                                className={cn(
                                  "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-3 px-4 py-4 transition sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4",
                                  isSelected && "bg-clay-wash/40",
                                )}
                              >
                                <input
                                  id={checkboxId}
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(event) => toggleQuestion(question.id, event.target.checked)}
                                  className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--accent)]"
                                />
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.66rem]">
                                    <span className="rounded-full border border-line bg-paper px-2 py-0.5 font-semibold text-ink-soft">
                                      {examTypeLabel(question.type)}
                                    </span>
                                    <span className="text-muted">{question.subject.name}</span>
                                    {typeof question.difficulty === "number" ? (
                                      <span className="text-muted">难度 {question.difficulty}</span>
                                    ) : null}
                                    <span className="font-mono text-[0.58rem] text-muted/80">
                                      #{String(index + 1).padStart(3, "0")}
                                    </span>
                                  </div>
                                  <label
                                    htmlFor={checkboxId}
                                    className="mt-2 line-clamp-3 block cursor-pointer whitespace-pre-wrap text-[0.84rem] leading-7 text-ink"
                                  >
                                    {question.stem}
                                  </label>
                                  {question.options.length > 0 ? (
                                    <p className="mt-1 line-clamp-1 text-[0.7rem] leading-5 text-muted">
                                      {question.options.map((option) => `${option.key}. ${option.content}`).join("　")}
                                    </p>
                                  ) : null}
                                </div>
                                <div className="col-start-2 flex flex-col gap-1.5 sm:col-start-auto sm:items-end">
                                  <label htmlFor={scoreId} className="text-[0.66rem] font-semibold text-muted">
                                    本题分值
                                  </label>
                                  <div className="w-[6.2rem]">
                                    <Input
                                      id={scoreId}
                                      type="number"
                                      inputMode="numeric"
                                      min={1}
                                      max={100}
                                      step={1}
                                      value={selectedItems[question.id] ?? "5"}
                                      onChange={(event) => setItemScore(question.id, event.target.value)}
                                      disabled={!isSelected}
                                      invalid={Boolean(itemErrors[question.id])}
                                      className="h-9 px-2 text-center text-[0.82rem]"
                                    />
                                  </div>
                                  {itemErrors[question.id] ? (
                                    <p role="alert" className="max-w-[10rem] text-[0.66rem] leading-5 text-clay">
                                      {itemErrors[question.id]}
                                    </p>
                                  ) : null}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </>
                  ) : null}
                </div>
              </div>
            )}
          </section>

          {apiError ? <ExamAlert tone="error">{apiError}</ExamAlert> : null}

          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <Link to="/app/exams" className={buttonStyles({ variant: "ghost", size: "md" })}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              返回模拟考试
            </Link>
            <div className="flex flex-col items-stretch gap-1.5 sm:items-end">
              <Button type="submit" variant="primary" size="lg" disabled={submitting}>
                {submitting ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FilePlus2 className="size-4" aria-hidden="true" />
                )}
                {submitting ? "正在组卷…" : "创建试卷"}
              </Button>
              <p className="text-[0.68rem] leading-5 text-muted">创建后回到列表，不会立即开始计时。</p>
            </div>
          </div>
        </form>

        <aside className="xl:sticky xl:top-[calc(var(--header-height)+1.25rem)] xl:col-span-4" aria-label="组卷摘要">
          <section className="paper-panel relative overflow-hidden rounded-[24px] p-5 sm:p-6" aria-labelledby="exam-summary-heading">
            <span className="absolute right-0 top-0 h-1.5 w-20 rounded-bl-[12px] bg-highlight" aria-hidden="true" />
            <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-muted">SUMMARY / 组卷摘要</p>
            <h2 id="exam-summary-heading" className="mt-2 font-serif text-[1.3rem] font-semibold tracking-[-0.025em] text-ink">
              这份卷子会是什么样
            </h2>
            <dl className="mt-4 divide-y divide-line border-y border-line">
              {summaryRows.map((row) => (
                <div key={row.label} className="flex items-start justify-between gap-4 py-3">
                  <dt className="shrink-0 text-[0.72rem] text-muted">{row.label}</dt>
                  <dd className="break-words text-right text-[0.78rem] font-semibold leading-6 text-ink">{row.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[0.72rem] leading-6 text-muted">
              自动组卷每份 1–200 道，手动选题每份最多 200 道。考试开始后倒计时不可暂停，到点系统会自动交卷。
            </p>
          </section>

          <div className="mt-4 rounded-[16px] border border-line bg-paper px-4 py-3.5 text-[0.72rem] leading-6 text-muted">
            <p className="font-semibold text-ink-soft">组卷之前</p>
            <p className="mt-1">
              考试题目来自你的在线题库，仅使用当前可用的题目；已归档的题目不会出现在试卷里。
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
