import {
  LoaderCircle,
  MessageSquareText,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button } from "../../../components/ui/Button";
import type { AiConversationSummary } from "../../../lib/ai-api";
import { cn } from "../../../lib/cn";
import { formatConversationTime } from "./ai-shared";

export type ConversationSidebarProps = {
  conversations: AiConversationSummary[];
  currentId: string | null;
  listLoading: boolean;
  listError: string;
  actionsDisabled: boolean;
  onNew: () => void;
  onRetryList: () => void;
  onSelect: (id: string) => void;
  onRename: (conversation: AiConversationSummary) => void;
  onDelete: (conversation: AiConversationSummary) => void;
};

export function ConversationSidebar({
  conversations,
  currentId,
  listLoading,
  listError,
  actionsDisabled,
  onNew,
  onRetryList,
  onSelect,
  onRename,
  onDelete,
}: ConversationSidebarProps) {
  return (
    <aside
      className="flex min-h-0 min-w-0 flex-col border-b border-line bg-paper/45 lg:border-b-0 lg:border-r"
      aria-label="对话列表"
    >
      <div className="flex min-w-0 flex-col gap-3 px-3 pb-3 pt-4 sm:px-4">
        <div className="flex items-center justify-between gap-2 px-1">
          <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">
            HISTORY / 对话记录
          </p>
          <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[0.62rem] font-semibold tabular-nums text-muted">
            {conversations.length}
          </span>
        </div>
        <Button
          variant="primary"
          size="md"
          full
          onClick={onNew}
          disabled={actionsDisabled || listLoading}
          aria-label="新建对话"
          data-testid="ai-new-conversation"
        >
          <Plus className="size-4" aria-hidden="true" />
          新建对话
        </Button>
      </div>

      <div className="min-h-0 min-w-0 flex-1 px-3 pb-3 sm:px-4 lg:px-3">
        {listLoading ? (
          <div
            className="flex items-center gap-2 rounded-[14px] border border-dashed border-line px-3 py-4 text-[0.74rem] leading-6 text-muted"
            role="status"
          >
            <LoaderCircle className="size-3.5 shrink-0 animate-spin text-accent" aria-hidden="true" />
            正在读取对话记录…
          </div>
        ) : listError ? (
          <div
            role="alert"
            className="rounded-[14px] border border-clay/30 bg-clay-wash px-3 py-3 text-[0.72rem] leading-6 text-clay"
          >
            <p className="[overflow-wrap:anywhere]">对话列表没有读取成功：{listError}</p>
            <Button variant="secondary" size="sm" className="mt-2" onClick={onRetryList}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              重新读取
            </Button>
          </div>
        ) : conversations.length === 0 ? (
          <p className="rounded-[14px] border border-dashed border-line px-3 py-4 text-[0.72rem] leading-6 text-muted">
            还没有历史对话。发出第一条消息后，对话会保存在你的账户里。
          </p>
        ) : (
          <ul
            className="no-scrollbar flex min-w-0 list-none gap-2 overflow-x-auto p-0 pb-1 lg:max-h-full lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto lg:pb-0"
            data-testid="ai-conversation-list"
            aria-label="历史对话"
          >
            {conversations.map((conversation) => {
              const isActive = conversation.id === currentId;
              return (
                <li
                  key={conversation.id}
                  className={cn(
                    "flex shrink-0 items-center gap-0.5 rounded-[12px] border py-1 pl-0.5 pr-1 transition-colors lg:w-full lg:shrink",
                    isActive
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line bg-surface text-ink hover:bg-ink/[0.035]",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(conversation.id)}
                    disabled={actionsDisabled}
                    aria-current={isActive ? "true" : undefined}
                    aria-label={`打开对话：${conversation.title}，${conversation.messageCount} 条消息`}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left transition-colors disabled:pointer-events-none disabled:opacity-60"
                  >
                    <MessageSquareText
                      className={cn("size-3.5 shrink-0", isActive ? "text-highlight" : "text-muted")}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 max-w-[10.5rem] flex-1 sm:max-w-[15rem] lg:max-w-none">
                      <span className="block truncate text-[0.78rem] font-semibold leading-5">
                        {conversation.title}
                      </span>
                      <span
                        className={cn(
                          "block text-[0.62rem] leading-5",
                          isActive ? "text-on-primary/70" : "text-muted",
                        )}
                      >
                        {conversation.messageCount} 条消息 · {formatConversationTime(conversation.updatedAt)}
                      </span>
                    </span>
                  </button>
                  <div className="flex shrink-0 items-center">
                    <button
                      type="button"
                      onClick={() => onRename(conversation)}
                      disabled={actionsDisabled}
                      aria-label={`重命名对话：${conversation.title}`}
                      title="重命名对话"
                      className={cn(
                        "grid size-8 place-items-center rounded-lg transition-colors disabled:pointer-events-none disabled:opacity-40",
                        isActive
                          ? "text-on-primary/75 hover:bg-white/10 hover:text-on-primary"
                          : "text-muted hover:bg-ink/[0.06] hover:text-ink",
                      )}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(conversation)}
                      disabled={actionsDisabled}
                      aria-label={`删除对话：${conversation.title}`}
                      title="删除对话"
                      className={cn(
                        "grid size-8 place-items-center rounded-lg transition-colors disabled:pointer-events-none disabled:opacity-40",
                        isActive
                          ? "text-on-primary/75 hover:bg-white/10 hover:text-on-primary"
                          : "text-muted hover:bg-ink/[0.06] hover:text-ink",
                      )}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="hidden border-t border-line px-4 py-3 text-[0.66rem] leading-5 text-muted lg:block">
        对话只保存在你的账户中；AI 回答可能有误，请核实重要信息。
      </p>
    </aside>
  );
}
