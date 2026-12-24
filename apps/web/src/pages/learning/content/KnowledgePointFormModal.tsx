import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { useToast } from "../../../app/ToastProvider";
import { Button } from "../../../components/ui/Button";
import { Field, Input, Select, TextArea } from "../../../components/ui/Form";
import { Modal } from "../../../components/ui/Modal";
import { ApiError } from "../../../lib/api";
import {
  createKnowledgePoint,
  flattenChapters,
  getErrorMessage,
  isMastery,
  updateKnowledgePoint,
  type ChapterNode,
  type KnowledgePoint,
  type KnowledgePointUpdateInput,
  type Mastery,
} from "../../../lib/content-api";
import {
  DIFFICULTY_OPTIONS,
  InlineAlert,
  MASTERY_OPTIONS,
} from "./shared";

type Draft = {
  name: string;
  chapterId: string;
  description: string;
  notes: string;
  mastery: Mastery;
  difficulty: number;
};

type DraftErrors = Partial<Record<"name" | "chapterId" | "description" | "notes" | "mastery" | "difficulty", string>>;

const DEFAULT_DRAFT: Draft = {
  name: "",
  chapterId: "",
  description: "",
  notes: "",
  mastery: "not_started",
  difficulty: 3,
};

export function KnowledgePointFormModal({
  open,
  subjectId,
  chapters,
  point,
  defaultChapterId = null,
  onClose,
  onSaved,
}: {
  open: boolean;
  subjectId: string;
  chapters: ChapterNode[];
  point: KnowledgePoint | null;
  defaultChapterId?: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { showToast } = useToast();
  const uid = useId();
  const formId = `${uid}-form`;
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const flatChapters = useMemo(() => flattenChapters(chapters), [chapters]);
  const chapterIds = useMemo(() => new Set(flatChapters.map((chapter) => chapter.id)), [flatChapters]);

  useEffect(() => {
    if (!open) return;
    setDraft(
      point
        ? {
            name: point.name,
            chapterId: point.chapterId ?? "",
            description: point.description ?? "",
            notes: point.notes ?? "",
            mastery: point.mastery,
            difficulty: point.difficulty,
          }
        : { ...DEFAULT_DRAFT, chapterId: defaultChapterId ?? "" },
    );
    setErrors({});
    setFormError("");
    setSaving(false);
  }, [open, point, defaultChapterId]);

  function setField<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setFormError("");
  }

  function handleClose() {
    if (!saving) onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: DraftErrors = {};
    const name = draft.name.trim();
    const description = draft.description.trim();
    if (!name) nextErrors.name = "请输入知识点名称。";
    else if (name.length > 100) nextErrors.name = "知识点名称最多 100 个字符。";
    if (description.length > 600) nextErrors.description = "知识点介绍最多 600 个字符。";
    if (draft.notes.length > 10000) nextErrors.notes = "笔记最多 10000 个字符。";
    if (!Number.isInteger(draft.difficulty) || draft.difficulty < 1 || draft.difficulty > 5) {
      nextErrors.difficulty = "难度必须是 1–5 的整数。";
    }
    if (!isMastery(draft.mastery)) nextErrors.mastery = "请选择有效的掌握状态。";
    if (draft.chapterId && !chapterIds.has(draft.chapterId)) {
      nextErrors.chapterId = "所选章节不属于这个科目。";
    }
    setErrors(nextErrors);
    setFormError("");
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const payload: KnowledgePointUpdateInput = {
        name,
        chapterId: draft.chapterId || null,
        description,
        notes: draft.notes,
        mastery: draft.mastery,
        difficulty: draft.difficulty,
      };
      if (point) await updateKnowledgePoint(point.id, payload);
      else await createKnowledgePoint({ subjectId, ...payload });
      showToast(point ? "知识点已更新。" : "知识点已添加。", "success");
      onSaved();
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        const mapped: DraftErrors = {};
        for (const key of ["name", "chapterId", "description", "notes", "mastery", "difficulty"] as const) {
          const message = error.fieldErrors[key];
          if (message) mapped[key] = message;
        }
        if (Object.keys(mapped).length > 0) setErrors(mapped);
      }
      setFormError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={point ? "编辑知识点" : "添加知识点"}
      description="知识点是题目与掌握状态之间的桥梁；把它当作一个要真正理解的小主题。"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={saving}>
            取消
          </Button>
          <Button type="submit" form={formId} disabled={saving}>
            {saving ? "正在保存…" : point ? "保存修改" : "添加知识点"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-5 px-5 py-6 sm:px-6">
        {formError ? <InlineAlert message={formError} /> : null}

        <Field label="知识点名称" htmlFor={`${uid}-name`} error={errors.name}>
          <Input
            id={`${uid}-name`}
            value={draft.name}
            onChange={(event) => setField("name", event.target.value)}
            placeholder="例如：函数的单调性"
            maxLength={100}
            invalid={Boolean(errors.name)}
            autoComplete="off"
            autoFocus
          />
        </Field>

        <Field
          label="所属章节"
          htmlFor={`${uid}-chapter`}
          optional
          error={errors.chapterId}
          hint="可以暂时不归入章节；指定章节后，题目若关联本章节只能选用本章节或未归章节的知识点。"
        >
          <Select
            id={`${uid}-chapter`}
            value={draft.chapterId}
            onChange={(event) => setField("chapterId", event.target.value)}
            invalid={Boolean(errors.chapterId)}
          >
            <option value="">不指定章节</option>
            {flatChapters.map((chapter) => (
              <option key={chapter.id} value={chapter.id}>
                {"　".repeat(chapter.depth)}
                {chapter.depth > 0 ? "└ " : ""}
                {chapter.name}
              </option>
            ))}
          </Select>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="掌握状态" htmlFor={`${uid}-mastery`} error={errors.mastery}>
            <Select
              id={`${uid}-mastery`}
              value={draft.mastery}
              onChange={(event) => setField("mastery", event.target.value as Mastery)}
              invalid={Boolean(errors.mastery)}
            >
              {MASTERY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="难度" htmlFor={`${uid}-difficulty`} error={errors.difficulty}>
            <Select
              id={`${uid}-difficulty`}
              value={String(draft.difficulty)}
              onChange={(event) => setField("difficulty", Number(event.target.value))}
              invalid={Boolean(errors.difficulty)}
            >
              {DIFFICULTY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label="知识点介绍"
          htmlFor={`${uid}-description`}
          optional
          error={errors.description}
          hint="用一两句话说明这个概念是什么、需要理解到什么程度。"
        >
          <TextArea
            id={`${uid}-description`}
            value={draft.description}
            onChange={(event) => setField("description", event.target.value)}
            placeholder="例如：能判断函数在给定区间上的单调性，并会用定义证明。"
            maxLength={600}
            rows={3}
            invalid={Boolean(errors.description)}
          />
        </Field>

        <Field
          label="学习笔记"
          htmlFor={`${uid}-notes`}
          optional
          error={errors.notes}
          hint="可以记录易错点、例题、记忆口诀等，支持换行。"
        >
          <TextArea
            id={`${uid}-notes`}
            value={draft.notes}
            onChange={(event) => setField("notes", event.target.value)}
            placeholder="写下自己的理解与提醒…"
            maxLength={10000}
            rows={6}
            invalid={Boolean(errors.notes)}
          />
        </Field>
      </form>
    </Modal>
  );
}
