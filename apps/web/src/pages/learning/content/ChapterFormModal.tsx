import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { useToast } from "../../../app/ToastProvider";
import { Button } from "../../../components/ui/Button";
import { Field, Input, Select } from "../../../components/ui/Form";
import { Modal } from "../../../components/ui/Modal";
import { ApiError } from "../../../lib/api";
import {
  chapterSubtreeIds,
  createChapter,
  flattenChapters,
  getErrorMessage,
  updateChapter,
  type ChapterNode,
} from "../../../lib/content-api";
import { InlineAlert } from "./shared";

type Draft = { name: string; parentId: string };
type DraftErrors = Partial<Record<"name" | "parentId", string>>;

export function ChapterFormModal({
  open,
  subjectId,
  chapters,
  chapter,
  defaultParentId = null,
  onClose,
  onSaved,
}: {
  open: boolean;
  subjectId: string;
  chapters: ChapterNode[];
  chapter: ChapterNode | null;
  defaultParentId?: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { showToast } = useToast();
  const uid = useId();
  const formId = `${uid}-form`;
  const [draft, setDraft] = useState<Draft>({ name: "", parentId: "" });
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const flatChapters = useMemo(() => flattenChapters(chapters), [chapters]);
  const excludedIds = useMemo(
    () => (chapter ? chapterSubtreeIds(chapters, chapter.id) : new Set<string>()),
    [chapters, chapter],
  );
  const parentOptions = useMemo(
    () => flatChapters.filter((option) => !excludedIds.has(option.id)),
    [flatChapters, excludedIds],
  );

  useEffect(() => {
    if (!open) return;
    setDraft({
      name: chapter?.name ?? "",
      parentId: chapter ? (chapter.parentId ?? "") : (defaultParentId ?? ""),
    });
    setErrors({});
    setFormError("");
    setSaving(false);
  }, [open, chapter, defaultParentId]);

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
    if (!name) nextErrors.name = "请输入章节名称。";
    else if (name.length > 80) nextErrors.name = "章节名称最多 80 个字符。";
    if (draft.parentId && excludedIds.has(draft.parentId)) {
      nextErrors.parentId = "不能把章节移动到它自己或它的下级章节里。";
    }
    setErrors(nextErrors);
    setFormError("");
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const payload = { name, parentId: draft.parentId || null };
      if (chapter) await updateChapter(chapter.id, payload);
      else await createChapter(subjectId, payload);
      showToast(chapter ? "章节已更新。" : "章节已添加。", "success");
      onSaved();
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        const mapped: DraftErrors = {};
        if (error.fieldErrors.name) mapped.name = error.fieldErrors.name;
        if (error.fieldErrors.parentId) mapped.parentId = error.fieldErrors.parentId;
        if (Object.keys(mapped).length > 0) setErrors(mapped);
      }
      setFormError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  const title = chapter ? "编辑章节" : defaultParentId ? "添加下级章节" : "添加章节";

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={title}
      description="章节可以多层嵌套，用来对应教材目录或你的学习顺序。"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={saving}>
            取消
          </Button>
          <Button type="submit" form={formId} disabled={saving}>
            {saving ? "正在保存…" : chapter ? "保存修改" : "添加章节"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-5 px-5 py-6 sm:px-6">
        {formError ? <InlineAlert message={formError} /> : null}

        <Field label="章节名称" htmlFor={`${uid}-name`} error={errors.name}>
          <Input
            id={`${uid}-name`}
            value={draft.name}
            onChange={(event) => setField("name", event.target.value)}
            placeholder="例如：第一章 函数与极限"
            maxLength={80}
            invalid={Boolean(errors.name)}
            autoComplete="off"
            autoFocus
          />
        </Field>

        <Field
          label="上级章节"
          htmlFor={`${uid}-parent`}
          error={errors.parentId}
          hint="选择「作为顶级章节」时，它会显示在章节目录的最外层。"
        >
          <Select
            id={`${uid}-parent`}
            value={draft.parentId}
            onChange={(event) => setField("parentId", event.target.value)}
            invalid={Boolean(errors.parentId)}
          >
            <option value="">作为顶级章节</option>
            {parentOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {"　".repeat(option.depth)}
                {option.depth > 0 ? "└ " : ""}
                {option.name}
              </option>
            ))}
          </Select>
        </Field>

        {chapter ? (
          <p className="rounded-[12px] bg-paper px-3.5 py-3 text-[0.72rem] leading-6 text-muted">
            修改上级章节会连同它的所有下级章节一起移动。不能选择自己或自己的下级作为上级。
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
