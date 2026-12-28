import { isGuest, promptGuestLogin } from "../../../lib/guest";
import { ExternalLink, LoaderCircle, Plus, Save, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useToast } from "../../../app/ToastProvider";
import { Button, buttonStyles } from "../../../components/ui/Button";
import { Field, Input, Select, TextArea } from "../../../components/ui/Form";
import { ApiError } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import {
  createQuestion,
  flattenChapters,
  getErrorMessage,
  getQuestion,
  getSubjectDetail,
  listSubjects,
  updateQuestion,
  type FlatChapter,
  type KnowledgePoint,
  type Question,
  type QuestionInput,
  type QuestionType,
  type SubjectListItem,
} from "../../../lib/content-api";
import {
  ContentHeader,
  DIFFICULTY_OPTIONS,
  ErrorBlock,
  InlineAlert,
  LoadingBlock,
  OPTION_KEYS,
  parseAnswerLines,
  parseTagInput,
  TRUE_FALSE_OPTIONS,
  TYPE_OPTIONS,
} from "./shared";

const MAX_TAGS = 10;
const MAX_TAG_LENGTH = 24;
const MAX_KNOWLEDGE_POINTS = 12;

type EditorForm = {
  type: QuestionType;
  stem: string;
  options: { key: string; content: string }[];
  correctKeys: string[];
  acceptedAnswersText: string;
  referenceAnswer: string;
  rubric: string;
  explanation: string;
  subjectId: string;
  chapterId: string;
  knowledgePointIds: string[];
  tagsText: string;
  difficulty: number;
  source: string;
};

type EditorErrors = Partial<
  Record<
    | "type"
    | "stem"
    | "options"
    | "correctKeys"
    | "acceptedAnswers"
    | "referenceAnswer"
    | "rubric"
    | "explanation"
    | "subjectId"
    | "chapterId"
    | "knowledgePointIds"
    | "tags"
    | "difficulty"
    | "source",
    string
  >
>;

const EDITOR_ERROR_KEYS: (keyof EditorErrors)[] = [
  "type",
  "stem",
  "options",
  "correctKeys",
  "acceptedAnswers",
  "referenceAnswer",
  "rubric",
  "explanation",
  "subjectId",
  "chapterId",
  "knowledgePointIds",
  "tags",
  "difficulty",
  "source",
];

function optionKeyAt(index: number): string {
  return OPTION_KEYS[index] ?? String.fromCharCode(65 + index);
}

function defaultOptions(): { key: string; content: string }[] {
  return OPTION_KEYS.slice(0, 4).map((key) => ({ key, content: "" }));
}

function createDefaultForm(subjectId: string, chapterId: string): EditorForm {
  return {
    type: "single_choice",
    stem: "",
    options: defaultOptions(),
    correctKeys: [],
    acceptedAnswersText: "",
    referenceAnswer: "",
    rubric: "",
    explanation: "",
    subjectId,
    chapterId,
    knowledgePointIds: [],
    tagsText: "",
    difficulty: 3,
    source: "",
  };
}

function optionsForEditing(question: Question): { key: string; content: string }[] {
  if (question.type === "true_false") return TRUE_FALSE_OPTIONS.map((option) => ({ ...option }));
  if (question.type === "single_choice" || question.type === "multiple_choice") {
    if (question.options.length >= 2) {
      const existing = question.options.slice(0, OPTION_KEYS.length);
      const existingKeys = existing.map((option) => option.key);
      const keysAreValid =
        existingKeys.every((key) => /^[A-H]$/.test(key)) && new Set(existingKeys).size === existingKeys.length;
      // Keep the original keys when they are already valid so correct answers never shift.
      return existing.map((option, index) => ({
        key: keysAreValid ? option.key : optionKeyAt(index),
        content: option.content,
      }));
    }
    return OPTION_KEYS.slice(0, 4).map((key, index) => ({
      key,
      content: question.options[index]?.content ?? "",
    }));
  }
  return defaultOptions();
}

function formFromQuestion(question: Question): EditorForm {
  return {
    type: question.type,
    stem: question.stem,
    options: optionsForEditing(question),
    correctKeys:
      question.type === "true_false"
        ? question.correctKeys.filter((key) => key === "A" || key === "B").slice(0, 1)
        : question.correctKeys,
    acceptedAnswersText: question.acceptedAnswers.join("\n"),
    referenceAnswer: question.referenceAnswer,
    rubric: question.rubric,
    explanation: question.explanation,
    subjectId: question.subject.id,
    chapterId: question.chapter?.id ?? "",
    knowledgePointIds: question.knowledgePoints.map((point) => point.id),
    tagsText: question.tags.map((tag) => tag.name).join("，"),
    difficulty: question.difficulty,
    source: question.source,
  };
}

function pointAllowedForChapter(point: KnowledgePoint, chapterId: string): boolean {
  return !chapterId || !point.chapterId || point.chapterId === chapterId;
}

function validateForm(form: EditorForm): { errors: EditorErrors; payload: QuestionInput | null } {
  const errors: EditorErrors = {};
  const stem = form.stem.trim();
  const explanation = form.explanation.trim();
  const source = form.source.trim();

  if (!stem) errors.stem = "请输入题干。";
  else if (stem.length > 10000) errors.stem = "题干最多 10000 个字符。";
  if (explanation.length > 10000) errors.explanation = "答案解析最多 10000 个字符。";
  if (source.length > 160) errors.source = "题目来源最多 160 个字符。";
  if (!form.subjectId) errors.subjectId = "请选择所属科目。";
  if (!Number.isInteger(form.difficulty) || form.difficulty < 1 || form.difficulty > 5) {
    errors.difficulty = "难度必须是 1–5 的整数。";
  }

  const tags = parseTagInput(form.tagsText);
  if (tags.length > MAX_TAGS) errors.tags = `标签最多 ${MAX_TAGS} 个，请删减后再保存。`;
  else if (tags.some((tag) => tag.length > MAX_TAG_LENGTH)) {
    errors.tags = `每个标签最多 ${MAX_TAG_LENGTH} 个字符。`;
  }
  if (new Set(form.knowledgePointIds).size > MAX_KNOWLEDGE_POINTS) {
    errors.knowledgePointIds = `最多关联 ${MAX_KNOWLEDGE_POINTS} 个知识点。`;
  }

  let options: { key: string; content: string }[] = [];
  let correctKeys: string[] = [];
  let acceptedAnswers: string[] = [];
  let referenceAnswer = "";
  let rubric = "";

  if (form.type === "single_choice" || form.type === "multiple_choice" || form.type === "true_false") {
    const sourceOptions = form.type === "true_false" ? TRUE_FALSE_OPTIONS : form.options;
    options = sourceOptions.map((option) => ({
      key: option.key.trim().toUpperCase(),
      content: option.content.trim(),
    }));
    if (options.length < 2 || options.length > 8) errors.options = "需要设置 2–8 个选项。";
    else if (options.some((option) => !option.content)) errors.options = "请填写所有选项的内容。";
    else if (options.some((option) => option.content.length > 2000)) {
      errors.options = "单个选项内容最多 2000 个字符。";
    } else if (new Set(options.map((option) => option.key)).size !== options.length) {
      errors.options = "选项标号不能重复。";
    }
    const optionKeys = new Set(options.map((option) => option.key));
    const requestedKeys = [...new Set(form.correctKeys.map((key) => key.trim().toUpperCase()))];
    correctKeys = requestedKeys.filter((key) => optionKeys.has(key)).sort();
    if (requestedKeys.length === 0) errors.correctKeys = "请设置正确答案。";
    else if (requestedKeys.some((key) => !optionKeys.has(key))) {
      errors.correctKeys = "正确答案必须来自已设置的选项。";
    } else if (form.type !== "multiple_choice" && correctKeys.length !== 1) {
      errors.correctKeys = "单选题和判断题只能设置一个正确答案。";
    }
  } else if (form.type === "fill_blank") {
    acceptedAnswers = parseAnswerLines(form.acceptedAnswersText);
    if (acceptedAnswers.length === 0) errors.acceptedAnswers = "至少填写一个可接受答案。";
    else if (acceptedAnswers.length > 20) errors.acceptedAnswers = "最多填写 20 个可接受答案。";
    else if (acceptedAnswers.some((answer) => answer.length > 500)) {
      errors.acceptedAnswers = "单个答案最多 500 个字符。";
    }
  } else {
    referenceAnswer = form.referenceAnswer.trim();
    rubric = form.rubric.trim();
    if (!referenceAnswer) errors.referenceAnswer = "请填写参考答案。";
    else if (referenceAnswer.length > 10000) errors.referenceAnswer = "参考答案最多 10000 个字符。";
    if (rubric.length > 5000) errors.rubric = "评分要点最多 5000 个字符。";
  }

  if (Object.keys(errors).length > 0 || !form.subjectId) return { errors, payload: null };

  return {
    errors,
    payload: {
      type: form.type,
      stem,
      explanation,
      difficulty: form.difficulty,
      source,
      subjectId: form.subjectId,
      chapterId: form.chapterId || null,
      knowledgePointIds: [...new Set(form.knowledgePointIds)],
      tags,
      options,
      correctKeys,
      acceptedAnswers,
      referenceAnswer,
      rubric,
    },
  };
}

export function QuestionEditorPage() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const questionId = params.questionId ?? params.id ?? "";
  const isEdit = questionId.length > 0;

  const [form, setForm] = useState<EditorForm>(() =>
    isEdit
      ? createDefaultForm("", "")
      : createDefaultForm(searchParams.get("subjectId") ?? "", searchParams.get("chapterId") ?? ""),
  );
  const [errors, setErrors] = useState<EditorErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [subjects, setSubjects] = useState<SubjectListItem[]>([]);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState("");
  const [bootToken, setBootToken] = useState(0);

  const [chapters, setChapters] = useState<FlatChapter[]>([]);
  const [knowledgePoints, setKnowledgePoints] = useState<KnowledgePoint[]>([]);
  const [subjectDataLoading, setSubjectDataLoading] = useState(false);
  const [subjectDataError, setSubjectDataError] = useState("");
  const [subjectDataToken, setSubjectDataToken] = useState(0);

  const subjectId = form.subjectId;

  /* ---- Initial data: subject list, plus the existing question when editing ---- */
  useEffect(() => {
    let active = true;
    setBootLoading(true);
    setBootError("");
    (async () => {
      try {
        const [subjectList, existing] = await Promise.all([
          listSubjects(),
          isEdit ? getQuestion(questionId) : Promise.resolve(null),
        ]);
        if (!active) return;
        setSubjects(subjectList);
        if (existing) {
          setForm(formFromQuestion(existing));
          setErrors({});
          setFormError("");
        } else if (!isEdit) {
          setForm((current) => {
            if (current.subjectId && !subjectList.some((subject) => subject.id === current.subjectId)) {
              return { ...current, subjectId: "", chapterId: "", knowledgePointIds: [] };
            }
            return current;
          });
        }
      } catch (cause) {
        if (active) setBootError(getErrorMessage(cause));
      } finally {
        if (active) setBootLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isEdit, questionId, bootToken]);

  /* ---- Chapters and knowledge points follow the selected subject ---- */
  useEffect(() => {
    if (!subjectId) {
      setChapters([]);
      setKnowledgePoints([]);
      setSubjectDataLoading(false);
      setSubjectDataError("");
      return;
    }
    let active = true;
    setSubjectDataLoading(true);
    setSubjectDataError("");
    setChapters([]);
    setKnowledgePoints([]);
    getSubjectDetail(subjectId)
      .then((detail) => {
        if (!active) return;
        const flat = flattenChapters(detail.chapters);
        setChapters(flat);
        setKnowledgePoints(detail.knowledgePoints);
        setForm((current) => {
          if (current.subjectId !== subjectId) return current;
          let next = current;
          if (next.chapterId && !flat.some((chapter) => chapter.id === next.chapterId)) {
            next = { ...next, chapterId: "" };
          }
          const validIds = new Set(detail.knowledgePoints.map((point) => point.id));
          const kept = next.knowledgePointIds.filter((id) => validIds.has(id));
          if (kept.length !== next.knowledgePointIds.length) next = { ...next, knowledgePointIds: kept };
          return next;
        });
      })
      .catch((cause) => {
        if (active) setSubjectDataError(getErrorMessage(cause));
      })
      .finally(() => {
        if (active) setSubjectDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, [subjectId, subjectDataToken]);

  const chapterNameById = useMemo(
    () => new Map(chapters.map((chapter) => [chapter.id, chapter.name])),
    [chapters],
  );

  const isChoiceType = form.type === "single_choice" || form.type === "multiple_choice";

  function clearFieldError(key: keyof EditorErrors) {
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
    setFormError("");
  }

  function clearErrors(keys: (keyof EditorErrors)[]) {
    setErrors((current) => {
      if (!keys.some((key) => current[key])) return current;
      const next = { ...current };
      for (const key of keys) delete next[key];
      return next;
    });
    setFormError("");
  }

  function handleTypeChange(nextType: QuestionType) {
    setForm((current) => {
      if (nextType === current.type) return current;
      let nextOptions = current.options;
      let nextCorrect: string[] = [];
      if (nextType === "true_false") {
        nextOptions = TRUE_FALSE_OPTIONS.map((option) => ({ ...option }));
        const firstValid = current.correctKeys.find((key) => key === "A" || key === "B");
        nextCorrect = firstValid ? [firstValid] : [];
      } else if (nextType === "single_choice" || nextType === "multiple_choice") {
        const fromChoice = current.type === "single_choice" || current.type === "multiple_choice";
        const source =
          fromChoice && current.options.length >= 2 ? current.options : defaultOptions();
        const keyMap = new Map(
          current.options
            .slice(0, OPTION_KEYS.length)
            .map((option, index) => [option.key, optionKeyAt(index)] as const),
        );
        nextOptions = source
          .slice(0, OPTION_KEYS.length)
          .map((option, index) => ({ key: optionKeyAt(index), content: option.content }));
        if (fromChoice) {
          const filtered = current.correctKeys
            .map((key) => keyMap.get(key))
            .filter((key): key is string => Boolean(key));
          nextCorrect = nextType === "single_choice" ? filtered.slice(0, 1) : filtered;
        }
      }
      return { ...current, type: nextType, options: nextOptions, correctKeys: nextCorrect };
    });
    clearErrors(["type", "options", "correctKeys"]);
  }

  function handleSubjectChange(value: string) {
    setForm((current) => ({
      ...current,
      subjectId: value,
      chapterId: "",
      knowledgePointIds: [],
    }));
    clearErrors(["subjectId", "chapterId", "knowledgePointIds"]);
  }

  function handleChapterChange(value: string) {
    setForm((current) => {
      const allowedIds = new Set(
        knowledgePoints.filter((point) => pointAllowedForChapter(point, value)).map((point) => point.id),
      );
      return {
        ...current,
        chapterId: value,
        knowledgePointIds: current.knowledgePointIds.filter((id) => allowedIds.has(id)),
      };
    });
    clearErrors(["chapterId", "knowledgePointIds"]);
  }

  function toggleKnowledgePoint(id: string, disabled: boolean) {
    if (disabled) return;
    const alreadySelected = form.knowledgePointIds.includes(id);
    if (!alreadySelected && form.knowledgePointIds.length >= MAX_KNOWLEDGE_POINTS) {
      setErrors((current) => ({
        ...current,
        knowledgePointIds: `最多关联 ${MAX_KNOWLEDGE_POINTS} 个知识点。`,
      }));
      return;
    }
    setForm((current) => {
      const exists = current.knowledgePointIds.includes(id);
      return {
        ...current,
        knowledgePointIds: exists
          ? current.knowledgePointIds.filter((item) => item !== id)
          : [...current.knowledgePointIds, id],
      };
    });
    clearFieldError("knowledgePointIds");
  }

  function updateOption(index: number, content: string) {
    setForm((current) => ({
      ...current,
      options: current.options.map((option, optionIndex) =>
        optionIndex === index ? { ...option, content } : option,
      ),
    }));
    clearFieldError("options");
  }

  function addOption() {
    setForm((current) => {
      if (current.options.length >= OPTION_KEYS.length) return current;
      return {
        ...current,
        options: [...current.options, { key: optionKeyAt(current.options.length), content: "" }],
      };
    });
    clearFieldError("options");
  }

  function removeOption(index: number) {
    setForm((current) => {
      if (current.options.length <= 2) return current;
      const removed = current.options[index];
      if (!removed) return current;
      const remaining = current.options.filter((_, optionIndex) => optionIndex !== index);
      const nextOptions = remaining.map((option, optionIndex) => ({
        key: optionKeyAt(optionIndex),
        content: option.content,
      }));
      const nextCorrect = current.correctKeys.flatMap((key) => {
        const oldIndex = current.options.findIndex((option) => option.key === key);
        if (oldIndex < 0 || oldIndex === index) return [];
        return [optionKeyAt(oldIndex > index ? oldIndex - 1 : oldIndex)];
      });
      return { ...current, options: nextOptions, correctKeys: [...new Set(nextCorrect)] };
    });
    clearErrors(["options", "correctKeys"]);
  }

  function setSingleCorrectKey(key: string) {
    setForm((current) => ({ ...current, correctKeys: [key] }));
    clearFieldError("correctKeys");
  }

  function toggleCorrectKey(key: string) {
    setForm((current) => ({
      ...current,
      correctKeys: current.correctKeys.includes(key)
        ? current.correctKeys.filter((item) => item !== key)
        : [...current.correctKeys, key].sort(),
    }));
    clearFieldError("correctKeys");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (isGuest()) return promptGuestLogin("登录或注册后可保存题目到你的题库。");
    const { errors: nextErrors, payload } = validateForm(form);
    setErrors(nextErrors);
    setFormError("");
    if (!payload) {
      setFormError("请检查标出的内容后再保存。");
      return;
    }
    setSaving(true);
    try {
      if (isEdit) await updateQuestion(questionId, payload);
      else await createQuestion(payload);
      showToast(isEdit ? "题目已更新。" : "题目已创建并加入题库。", "success");
      navigate("/app/questions");
    } catch (cause) {
      if (cause instanceof ApiError && cause.fieldErrors) {
        const mapped: EditorErrors = {};
        for (const key of EDITOR_ERROR_KEYS) {
          const entry = Object.entries(cause.fieldErrors).find(
            ([path]) => path === key || path.startsWith(`${key}.`),
          );
          if (entry?.[1]) mapped[key] = entry[1];
        }
        if (Object.keys(mapped).length > 0) setErrors((current) => ({ ...current, ...mapped }));
      }
      setFormError(getErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  const header = (
    <ContentHeader
      kicker={isEdit ? "QUESTION EDITOR / 编辑题目" : "QUESTION EDITOR / 新建题目"}
      backTo="/app/questions"
      backLabel="返回在线题库"
      title={
        <>
          {isEdit ? "编辑题目" : "新建题目"}
          <span className="text-accent">。</span>
        </>
      }
      description="把题干、答案与解析写清楚，再把它放回所属的科目、章节与知识点。保存后会返回在线题库。"
    />
  );

  if (bootLoading || bootError) {
    return (
      <div className="page-stack page-enter">
        {header}
        {bootLoading ? (
          <LoadingBlock label={isEdit ? "正在读取题目…" : "正在准备题目编辑器…"} />
        ) : (
          <ErrorBlock message={bootError} onRetry={() => setBootToken((token) => token + 1)} />
        )}
      </div>
    );
  }

  return (
    <div className="page-stack page-enter">
      {header}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="grid items-start gap-6 xl:grid-cols-12 xl:gap-7"
      >
        <div className="flex min-w-0 flex-col gap-6 xl:col-span-8">
          <section className="paper-panel rounded-[26px]" aria-label="题目内容">
            <div className="flex flex-col gap-6 px-5 py-6 sm:px-7 sm:py-7">
              <div>
                <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">
                  01 / CONTENT
                </p>
                <h2 className="mt-1.5 font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink">
                  题干与答案
                </h2>
                <p className="mt-1.5 text-[0.74rem] leading-6 text-muted">
                  先选择题型，再写清题目与评分依据。不同题型会显示对应的答案设置。
                </p>
              </div>

              <Field label="题型" htmlFor="question-type" error={errors.type}>
                <Select
                  id="question-type"
                  value={form.type}
                  onChange={(event) => handleTypeChange(event.target.value as QuestionType)}
                  invalid={Boolean(errors.type)}
                >
                  {TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field
                label="题干"
                htmlFor="question-stem"
                error={errors.stem}
                hint="支持换行，最多 10000 个字符。"
              >
                <TextArea
                  id="question-stem"
                  value={form.stem}
                  onChange={(event) => {
                    const value = event.target.value;
                    setForm((current) => ({ ...current, stem: value }));
                    clearFieldError("stem");
                  }}
                  placeholder="输入题干内容…"
                  rows={6}
                  maxLength={10000}
                  invalid={Boolean(errors.stem)}
                />
              </Field>

              {isChoiceType ? (
                <fieldset className="flex flex-col gap-3">
                  <legend className="text-[0.8rem] font-semibold tracking-[0.01em] text-ink-soft">
                    选项与正确答案
                  </legend>
                  <p className="text-[0.72rem] leading-5 text-muted">
                    至少 2 个、最多 8 个选项。选择（或多选）正确选项；题目选项会按 A–H 自动排序。
                  </p>
                  <div className="flex flex-col gap-2.5">
                    {form.options.map((option, index) => {
                      const isCorrect = form.correctKeys.includes(option.key);
                      const inputType = form.type === "multiple_choice" ? "checkbox" : "radio";
                      return (
                        <div
                          key={option.key}
                          className={cn(
                            "rounded-[12px] border p-2.5 transition",
                            isCorrect
                              ? "border-success/35 bg-success-wash/40"
                              : "border-line bg-surface-raised/60",
                          )}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={cn(
                                "grid size-8 shrink-0 place-items-center rounded-full border text-[0.72rem] font-bold leading-none",
                                isCorrect
                                  ? "border-success/40 bg-success text-on-primary"
                                  : "border-line bg-paper text-ink-soft",
                              )}
                              aria-hidden="true"
                            >
                              {option.key}
                            </span>
                            <Input
                              aria-label={`选项 ${option.key} 的内容`}
                              value={option.content}
                              onChange={(event) => updateOption(index, event.target.value)}
                              placeholder={`选项 ${option.key} 的内容`}
                              invalid={Boolean(errors.options) && !option.content.trim()}
                              maxLength={2000}
                              className="min-w-0 flex-1"
                            />
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface-raised px-2.5 py-1.5 text-[0.7rem] font-semibold text-ink-soft transition hover:border-line-strong">
                              <input
                                type={inputType}
                                name="question-correct-option"
                                checked={isCorrect}
                                onChange={() =>
                                  form.type === "multiple_choice"
                                    ? toggleCorrectKey(option.key)
                                    : setSingleCorrectKey(option.key)
                                }
                                className="size-3.5 accent-[var(--accent)]"
                              />
                              {form.type === "multiple_choice" ? "设为正确选项" : "设为正确答案"}
                            </label>
                            <button
                              type="button"
                              onClick={() => removeOption(index)}
                              disabled={form.options.length <= 2}
                              aria-label={`移除选项 ${option.key}`}
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[0.7rem] font-semibold text-muted transition hover:bg-clay-wash hover:text-clay disabled:pointer-events-none disabled:opacity-35"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              移除
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {errors.options ? (
                    <p role="alert" className="text-[0.74rem] leading-5 text-clay">
                      {errors.options}
                    </p>
                  ) : null}
                  {errors.correctKeys ? (
                    <p role="alert" className="text-[0.74rem] leading-5 text-clay">
                      {errors.correctKeys}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={addOption}
                      disabled={form.options.length >= OPTION_KEYS.length}
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      添加选项
                    </Button>
                    <span className="text-[0.7rem] text-muted">
                      已设置 {form.options.length} / {OPTION_KEYS.length} 个选项，标号按顺序自动排列。
                    </span>
                  </div>
                </fieldset>
              ) : form.type === "true_false" ? (
                <fieldset className="flex flex-col gap-3">
                  <legend className="text-[0.8rem] font-semibold tracking-[0.01em] text-ink-soft">
                    判断题答案
                  </legend>
                  <p className="text-[0.72rem] leading-5 text-muted">
                    判断题固定为 A「正确」、B「错误」，请选择唯一正确答案。
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {TRUE_FALSE_OPTIONS.map((option) => {
                      const checked = form.correctKeys[0] === option.key;
                      return (
                        <label
                          key={option.key}
                          className={cn(
                            "flex cursor-pointer items-center gap-3 rounded-[12px] border px-3.5 py-3 text-[0.84rem] transition",
                            checked
                              ? "border-success/40 bg-success-wash/60 text-ink"
                              : "border-line bg-surface-raised text-ink-soft hover:border-line-strong",
                          )}
                        >
                          <input
                            type="radio"
                            name="question-true-false-answer"
                            checked={checked}
                            onChange={() => setSingleCorrectKey(option.key)}
                            className="size-4 accent-[var(--accent)]"
                          />
                          <span className="font-semibold">
                            {option.key} · {option.content}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {errors.correctKeys ? (
                    <p role="alert" className="text-[0.74rem] leading-5 text-clay">
                      {errors.correctKeys}
                    </p>
                  ) : null}
                </fieldset>
              ) : form.type === "fill_blank" ? (
                <Field
                  label="可接受答案"
                  htmlFor="question-accepted-answers"
                  error={errors.acceptedAnswers}
                  hint="每行填写一个可接受答案，最多 20 个。判分时会忽略大小写、空格与常见标点差异。"
                >
                  <TextArea
                    id="question-accepted-answers"
                    value={form.acceptedAnswersText}
                    onChange={(event) => {
                      const value = event.target.value;
                      setForm((current) => ({ ...current, acceptedAnswersText: value }));
                      clearFieldError("acceptedAnswers");
                    }}
                    placeholder={"每行一个答案，例如：\n质数\n素数"}
                    rows={4}
                    invalid={Boolean(errors.acceptedAnswers)}
                  />
                </Field>
              ) : (
                <>
                  <Field
                    label="参考答案"
                    htmlFor="question-reference-answer"
                    error={errors.referenceAnswer}
                    hint="写出完整、可对照的参考答案，最多 10000 个字符。"
                  >
                    <TextArea
                      id="question-reference-answer"
                      value={form.referenceAnswer}
                      onChange={(event) => {
                        const value = event.target.value;
                        setForm((current) => ({ ...current, referenceAnswer: value }));
                        clearFieldError("referenceAnswer");
                      }}
                      placeholder="写出参考答案…"
                      rows={5}
                      invalid={Boolean(errors.referenceAnswer)}
                    />
                  </Field>
                  <Field
                    label="评分要点"
                    htmlFor="question-rubric"
                    optional
                    error={errors.rubric}
                    hint="可留空。写清各得分点，便于自评或人工评分。"
                  >
                    <TextArea
                      id="question-rubric"
                      value={form.rubric}
                      onChange={(event) => {
                        const value = event.target.value;
                        setForm((current) => ({ ...current, rubric: value }));
                        clearFieldError("rubric");
                      }}
                      placeholder="例如：结论正确 2 分，推理过程 3 分…"
                      rows={3}
                      invalid={Boolean(errors.rubric)}
                    />
                  </Field>
                </>
              )}

              <Field
                label="答案解析"
                htmlFor="question-explanation"
                optional
                error={errors.explanation}
                hint="可留空。解析会在练习提交后展示，建议写出关键步骤或依据。"
              >
                <TextArea
                  id="question-explanation"
                  value={form.explanation}
                  onChange={(event) => {
                    const value = event.target.value;
                    setForm((current) => ({ ...current, explanation: value }));
                    clearFieldError("explanation");
                  }}
                  placeholder="说明为什么是这个答案…"
                  rows={4}
                  maxLength={10000}
                  invalid={Boolean(errors.explanation)}
                />
              </Field>
            </div>
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-5 xl:col-span-4">
          <section className="paper-panel rounded-[24px] p-5 sm:p-6" aria-label="归属与标签">
            <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">
              02 / PLACEMENT
            </p>
            <h2 className="mt-1.5 font-serif text-[1.2rem] font-semibold tracking-[-0.02em] text-ink">
              归属与标签
            </h2>
            <p className="mt-1.5 text-[0.72rem] leading-6 text-muted">
              放到正确的科目与章节里，筛选、组卷和统计才会准确。
            </p>

            <div className="mt-5 flex flex-col gap-4">
              <Field label="所属科目" htmlFor="question-subject" error={errors.subjectId}>
                <Select
                  id="question-subject"
                  value={form.subjectId}
                  onChange={(event) => handleSubjectChange(event.target.value)}
                  invalid={Boolean(errors.subjectId)}
                >
                  <option value="">请选择科目</option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </Select>
              </Field>
              {subjects.length === 0 ? (
                <p className="text-[0.72rem] leading-6 text-muted">
                  还没有科目，先到{" "}
                  <Link
                    to="/app/subjects"
                    className="font-semibold text-accent underline decoration-line-strong underline-offset-4"
                  >
                    我的科目
                  </Link>{" "}
                  创建一个。
                </p>
              ) : null}

              <Field
                label="所属章节"
                htmlFor="question-chapter"
                optional
                error={errors.chapterId}
                hint={
                  !form.subjectId
                    ? "先选择科目，再选择章节。"
                    : subjectDataLoading
                      ? "正在加载章节…"
                      : chapters.length === 0
                        ? "这个科目还没有章节，可以先不指定。"
                        : undefined
                }
              >
                <Select
                  id="question-chapter"
                  value={form.chapterId}
                  onChange={(event) => handleChapterChange(event.target.value)}
                  disabled={!form.subjectId || subjectDataLoading}
                  invalid={Boolean(errors.chapterId)}
                >
                  <option value="">不指定章节</option>
                  {chapters.map((chapter) => (
                    <option key={chapter.id} value={chapter.id}>
                      {"　".repeat(chapter.depth)}
                      {chapter.depth > 0 ? "└ " : ""}
                      {chapter.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <fieldset className="flex flex-col gap-2">
                <legend className="text-[0.8rem] font-semibold tracking-[0.01em] text-ink-soft">
                  关联知识点 <span className="font-normal text-muted">可多选，最多 12 个</span>
                </legend>
                {!form.subjectId ? (
                  <p className="rounded-[10px] border border-dashed border-line px-3 py-2.5 text-[0.72rem] leading-5 text-muted">
                    选择科目后，这里会列出可以关联的知识点。
                  </p>
                ) : subjectDataLoading ? (
                  <p className="flex items-center gap-2 rounded-[10px] border border-dashed border-line px-3 py-2.5 text-[0.72rem] text-muted">
                    <LoaderCircle className="size-3.5 animate-spin text-accent" aria-hidden="true" />
                    正在加载章节与知识点…
                  </p>
                ) : subjectDataError ? (
                  <div className="flex flex-col gap-2">
                    <InlineAlert message={subjectDataError} />
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSubjectDataToken((token) => token + 1)}
                      className="self-start"
                    >
                      重新加载
                    </Button>
                  </div>
                ) : knowledgePoints.length === 0 ? (
                  <p className="rounded-[10px] border border-dashed border-line px-3 py-2.5 text-[0.72rem] leading-6 text-muted">
                    这个科目还没有知识点。
                    <Link
                      to={`/app/subjects/${encodeURIComponent(form.subjectId)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-accent underline decoration-line-strong underline-offset-2"
                    >
                      去科目详情添加
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </Link>
                    （在新标签页打开）。
                  </p>
                ) : (
                  <div className="flex max-h-64 flex-col gap-1 overflow-y-auto rounded-[12px] border border-line bg-paper/50 p-2">
                    {knowledgePoints.map((point) => {
                      const checked = form.knowledgePointIds.includes(point.id) && pointAllowedForChapter(point, form.chapterId);
                      const disabled =
                        Boolean(form.chapterId) &&
                        Boolean(point.chapterId) &&
                        point.chapterId !== form.chapterId;
                      const chapterName = point.chapterId ? chapterNameById.get(point.chapterId) : null;
                      return (
                        <label
                          key={point.id}
                          className={cn(
                            "flex items-start gap-2.5 rounded-[8px] px-2 py-1.5 text-[0.76rem] leading-5 transition",
                            disabled ? "cursor-not-allowed opacity-45" : "cursor-pointer hover:bg-ink/[0.04]",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggleKnowledgePoint(point.id, disabled)}
                            className="mt-1 size-4 shrink-0 accent-[var(--accent)]"
                          />
                          <span className="min-w-0">
                            <span className="block break-words text-ink-soft">{point.name}</span>
                            <span className="block text-[0.64rem] leading-5 text-muted">
                              {disabled
                                ? "属于其他章节，当前不可关联"
                                : chapterName
                                  ? `章节：${chapterName}`
                                  : "未归章节"}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
                {form.knowledgePointIds.length > 0 ? (
                  <p className="text-[0.68rem] text-muted">已选 {form.knowledgePointIds.length} 个知识点</p>
                ) : null}
                {form.chapterId ? (
                  <p className="text-[0.68rem] leading-5 text-muted">
                    已指定章节时，只能关联该章节或未归章节的知识点。
                  </p>
                ) : null}
                {errors.knowledgePointIds ? (
                  <p role="alert" className="text-[0.74rem] leading-5 text-clay">
                    {errors.knowledgePointIds}
                  </p>
                ) : null}
              </fieldset>

              <Field
                label="标签"
                htmlFor="question-tags"
                optional
                error={errors.tags}
                hint="用逗号分隔，最多 10 个，每个不超过 24 个字符。例如：函数，单调性"
              >
                <Input
                  id="question-tags"
                  value={form.tagsText}
                  onChange={(event) => {
                    const value = event.target.value;
                    setForm((current) => ({ ...current, tagsText: value }));
                    clearFieldError("tags");
                  }}
                  placeholder="函数，单调性"
                  invalid={Boolean(errors.tags)}
                  autoComplete="off"
                />
              </Field>

              <Field label="难度" htmlFor="question-difficulty" error={errors.difficulty}>
                <Select
                  id="question-difficulty"
                  value={String(form.difficulty)}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setForm((current) => ({ ...current, difficulty: value }));
                    clearFieldError("difficulty");
                  }}
                  invalid={Boolean(errors.difficulty)}
                >
                  {DIFFICULTY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="题目来源" htmlFor="question-source" optional error={errors.source}>
                <Input
                  id="question-source"
                  value={form.source}
                  onChange={(event) => {
                    const value = event.target.value;
                    setForm((current) => ({ ...current, source: value }));
                    clearFieldError("source");
                  }}
                  placeholder="例如：2025 年真题 · 第三章练习"
                  maxLength={160}
                  invalid={Boolean(errors.source)}
                  autoComplete="off"
                />
              </Field>
            </div>
          </section>

          <section className="paper-panel rounded-[24px] p-5 sm:p-6" aria-label="保存题目">
            <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">
              03 / SAVE
            </p>
            <h2 className="mt-1.5 font-serif text-[1.2rem] font-semibold tracking-[-0.02em] text-ink">
              {isEdit ? "保存修改" : "保存到题库"}
            </h2>
            <p className="mt-1.5 text-[0.72rem] leading-6 text-muted">
              保存后会返回在线题库。之后可以继续编辑，或在题库里批量移动、导出。
            </p>
            {formError ? <InlineAlert className="mt-4" message={formError} /> : null}
            <div className="mt-5 flex flex-col gap-2.5">
              <Button type="submit" full size="md" disabled={saving}>
                {saving ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="size-4" aria-hidden="true" />
                )}
                {saving ? "正在保存…" : isEdit ? "保存修改" : "创建题目"}
              </Button>
              <Link
                to="/app/questions"
                className={buttonStyles({ variant: "secondary", size: "md", full: true })}
              >
                取消，返回题库
              </Link>
            </div>
          </section>
        </aside>
      </form>
    </div>
  );
}

export default QuestionEditorPage;
