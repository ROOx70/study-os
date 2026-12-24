import { useEffect, useId, useState, type FormEvent } from "react";
import { useToast } from "../../../app/ToastProvider";
import { Button } from "../../../components/ui/Button";
import { Field, Input, Select, TextArea } from "../../../components/ui/Form";
import { Modal } from "../../../components/ui/Modal";
import { ApiError } from "../../../lib/api";
import {
  createSubject,
  getErrorMessage,
  updateSubject,
  type Subject,
  type SubjectInput,
} from "../../../lib/content-api";
import { InlineAlert, SUBJECT_COLOR_OPTIONS, SUBJECT_ICON_OPTIONS, SubjectGlyph } from "./shared";

type Draft = {
  name: string;
  description: string;
  icon: string;
  color: string;
};

type DraftErrors = Partial<Record<"name" | "description", string>>;

const DEFAULT_DRAFT: Draft = { name: "", description: "", icon: "book-open", color: "pine" };

function validateDraft(draft: Draft): DraftErrors {
  const errors: DraftErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = "请输入科目名称。";
  else if (name.length > 40) errors.name = "科目名称最多 40 个字符。";
  if (draft.description.trim().length > 300) errors.description = "科目介绍最多 300 个字符。";
  return errors;
}

export function SubjectFormModal({
  open,
  subject,
  onClose,
  onSaved,
}: {
  open: boolean;
  subject: Subject | null;
  onClose: () => void;
  onSaved: (subject: Subject) => void;
}) {
  const { showToast } = useToast();
  const uid = useId();
  const formId = `${uid}-form`;
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const editing = Boolean(subject);

  useEffect(() => {
    if (!open) return;
    setDraft(
      subject
        ? {
            name: subject.name,
            description: subject.description ?? "",
            icon: subject.icon || "book-open",
            color: subject.color || "pine",
          }
        : DEFAULT_DRAFT,
    );
    setErrors({});
    setFormError("");
    setSaving(false);
  }, [open, subject]);

  function setField<K extends keyof Draft>(key: K, value: Draft[K], errorKey?: keyof DraftErrors) {
    setDraft((current) => ({ ...current, [key]: value }));
    if (errorKey) setErrors((current) => ({ ...current, [errorKey]: undefined }));
    setFormError("");
  }

  function handleClose() {
    if (!saving) onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateDraft(draft);
    setErrors(nextErrors);
    setFormError("");
    if (Object.keys(nextErrors).length > 0) return;

    const payload: SubjectInput = {
      name: draft.name.trim(),
      description: draft.description.trim(),
      icon: draft.icon,
      color: draft.color,
    };
    setSaving(true);
    try {
      const saved = subject ? await updateSubject(subject.id, payload) : await createSubject(payload);
      showToast(subject ? "科目资料已更新。" : `科目「${saved.name}」已创建。`, "success");
      onSaved(saved);
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        const mapped: DraftErrors = {};
        if (error.fieldErrors.name) mapped.name = error.fieldErrors.name;
        if (error.fieldErrors.description) mapped.description = error.fieldErrors.description;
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
      title={editing ? "编辑科目" : "新建科目"}
      description="给科目取个清楚的名字，再选一个容易辨认的图标与颜色。"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={saving}>
            取消
          </Button>
          <Button type="submit" form={formId} disabled={saving}>
            {saving ? "正在保存…" : editing ? "保存修改" : "创建科目"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-5 px-5 py-6 sm:px-6">
        {formError ? <InlineAlert message={formError} /> : null}

        <div className="flex items-center gap-4 rounded-[14px] border border-line bg-paper/60 px-4 py-3.5">
          <SubjectGlyph icon={draft.icon} color={draft.color} size="lg" />
          <div className="min-w-0">
            <p className="break-words font-serif text-[1.2rem] font-semibold text-ink">
              {draft.name.trim() || "科目名称"}
            </p>
            <p className="mt-0.5 line-clamp-1 text-[0.72rem] text-muted">
              {draft.description.trim() || "科目介绍会显示在科目卡片上。"}
            </p>
          </div>
        </div>

        <Field label="科目名称" htmlFor={`${uid}-name`} error={errors.name}>
          <Input
            id={`${uid}-name`}
            value={draft.name}
            onChange={(event) => setField("name", event.target.value, "name")}
            placeholder="例如：数据结构"
            maxLength={40}
            invalid={Boolean(errors.name)}
            autoComplete="off"
            autoFocus
          />
        </Field>

        <Field
          label="科目介绍"
          htmlFor={`${uid}-description`}
          optional
          error={errors.description}
          hint="用一两句话说明这个科目要学什么。"
        >
          <TextArea
            id={`${uid}-description`}
            value={draft.description}
            onChange={(event) => setField("description", event.target.value, "description")}
            placeholder="例如：概念、方法与运算"
            maxLength={300}
            rows={3}
            invalid={Boolean(errors.description)}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="图标" htmlFor={`${uid}-icon`}>
            <Select
              id={`${uid}-icon`}
              value={draft.icon}
              onChange={(event) => setField("icon", event.target.value)}
            >
              {SUBJECT_ICON_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="颜色" htmlFor={`${uid}-color`}>
            <Select
              id={`${uid}-color`}
              value={draft.color}
              onChange={(event) => setField("color", event.target.value)}
            >
              {SUBJECT_COLOR_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}
