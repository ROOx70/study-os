import { CircleStop, LoaderCircle, SendHorizontal } from "lucide-react";
import {
  useEffect,
  useId,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { Button } from "../../../components/ui/Button";
import { TextArea } from "../../../components/ui/Form";
import type { StreamPhase } from "./ChatMessages";
import { DismissButton, InlineAlert } from "./ChatSupport";

export type ChatComposerProps = {
  input: string;
  onInputChange: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  disabled: boolean;
  streaming: boolean;
  streamPhase: StreamPhase;
  canSend: boolean;
  placeholder: string;
  sendError: string;
  stoppedNotice: string;
  onDismissSendError: () => void;
  onDismissStoppedNotice: () => void;
  onSend: () => void;
  onStop: () => void;
};

export function ChatComposer({
  input,
  onInputChange,
  textareaRef,
  disabled,
  streaming,
  streamPhase,
  canSend,
  placeholder,
  sendError,
  stoppedNotice,
  onDismissSendError,
  onDismissStoppedNotice,
  onSend,
  onStop,
}: ChatComposerProps) {
  const inputId = useId();
  const hintId = useId();

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    const nextHeight = Math.min(Math.max(textarea.scrollHeight, 52), 144);
    textarea.style.height = `${nextHeight}px`;
  }, [input, textareaRef]);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    if (canSend) onSend();
  }

  return (
    <div className="border-t border-line bg-paper/40 px-4 py-3.5 sm:px-5">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canSend) onSend();
        }}
        className="min-w-0"
        aria-label="发送消息"
      >
        {sendError ? (
          <div className="mb-3">
            <InlineAlert action={<DismissButton label="关闭错误提示" onClick={onDismissSendError} />}>
              {sendError}
            </InlineAlert>
          </div>
        ) : null}
        {stoppedNotice ? (
          <div className="mb-3">
            <InlineAlert
              tone="info"
              action={<DismissButton label="关闭停止提示" onClick={onDismissStoppedNotice} />}
            >
              {stoppedNotice}
            </InlineAlert>
          </div>
        ) : null}

        <label htmlFor={inputId} className="sr-only">
          输入你的问题
        </label>
        <TextArea
          ref={textareaRef}
          id={inputId}
          value={input}
          onChange={(event) => onInputChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={1}
          maxLength={12000}
          disabled={disabled || streaming}
          aria-describedby={hintId}
          className="max-h-36 min-h-[3.25rem] resize-none overflow-y-auto py-3 text-[1rem] leading-6 sm:text-[0.88rem]"
          data-testid="ai-chat-input"
        />

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p id={hintId} className="min-w-0 text-[0.66rem] leading-5 text-muted">
            Enter 发送 · Shift + Enter 换行
          </p>
          <div className="flex shrink-0 items-center gap-2">
            {streaming ? (
              <Button
                variant="secondary"
                size="md"
                onClick={onStop}
                disabled={streamPhase === "stopping"}
                aria-label="停止生成"
                data-testid="ai-stop-button"
              >
                {streamPhase === "stopping" ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CircleStop className="size-4" aria-hidden="true" />
                )}
                {streamPhase === "stopping" ? "正在停止…" : "停止生成"}
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={!canSend}
                aria-label="发送消息"
                data-testid="ai-send-button"
              >
                <SendHorizontal className="size-4" aria-hidden="true" />
                发送
              </Button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
