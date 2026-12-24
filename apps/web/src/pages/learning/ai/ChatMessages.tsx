import { ArrowUpRight, Bot, LoaderCircle, Sparkles, UserRound } from "lucide-react";
import type { AiCitation, AiMessage } from "../../../lib/ai-api";
import { cn } from "../../../lib/cn";
import { safeHttpUrl } from "./ai-shared";
import { MarkdownContent } from "./MarkdownContent";

export type ChatMessageItem = AiMessage & { localState?: "stopped" | "interrupted" };
export type StreamPhase = "idle" | "waiting" | "streaming" | "stopping";

export const STARTER_PROMPTS = [
  "用通俗语言解释一个知识点",
  "帮我制定今天的学习步骤",
  "根据我的学习分析给建议",
] as const;

/* -------------------------------------------------------------------------- */
/* Citations                                                                  */
/* -------------------------------------------------------------------------- */

export function CitationList({ citations }: { citations: AiCitation[] }) {
  if (citations.length === 0) return null;
  return (
    <div className="mt-3 border-t border-line pt-3" data-testid="ai-citations">
      <p className="font-mono text-[0.56rem] uppercase tracking-[0.16em] text-muted">
        SOURCES / 参考来源
      </p>
      <ol className="mt-2 flex list-none flex-col gap-2.5 p-0">
        {citations.map((citation, index) => {
          const href = safeHttpUrl(citation.url);
          return (
            <li key={`${citation.index}-${citation.url}-${index}`} className="min-w-0">
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-6 max-w-full items-start gap-1 text-[0.74rem] font-semibold leading-6 text-accent underline decoration-line-strong underline-offset-4 transition-colors hover:text-accent-strong"
                >
                  <span className="shrink-0">[{citation.index}]</span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{citation.title || href}</span>
                  <ArrowUpRight className="mt-1 size-3 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <span className="block text-[0.74rem] font-semibold leading-6 text-ink-soft [overflow-wrap:anywhere]">
                  [{citation.index}] {citation.title || "未命名来源"}
                </span>
              )}
              {citation.snippet ? (
                <p className="mt-0.5 text-[0.7rem] leading-5 text-muted [overflow-wrap:anywhere]">
                  {citation.snippet}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Message bubbles                                                            */
/* -------------------------------------------------------------------------- */

function MessageBubble({ message }: { message: ChatMessageItem }) {
  const isUser = message.role === "user";

  return (
    <article
      className={cn(
        "flex min-w-0 items-start gap-2.5 sm:gap-3",
        isUser ? "flex-row-reverse" : "flex-row",
      )}
      aria-label={isUser ? "你的消息" : "AI 助手消息"}
      data-testid={isUser ? "ai-user-message" : "ai-assistant-message"}
    >
      <span
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-full border",
          isUser
            ? "border-primary bg-primary text-on-primary"
            : "border-line bg-success-wash text-success",
        )}
        aria-hidden="true"
      >
        {isUser ? <UserRound className="size-4" /> : <Bot className="size-4" />}
      </span>

      <div
        className={cn(
          "flex min-w-0 flex-col",
          isUser ? "max-w-[88%] items-end sm:max-w-[80%]" : "max-w-[92%] items-start sm:max-w-[88%]",
        )}
      >
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 px-1">
          <span className="text-[0.68rem] font-semibold leading-5 text-ink-soft">
            {isUser ? "你" : "AI 助手"}
          </span>
          {message.localState === "stopped" ? (
            <span className="inline-flex items-center rounded-full bg-ink/[0.06] px-2 py-0.5 text-[0.6rem] leading-4 text-muted">
              已停止生成
            </span>
          ) : null}
          {message.localState === "interrupted" ? (
            <span className="inline-flex items-center rounded-full bg-clay-wash px-2 py-0.5 text-[0.6rem] leading-4 text-clay">
              生成中断
            </span>
          ) : null}
        </div>

        <div
          className={cn(
            "max-w-full rounded-[18px] px-3.5 py-2.5 text-[0.86rem] leading-7",
            isUser
              ? "rounded-tr-[6px] bg-primary text-on-primary"
              : "rounded-tl-[6px] border border-line bg-surface-raised text-ink",
          )}
        >
          {isUser ? (
            <p className="m-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{message.content}</p>
          ) : (
            <MarkdownContent text={message.content} />
          )}
          {!isUser && message.citations.length > 0 ? (
            <CitationList citations={message.citations} />
          ) : null}
        </div>
      </div>
    </article>
  );
}

function StreamingBubble({
  text,
  citations,
  modelLabel,
  phase,
}: {
  text: string;
  citations: AiCitation[];
  modelLabel: string;
  phase: StreamPhase;
}) {
  const stopping = phase === "stopping";
  const statusText = stopping
    ? "正在停止生成…"
    : text
      ? "正在生成回答…"
      : "正在等待模型响应…";

  return (
    <article
      className="flex min-w-0 items-start gap-2.5 sm:gap-3"
      aria-label="AI 助手正在回答"
      data-testid="ai-streaming-message"
    >
      <span
        className="grid size-8 shrink-0 place-items-center rounded-full border border-line bg-success-wash text-success"
        aria-hidden="true"
      >
        <Bot className="size-4" />
      </span>
      <div className="flex min-w-0 max-w-[92%] flex-col items-start sm:max-w-[88%]">
        <div className="mb-1.5 flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-1">
          <span className="text-[0.68rem] font-semibold leading-5 text-ink-soft">AI 助手</span>
          {modelLabel ? (
            <span className="min-w-0 max-w-full truncate text-[0.64rem] leading-5 text-muted">
              {modelLabel}
            </span>
          ) : null}
        </div>
        <div className="max-w-full rounded-[18px] rounded-tl-[6px] border border-line bg-surface-raised px-3.5 py-2.5 text-[0.86rem] leading-7 text-ink">
          <MarkdownContent text={text} />
          <span
            aria-hidden="true"
            className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.16em] animate-pulse rounded-full bg-accent"
          />
          {citations.length > 0 ? <CitationList citations={citations} /> : null}
          <p
            role="status"
            aria-live="polite"
            className="mt-2 flex items-center gap-1.5 text-[0.68rem] leading-5 text-muted"
          >
            {!stopping ? (
              <LoaderCircle className="size-3 shrink-0 animate-spin" aria-hidden="true" />
            ) : null}
            {statusText}
          </p>
        </div>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Welcome / list                                                             */
/* -------------------------------------------------------------------------- */

function EmptyChatWelcome({
  onPickSuggestion,
}: {
  onPickSuggestion: (text: string) => void;
}) {
  return (
    <div className="flex h-full min-h-[19rem] min-w-0 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
        <span
          className="grid size-12 place-items-center rounded-full border border-line bg-paper text-accent"
          aria-hidden="true"
        >
          <Sparkles className="size-5" />
        </span>
        <p className="mt-3 font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">
          A CLEAR QUESTION IS A GOOD START
        </p>
        <h2 className="mt-2 font-serif text-[1.45rem] font-semibold tracking-[-0.025em] text-ink">
          今天想从什么开始？
        </h2>
        <p className="mt-2 max-w-md text-[0.78rem] leading-7 text-muted">
          可以让我解释一个知识点、拆解今天的学习步骤，或结合学习分析给出下一步建议。
        </p>

        <div className="mt-5 flex max-w-full flex-wrap justify-center gap-2" aria-label="提问建议">
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onPickSuggestion(prompt)}
              className="inline-flex min-h-10 max-w-full items-center rounded-full border border-line bg-surface-raised px-3.5 py-2 text-left text-[0.76rem] font-medium leading-5 text-ink-soft transition-colors hover:border-line-strong hover:bg-ink/[0.04] hover:text-ink"
            >
              {prompt}
            </button>
          ))}
        </div>
        <p className="mt-4 text-[0.66rem] leading-5 text-muted">
          点选建议只会填入输入框，不会自动发送。
        </p>
      </div>
    </div>
  );
}

export type ChatMessagesProps = {
  messages: ChatMessageItem[];
  streaming: boolean;
  streamPhase: StreamPhase;
  streamingText: string;
  streamingCitations: AiCitation[];
  streamingModelLabel: string;
  onPickSuggestion: (text: string) => void;
};

export function ChatMessages({
  messages,
  streaming,
  streamPhase,
  streamingText,
  streamingCitations,
  streamingModelLabel,
  onPickSuggestion,
}: ChatMessagesProps) {
  if (messages.length === 0 && !streaming) {
    return (
      <div data-testid="ai-chat-welcome" className="h-full min-w-0">
        <EmptyChatWelcome onPickSuggestion={onPickSuggestion} />
      </div>
    );
  }

  return (
    <div
      className="flex min-w-0 flex-col gap-4 px-3.5 py-4 sm:gap-5 sm:px-5 sm:py-5"
      data-testid="ai-message-list"
    >
      {messages.map((message) => (
        <MessageBubble key={message.id} message={message} />
      ))}
      {streaming ? (
        <StreamingBubble
          text={streamingText}
          citations={streamingCitations}
          modelLabel={streamingModelLabel}
          phase={streamPhase}
        />
      ) : null}
    </div>
  );
}
