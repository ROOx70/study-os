import { CircleAlert, LoaderCircle, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useToast } from "../../../app/ToastProvider";
import { Button } from "../../../components/ui/Button";
import {
  aiErrorMessage,
  createAiConversation,
  getAiConversation,
  isAbortError,
  listAiConversations,
  streamAiMessage,
  type AiCapabilities,
  type AiClientProviderPayload,
  type AiCitation,
  type AiConversation,
  type AiConversationSummary,
} from "../../../lib/ai-api";
import {
  clientModelKey,
  getClientProviderPayload,
  isClientModelKey,
  readClientAiConfig,
} from "../../../lib/ai-client-config";
import { ChatComposer } from "./ChatComposer";
import { DeleteConversationDialog, RenameConversationDialog } from "./ChatDialogs";
import { ChatHeader } from "./ChatHeader";
import { ChatMessages, type ChatMessageItem, type StreamPhase } from "./ChatMessages";
import { CapabilityError, CapabilityLoading, CapabilityUnavailable } from "./ChatSupport";
import { ConversationSidebar } from "./ConversationSidebar";

const MODEL_STORAGE_KEY = "study-os:ai-model";

function readStoredModelKey(): string {
  try {
    return window.localStorage.getItem(MODEL_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function persistModelKey(key: string): void {
  if (!key) return;
  try {
    window.localStorage.setItem(MODEL_STORAGE_KEY, key);
  } catch {
    // Local storage is only a convenience; the selector still works without it.
  }
}

function conversationFromSummary(summary: AiConversationSummary): AiConversation {
  return {
    id: summary.id,
    title: summary.title,
    modelKey: summary.modelKey,
    createdAt: summary.createdAt,
    updatedAt: summary.updatedAt,
  };
}

export type ChatPanelProps = {
  capabilities: AiCapabilities | null;
  capabilitiesLoading: boolean;
  capabilitiesError: string;
  onRetryCapabilities: () => void;
  onOpenAnalysis: () => void;
  active: boolean;
};

export function ChatPanel({
  capabilities,
  capabilitiesLoading,
  capabilitiesError,
  onRetryCapabilities,
  onOpenAnalysis,
  active,
}: ChatPanelProps) {
  const { showToast } = useToast();

  const [conversations, setConversations] = useState<AiConversationSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [listReloadKey, setListReloadKey] = useState(0);

  const [currentId, setCurrentId] = useState<string | null>(null);
  const [currentConversation, setCurrentConversation] = useState<AiConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState("");

  const [input, setInput] = useState("");
  const [selectedModelKey, setSelectedModelKey] = useState<string>(readStoredModelKey);
  const [searchEnabled, setSearchEnabled] = useState(false);

  const [streaming, setStreaming] = useState(false);
  const [streamPhase, setStreamPhase] = useState<StreamPhase>("idle");
  const [streamingText, setStreamingText] = useState("");
  const [streamingCitations, setStreamingCitations] = useState<AiCitation[]>([]);
  const [streamingModelLabel, setStreamingModelLabel] = useState("");
  const [sendError, setSendError] = useState("");
  const [stoppedNotice, setStoppedNotice] = useState("");

  const [renameTarget, setRenameTarget] = useState<AiConversationSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AiConversationSummary | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const streamingRef = useRef(false);
  const requestSeqRef = useRef(0);
  const autoSelectDoneRef = useRef(false);
  const tempIdRef = useRef(0);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const models = capabilities?.models ?? [];
  const available = capabilities?.available === true;
  const searchAvailable = capabilities?.search.available === true;
  const effectiveModelKey = models.some((model) => model.key === selectedModelKey)
    ? selectedModelKey
    : (models[0]?.key ?? "");
  const composerDisabled =
    !available || streaming || messagesLoading || listLoading || Boolean(messagesError);
  const canSend = !composerDisabled && input.trim().length > 0;
  const inputPlaceholder = streaming
    ? "正在生成回答…"
    : messagesError
      ? "请先重试加载对话"
      : messagesLoading || listLoading
        ? "正在准备对话…"
        : "输入你的问题…";

  /* ----------------------------- effects ----------------------------- */

  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (capabilities && !capabilities.available) abortRef.current?.abort();
  }, [capabilities]);

  useEffect(() => {
    if (!available) {
      requestSeqRef.current += 1;
      autoSelectDoneRef.current = false;
      setConversations([]);
      setListLoading(true);
      setListError("");
      setCurrentId(null);
      setCurrentConversation(null);
      setMessages([]);
      setMessagesError("");
      setMessagesLoading(false);
      setSendError("");
      setStoppedNotice("");
      return;
    }

    let cancelled = false;
    setListLoading(true);
    setListError("");
    listAiConversations()
      .then((list) => {
        if (cancelled) return;
        setConversations(list);
        if (!autoSelectDoneRef.current) {
          autoSelectDoneRef.current = true;
          const latest = list[0];
          if (latest) openConversation(latest.id, conversationFromSummary(latest));
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setListError(aiErrorMessage(error, "对话列表暂时没有读取出来，请稍后重试。"));
      })
      .finally(() => {
        if (!cancelled) setListLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [available, listReloadKey]);

  useEffect(() => {
    if (!active || !followLatest.current) return;
    const container = messagesScrollRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
  }, [
    active,
    messages,
    streaming,
    streamingText,
    streamPhase,
    messagesLoading,
    messagesError,
    sendError,
    stoppedNotice,
    currentId,
  ]);

  /* ----------------------------- conversation loading ----------------------------- */

  function openConversation(id: string, fallback?: AiConversation) {
    if (streamingRef.current) return;
    const seq = ++requestSeqRef.current;
    const fromList = conversations.find((item) => item.id === id);
    const summary = fallback ?? (fromList ? conversationFromSummary(fromList) : undefined);
    followLatest.current = true;
    setCurrentId(id);
    setCurrentConversation(summary ?? null);
    setMessages([]);
    setMessagesError("");
    setMessagesLoading(true);
    setSendError("");
    setStoppedNotice("");
    setStreamingText("");
    setStreamingCitations([]);
    setStreamingModelLabel("");

    getAiConversation(id)
      .then((detail) => {
        if (requestSeqRef.current !== seq) return;
        setMessages(detail.messages);
        setCurrentConversation(detail.conversation);
        setConversations((previous) =>
          previous.map((item) =>
            item.id === detail.conversation.id
              ? { ...item, ...detail.conversation, messageCount: detail.messages.length }
              : item,
          ),
        );
        const conversationModel = detail.conversation.modelKey;
        if (conversationModel && (capabilities?.models ?? []).some((model) => model.key === conversationModel)) {
          setSelectedModelKey(conversationModel);
          persistModelKey(conversationModel);
        }
      })
      .catch((error: unknown) => {
        if (requestSeqRef.current !== seq) return;
        setMessagesError(aiErrorMessage(error, "对话内容暂时没有读取出来，请稍后重试。"));
      })
      .finally(() => {
        if (requestSeqRef.current === seq) setMessagesLoading(false);
      });
  }

  function selectConversation(id: string) {
    if (streamingRef.current) return;
    if (id === currentId) return;
    openConversation(id);
  }

  function startNewConversation() {
    if (streamingRef.current) return;
    requestSeqRef.current += 1;
    autoSelectDoneRef.current = true;
    setCurrentId(null);
    setCurrentConversation(null);
    setMessages([]);
    setMessagesError("");
    setMessagesLoading(false);
    setSendError("");
    setStoppedNotice("");
    setInput("");
    setStreamingText("");
    setStreamingCitations([]);
    setStreamingModelLabel("");
    window.setTimeout(() => textareaRef.current?.focus(), 0);
  }

  function handlePickSuggestion(text: string) {
    if (composerDisabled) return;
    setInput(text);
    setSendError("");
    window.setTimeout(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    }, 0);
  }

  function handleModelChange(key: string) {
    setSelectedModelKey(key);
    persistModelKey(key);
  }

  function handleSearchChange(enabled: boolean) {
    if (!searchAvailable) return;
    setSearchEnabled(enabled);
  }

  /* ----------------------------- rename / delete ----------------------------- */

  function handleRenamed(updated: AiConversation) {
    setConversations((previous) =>
      previous.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
    );
    if (currentId === updated.id) {
      setCurrentConversation((previous) => (previous ? { ...previous, ...updated } : updated));
    }
    showToast("对话标题已更新。", "success");
  }

  function handleDeleted(target: AiConversationSummary) {
    setDeleteTarget(null);
    const remaining = conversations.filter((item) => item.id !== target.id);
    setConversations(remaining);
    if (currentId === target.id) {
      requestSeqRef.current += 1;
      setSendError("");
      setStoppedNotice("");
      setMessagesError("");
      setMessagesLoading(false);
      const next = remaining[0];
      if (next) {
        openConversation(next.id, conversationFromSummary(next));
      } else {
        setCurrentId(null);
        setCurrentConversation(null);
        setMessages([]);
      }
    }
    showToast(`对话「${target.title}」已删除。`, "success");
  }

  /* ----------------------------- streaming send ----------------------------- */

  function stopGeneration() {
    if (!streamingRef.current) return;
    setStreamPhase("stopping");
    abortRef.current?.abort();
  }

  function localProviderFor(modelKey: string): AiClientProviderPayload | null {
    if (!isClientModelKey(modelKey)) return null;
    const config = readClientAiConfig();
    if (!config || clientModelKey(config.model) !== modelKey) return null;
    return getClientProviderPayload(config);
  }

  async function handleSend() {
    const content = input.trim();
    if (
      !capabilities?.available ||
      !content ||
      streamingRef.current ||
      messagesLoading ||
      messagesError ||
      listLoading ||
      !effectiveModelKey
    ) {
      return;
    }

    const clientProvider = isClientModelKey(effectiveModelKey)
      ? localProviderFor(effectiveModelKey)
      : undefined;
    if (isClientModelKey(effectiveModelKey) && !clientProvider) {
      setSendError("浏览器中的模型 API 配置已变化，请到「模型 API 设置」重新保存后再试。");
      return;
    }

    autoSelectDoneRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    followLatest.current = true;
    streamingRef.current = true;
    setStreaming(true);
    setStreamPhase("waiting");
    setSendError("");
    setStoppedNotice("");
    setStreamingText("");
    setStreamingCitations([]);
    setStreamingModelLabel(models.find((model) => model.key === effectiveModelKey)?.label ?? "");
    setInput("");

    const localUserId = `local-user-${++tempIdRef.current}`;
    const optimisticUser: ChatMessageItem = {
      id: localUserId,
      role: "user",
      content,
      citations: [],
      promptTokens: null,
      completionTokens: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((previous) => [...previous, optimisticUser]);

    let conversationId = currentId;
    let accumulated = "";
    let metaCitations: AiCitation[] = [];
    const terminal: { done: boolean; error: { code: string; message: string } | null } = {
      done: false,
      error: null,
    };

    try {
      if (!conversationId) {
        const created = await createAiConversation({
          modelKey: effectiveModelKey,
          ...(clientProvider ? { clientProvider } : {}),
        });
        conversationId = created.id;
        setCurrentId(created.id);
        setCurrentConversation(created);
        setConversations((previous) => [
          { ...created, messageCount: 0 },
          ...previous.filter((item) => item.id !== created.id),
        ]);
      }
      controller.signal.throwIfAborted();

      await streamAiMessage(
        conversationId,
        {
          content,
          modelKey: effectiveModelKey,
          searchEnabled: searchEnabled && searchAvailable,
          ...(clientProvider ? { clientProvider } : {}),
        },
        {
          onMeta(meta) {
            setMessages((previous) =>
              previous.map((message) =>
                message.id === localUserId ? { ...message, id: meta.userMessageId } : message,
              ),
            );
            metaCitations = Array.isArray(meta.citations) ? meta.citations : [];
            setStreamingCitations(metaCitations);
            if (meta.modelLabel) setStreamingModelLabel(meta.modelLabel);
            setStreamPhase("streaming");

            const now = new Date().toISOString();
            const newTitle = content.replace(/\s+/g, " ").slice(0, 40) || "新对话";
            setCurrentConversation((previous) => {
              if (!previous) return previous;
              return {
                ...previous,
                modelKey: meta.modelKey,
                updatedAt: now,
                ...(previous.title === "新对话" ? { title: newTitle } : {}),
              };
            });
            setConversations((previous) => {
              const target = previous.find((item) => item.id === meta.conversationId);
              if (!target || target.title !== "新对话") return previous;
              const updated: AiConversationSummary = {
                ...target,
                title: newTitle,
                modelKey: meta.modelKey,
                updatedAt: now,
              };
              return [updated, ...previous.filter((item) => item.id !== meta.conversationId)];
            });
          },
          onDelta(delta) {
            if (typeof delta.content !== "string" || !delta.content) return;
            accumulated += delta.content;
            setStreamingText(accumulated);
            setStreamPhase("streaming");
          },
          onDone(done) {
            terminal.done = true;
            const citations = Array.isArray(done.citations) ? done.citations : metaCitations;
            const assistant: ChatMessageItem = {
              id: done.messageId,
              role: "assistant",
              content: accumulated,
              citations,
              promptTokens: done.usage?.promptTokens ?? null,
              completionTokens: done.usage?.completionTokens ?? null,
              createdAt: done.createdAt,
            };
            setMessages((previous) => [...previous, assistant]);
            setCurrentConversation((previous) =>
              previous
                ? { ...previous, title: done.title, modelKey: done.modelKey, updatedAt: done.createdAt }
                : previous,
            );
            setConversations((previous) => {
              const existing = previous.find((item) => item.id === done.conversationId);
              const updated: AiConversationSummary = existing
                ? {
                    ...existing,
                    title: done.title,
                    modelKey: done.modelKey,
                    updatedAt: done.createdAt,
                    messageCount: existing.messageCount + 2,
                  }
                : {
                    id: done.conversationId,
                    title: done.title,
                    modelKey: done.modelKey,
                    createdAt: done.createdAt,
                    updatedAt: done.createdAt,
                    messageCount: 2,
                  };
              return [updated, ...previous.filter((item) => item.id !== done.conversationId)];
            });
          },
          onError(payload) {
            terminal.error = {
              code: typeof payload.code === "string" ? payload.code : "AI_STREAM_ERROR",
              message:
                typeof payload.message === "string" && payload.message.trim()
                  ? payload.message
                  : "模型回答中断，请稍后重试。",
            };
          },
        },
        controller.signal,
      );

      if (!terminal.done && terminal.error) throw new Error(terminal.error.message);
    } catch (error) {
      const stopped = controller.signal.aborted || isAbortError(error);
      if (stopped) {
        if (accumulated) {
          const stoppedMessage: ChatMessageItem = {
            id: `local-assistant-${++tempIdRef.current}`,
            role: "assistant",
            content: accumulated,
            citations: metaCitations,
            promptTokens: null,
            completionTokens: null,
            createdAt: new Date().toISOString(),
            localState: "stopped",
          };
          setMessages((previous) => [...previous, stoppedMessage]);
        }
        setStoppedNotice(accumulated ? "" : "已停止生成，未收到回答。");
      } else {
        setSendError(aiErrorMessage(error, "回答失败，请稍后重试。"));
        if (accumulated) {
          const interrupted: ChatMessageItem = {
            id: `local-assistant-${++tempIdRef.current}`,
            role: "assistant",
            content: accumulated,
            citations: metaCitations,
            promptTokens: null,
            completionTokens: null,
            createdAt: new Date().toISOString(),
            localState: "interrupted",
          };
          setMessages((previous) => [...previous, interrupted]);
        }
      }
    } finally {
      abortRef.current = null;
      streamingRef.current = false;
      setStreaming(false);
      setStreamPhase("idle");
      setStreamingText("");
      setStreamingCitations([]);
      setStreamingModelLabel("");
    }
  }

  /* ----------------------------- capability branches ----------------------------- */

  if (capabilitiesLoading && !capabilities) return <CapabilityLoading />;
  if (!capabilities) {
    return (
      <CapabilityError
        message={capabilitiesError || "AI 能力状态暂时没有读取出来，请稍后重试。"}
        onRetry={onRetryCapabilities}
        retrying={capabilitiesLoading}
      />
    );
  }
  if (!capabilities.available) {
    return (
      <CapabilityUnavailable
        onOpenAnalysis={onOpenAnalysis}
        onRetry={onRetryCapabilities}
        retrying={capabilitiesLoading}
      />
    );
  }

  const currentTitle = currentConversation?.title ?? "新对话";

  return (
    <>
      <div
        className="paper-panel grid min-w-0 overflow-hidden rounded-[24px] lg:h-[min(74vh,48rem)] lg:min-h-[38rem] lg:grid-cols-[17rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]"
        data-testid="ai-chat-workspace"
      >
        <ConversationSidebar
          conversations={conversations}
          currentId={currentId}
          listLoading={listLoading}
          listError={listError}
          actionsDisabled={streaming}
          onNew={startNewConversation}
          onRetryList={() => setListReloadKey((key) => key + 1)}
          onSelect={selectConversation}
          onRename={(conversation) => {
            if (!streamingRef.current) setRenameTarget(conversation);
          }}
          onDelete={(conversation) => {
            if (!streamingRef.current) setDeleteTarget(conversation);
          }}
        />

        <section className="flex min-h-0 min-w-0 flex-col bg-surface" aria-label="AI 对话">
          <ChatHeader
            title={currentTitle}
            hasConversation={currentId !== null}
            streaming={streaming}
            models={models}
            modelKey={effectiveModelKey}
            onModelChange={handleModelChange}
            searchAvailable={searchAvailable}
            searchEnabled={searchEnabled}
            onSearchChange={handleSearchChange}
          />

          <div
            ref={messagesScrollRef}
            className="h-[min(58dvh,34rem)] min-h-[16rem] min-w-0 overflow-y-auto lg:h-auto lg:min-h-0 lg:flex-1"
            onScroll={event => {
              const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
              followLatest.current = scrollHeight - clientHeight - scrollTop < 48;
            }}
            role="log"
            aria-label="对话消息"
            aria-busy={streaming || messagesLoading}
            tabIndex={0}
            data-testid="ai-message-scroll"
          >
            {messagesLoading ? (
              <div
                className="flex h-full min-h-[16rem] flex-col items-center justify-center gap-3 px-4 py-12 text-center"
                role="status"
                aria-live="polite"
              >
                <LoaderCircle className="size-5 animate-spin text-accent" aria-hidden="true" />
                <p className="text-[0.78rem] leading-6 text-muted">正在读取对话…</p>
              </div>
            ) : messagesError ? (
              <div
                className="flex h-full min-h-[16rem] flex-col items-center justify-center px-5 py-10 text-center"
                role="alert"
              >
                <span
                  className="grid size-11 place-items-center rounded-full border border-clay/30 bg-clay-wash text-clay"
                  aria-hidden="true"
                >
                  <CircleAlert className="size-5" />
                </span>
                <h3 className="mt-3 font-serif text-[1.2rem] font-semibold tracking-[-0.02em] text-ink">
                  对话没有加载成功
                </h3>
                <p className="mt-2 max-w-md text-[0.76rem] leading-6 text-muted [overflow-wrap:anywhere]">
                  {messagesError}
                </p>
                {currentId ? (
                  <Button
                    variant="secondary"
                    size="md"
                    className="mt-4"
                    onClick={() => openConversation(currentId)}
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    重试
                  </Button>
                ) : null}
              </div>
            ) : (
              <ChatMessages
                messages={messages}
                streaming={streaming}
                streamPhase={streamPhase}
                streamingText={streamingText}
                streamingCitations={streamingCitations}
                streamingModelLabel={streamingModelLabel}
                onPickSuggestion={handlePickSuggestion}
              />
            )}
          </div>

          <ChatComposer
            input={input}
            onInputChange={setInput}
            textareaRef={textareaRef}
            disabled={!available || messagesLoading || listLoading || Boolean(messagesError)}
            streaming={streaming}
            streamPhase={streamPhase}
            canSend={canSend}
            placeholder={inputPlaceholder}
            sendError={sendError}
            stoppedNotice={stoppedNotice}
            onDismissSendError={() => setSendError("")}
            onDismissStoppedNotice={() => setStoppedNotice("")}
            onSend={() => void handleSend()}
            onStop={stopGeneration}
          />
        </section>
      </div>

      <RenameConversationDialog
        target={renameTarget}
        onClose={() => setRenameTarget(null)}
        onRenamed={handleRenamed}
      />
      <DeleteConversationDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={handleDeleted}
      />
    </>
  );
}
