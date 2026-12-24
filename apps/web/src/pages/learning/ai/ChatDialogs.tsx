import { Trash2 } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/Button";
import { Field, Input } from "../../../components/ui/Form";
import { Modal } from "../../../components/ui/Modal";
import {
  aiErrorMessage,
  deleteAiConversation,
  renameAiConversation,
  type AiConversation,
  type AiConversationSummary,
} from "../../../lib/ai-api";
import { InlineAlert } from "./ChatSupport";

/* -------------------------------------------------------------------------- */
/* Rename                                                                     */
/* -------------------------------------------------------------------------- */

export type RenameConversationDialogProps = {
  target: AiConversationSummary | null;
  onClose: () => void;
  onRenamed: (conversation: AiConversation) => void;
};

export function RenameConversationDialog({
  target,
  onClose,
  onRenamed,
}: RenameConversationDialogProps) {
  const formId = useId();
  const inputId = useId();
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!target) return;
    setTitle(target.title);
    setSaving(false);
    setError("");
  }, [target]);

  function handleClose() {
    if (!saving) onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || saving) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError("请输入标题。");
      return;
    }
    if (trimmed.length > 120) {
      setError("标题最多 120 个字符。");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const updated = await renameAiConversation(target.id, trimmed);
      setSaving(false);
      onRenamed(updated);
      onClose();
    } catch (cause) {
      setSaving(false);
      setError(aiErrorMessage(cause, "暂时无法重命名对话，请稍后再试。"));
    }
  }

  return (
    <Modal
      open={target !== null}
      onClose={handleClose}
      title="重命名对话"
      description="给这段对话一个更容易找到的名字。"
      showClose={!saving}
      footer={
        <>
          <Button variant="secondary" size="md" onClick={handleClose} disabled={saving}>
            取消
          </Button>
          <Button type="submit" form={formId} size="md" disabled={saving}>
            {saving ? "正在保存…" : "保存标题"}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void handleSubmit(event)}
        className="flex flex-col gap-4 px-5 py-6 sm:px-6"
        noValidate
      >
        <Field label="对话标题" htmlFor={inputId} hint="最多 120 个字符。">
          <Input
            id={inputId}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setError("");
            }}
            maxLength={120}
            autoComplete="off"
            invalid={Boolean(error)}
          />
        </Field>
        {error ? (
          <p role="alert" className="text-[0.76rem] leading-6 text-clay [overflow-wrap:anywhere]">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* Delete                                                                     */
/* -------------------------------------------------------------------------- */

export type DeleteConversationDialogProps = {
  target: AiConversationSummary | null;
  onClose: () => void;
  onDeleted: (conversation: AiConversationSummary) => void;
};

export function DeleteConversationDialog({
  target,
  onClose,
  onDeleted,
}: DeleteConversationDialogProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!target) return;
    setDeleting(false);
    setError("");
  }, [target]);

  function handleClose() {
    if (!deleting) onClose();
  }

  async function handleConfirm() {
    if (!target || deleting) return;
    setDeleting(true);
    setError("");
    try {
      await deleteAiConversation(target.id);
      setDeleting(false);
      onDeleted(target);
    } catch (cause) {
      setDeleting(false);
      setError(aiErrorMessage(cause, "暂时无法删除这个对话，请稍后再试。"));
    }
  }

  return (
    <Modal
      open={target !== null}
      onClose={handleClose}
      title="删除这个对话？"
      description={target ? `「${target.title}」及其全部消息将从账户中移除。` : undefined}
      showClose={!deleting}
      footer={
        <>
          <Button variant="secondary" size="md" onClick={handleClose} disabled={deleting}>
            取消
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={() => void handleConfirm()}
            disabled={deleting}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            {deleting ? "正在删除…" : "确认删除"}
          </Button>
        </>
      }
    >
      <div className="px-5 py-5 sm:px-6">
        <p className="text-[0.8rem] leading-7 text-ink-soft">
          删除后无法恢复，AI 不会再记得这段对话的上下文，其他对话不会受影响。
        </p>
        {error ? (
          <div className="mt-4">
            <InlineAlert>{error}</InlineAlert>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
