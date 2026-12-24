import { Globe2, LoaderCircle } from "lucide-react";
import { useId } from "react";
import { Select } from "../../../components/ui/Form";
import type { AiModelOption } from "../../../lib/ai-api";
import { cn } from "../../../lib/cn";

export type ChatHeaderProps = {
  title: string;
  hasConversation: boolean;
  streaming: boolean;
  models: AiModelOption[];
  modelKey: string;
  onModelChange: (key: string) => void;
  searchAvailable: boolean;
  searchEnabled: boolean;
  onSearchChange: (enabled: boolean) => void;
};

export function ChatHeader({
  title,
  hasConversation,
  streaming,
  models,
  modelKey,
  onModelChange,
  searchAvailable,
  searchEnabled,
  onSearchChange,
}: ChatHeaderProps) {
  const modelSelectId = useId();
  const searchHintId = useId();

  return (
    <header className="flex min-w-0 flex-col gap-3 border-b border-line px-4 py-4 sm:px-5 xl:flex-row xl:items-center xl:justify-between">
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="min-w-0 break-words font-serif text-[1.15rem] font-semibold leading-7 tracking-[-0.02em] text-ink">
            {title}
          </h2>
          {streaming ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-wash px-2 py-0.5 text-[0.6rem] font-semibold leading-4 text-success">
              <LoaderCircle className="size-2.5 animate-spin" aria-hidden="true" />
              回答中
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 text-[0.68rem] leading-5 text-muted">
          {hasConversation ? "继续追问会带上当前对话的上下文。" : "发送第一条消息时才会创建对话。"}
        </p>
      </div>

      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2">
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor={modelSelectId} className="shrink-0 text-[0.7rem] font-semibold text-muted">
            模型
          </label>
          <div className="min-w-0 flex-1 sm:w-[17rem] sm:flex-none">
            <Select
              id={modelSelectId}
              value={modelKey}
              onChange={(event) => onModelChange(event.target.value)}
              disabled={streaming || models.length === 0}
              aria-label="选择 AI 模型"
              className="h-10 text-[0.78rem]"
              data-testid="ai-model-select"
            >
              {models.map((model) => (
                <option key={model.key} value={model.key}>
                  {model.label}
                  {model.source === "client" ? " · 本地配置" : ""}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <label
            className={cn(
              "inline-flex min-h-10 select-none items-center gap-2 text-[0.76rem] font-medium",
              searchAvailable ? "cursor-pointer text-ink-soft" : "cursor-not-allowed text-muted",
            )}
          >
            <input
              type="checkbox"
              checked={searchAvailable && searchEnabled}
              onChange={(event) => onSearchChange(event.target.checked)}
              disabled={streaming || !searchAvailable}
              className="size-4 accent-[var(--accent)]"
              aria-label="联网搜索"
              aria-describedby={!searchAvailable ? searchHintId : undefined}
              data-testid="ai-search-toggle"
            />
            <Globe2 className="size-3.5" aria-hidden="true" />
            <span>联网搜索</span>
          </label>
          {!searchAvailable ? (
            <span id={searchHintId} className="text-[0.68rem] leading-5 text-muted">
              未配置联网搜索
            </span>
          ) : null}
        </div>
      </div>
    </header>
  );
}
