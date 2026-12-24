import { ApiError, apiRequest, getCsrfToken } from "./api";

/* -------------------------------------------------------------------------- */
/* Contract types                                                             */
/* -------------------------------------------------------------------------- */

export type AiModelType = "openai-compatible" | "anthropic";

export type AiModelOption = {
  key: string;
  label: string;
  providerLabel: string;
  modelLabel: string;
  type: AiModelType;
  source: "server" | "client";
};

export type AiClientProviderPayload = {
  label: string;
  type: AiModelType;
  baseUrl: string;
  apiKey: string;
  model: string;
  modelLabel?: string;
};

export type AiCapabilities = {
  available: boolean;
  models: AiModelOption[];
  search: { available: boolean; provider: string | null };
  learningAnalysisAvailable: boolean;
};

export type AiConversation = {
  id: string;
  title: string;
  modelKey: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AiConversationSummary = AiConversation & { messageCount: number };

export type AiCitation = {
  index: number;
  title: string;
  url: string;
  snippet: string;
};

export type AiMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: AiCitation[];
  promptTokens: number | null;
  completionTokens: number | null;
  createdAt: string;
};

export type AiConversationDetail = {
  conversation: AiConversation;
  messages: AiMessage[];
};

export type AiStreamMeta = {
  conversationId: string;
  userMessageId: string;
  modelKey: string;
  modelLabel: string;
  searchUsed: boolean;
  citations: AiCitation[];
};

export type AiStreamDelta = { content: string };

export type AiStreamDone = {
  messageId: string;
  conversationId: string;
  title: string;
  modelKey: string;
  citations: AiCitation[];
  usage: { promptTokens: number; completionTokens: number } | null;
  createdAt: string;
};

export type AiStreamError = { code: string; message: string };

export type AiStreamHandlers = {
  onMeta?: (payload: AiStreamMeta) => void;
  onDelta?: (payload: AiStreamDelta) => void;
  onDone?: (payload: AiStreamDone) => void;
  onError?: (payload: AiStreamError) => void;
};

export type AiCreateConversationInput = { title?: string; modelKey?: string; clientProvider?: AiClientProviderPayload };

export type AiSendMessageInput = {
  content: string;
  modelKey?: string;
  searchEnabled?: boolean;
  clientProvider?: AiClientProviderPayload;
};

export type AiInsight = { title: string; detail: string; actionPath?: string };

export type AiLearningMetrics = {
  totalStudySeconds: number;
  todayStudySeconds: number;
  practiceTotal: number;
  accuracy: number | null;
  examSubmitted: number;
  averageExamPercent: number | null;
  dueWrongCount: number;
  masteredWrongCount: number;
  streakDays: number;
  dailyGoalMinutes: number;
};

export type AiLearningAnalysis = {
  generatedAt: string;
  rangeDays: number;
  timezone: string;
  hasEnoughData: boolean;
  metrics: AiLearningMetrics;
  strengths: AiInsight[];
  needsAttention: AiInsight[];
  studyHabits: AiInsight[];
};

/* -------------------------------------------------------------------------- */
/* Errors & helpers                                                           */
/* -------------------------------------------------------------------------- */

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

export function aiErrorMessage(error: unknown, fallback = "请求失败，请稍后重试。"): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

function createAbortError(): DOMException {
  return new DOMException("已停止生成。", "AbortError");
}

function fallbackHttpMessage(status: number): string {
  if (status === 400) return "请求有误，请检查输入后重试。";
  if (status === 401) return "登录状态已失效，请重新登录。";
  if (status === 404) return "没有找到这个对话。";
  if (status === 503) return "AI 服务暂时不可用，请稍后重试。";
  return `请求失败（HTTP ${status}），请稍后重试。`;
}

async function parseHttpError(response: Response): Promise<ApiError> {
  type ErrorPayload = { error?: { code?: unknown; message?: unknown } };
  let payload: ErrorPayload | null = null;
  try {
    payload = (await response.json()) as ErrorPayload;
  } catch {
    payload = null;
  }
  if (response.status === 401) window.dispatchEvent(new Event("study-os:unauthorized"));
  const error = payload?.error;
  const code =
    typeof error?.code === "string" && error.code.trim() ? error.code : "REQUEST_FAILED";
  const message =
    typeof error?.message === "string" && error.message.trim()
      ? error.message
      : fallbackHttpMessage(response.status);
  return new ApiError(response.status, code, message);
}

/* -------------------------------------------------------------------------- */
/* REST endpoints                                                             */
/* -------------------------------------------------------------------------- */

export function getAiCapabilities(): Promise<AiCapabilities> {
  return apiRequest<AiCapabilities>("/ai/capabilities");
}

export async function listAiConversations(): Promise<AiConversationSummary[]> {
  const data = await apiRequest<{ conversations: AiConversationSummary[] }>("/ai/conversations");
  return Array.isArray(data.conversations) ? data.conversations : [];
}

export async function createAiConversation(
  input: AiCreateConversationInput = {},
): Promise<AiConversation> {
  const data = await apiRequest<{ conversation: AiConversation }>("/ai/conversations", {
    method: "POST",
    body: input,
  });
  return data.conversation;
}

export function getAiConversation(id: string): Promise<AiConversationDetail> {
  return apiRequest<AiConversationDetail>(`/ai/conversations/${encodeURIComponent(id)}`);
}

export async function renameAiConversation(id: string, title: string): Promise<AiConversation> {
  const data = await apiRequest<{ conversation: AiConversation }>(
    `/ai/conversations/${encodeURIComponent(id)}`,
    { method: "PATCH", body: { title } },
  );
  return data.conversation;
}

export async function deleteAiConversation(id: string): Promise<void> {
  await apiRequest<void>(`/ai/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function getAiLearningAnalysis(): Promise<AiLearningAnalysis> {
  return apiRequest<AiLearningAnalysis>("/ai/learning-analysis");
}

/* -------------------------------------------------------------------------- */
/* SSE streaming                                                              */
/* -------------------------------------------------------------------------- */

type SseBlock = { event: string; data: string };

/**
 * A blank line separates SSE events. CRLF, LF and lone CR are all accepted,
 * including mixed pairs such as CRLF + LF, without ever splitting one CRLF
 * into two line endings.
 */
const SSE_BOUNDARY = /\r\n\r\n|\r\n\n|\r\n\r|\n\r\n|\n\n|\n\r|\r\r\n|\r\r/;

function parseSseBlock(block: string): SseBlock | null {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split(/\r\n|\r|\n/)) {
    // Blank lines and keep-alive comments (": keep-alive") carry no payload.
    if (!line || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  if (data.length === 0) return null;
  return { event, data: data.join("\n") };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * POST a chat message and consume the server's SSE response incrementally.
 *
 * `onDone` / `onError` are invoked for the terminal server events. A stream
 * that ends without either terminal event throws AI_STREAM_INCOMPLETE. Aborting
 * the supplied signal rejects with an AbortError; callers can detect it with
 * `isAbortError` and keep any partial text they have collected via onDelta.
 */
export async function streamAiMessage(
  conversationId: string,
  input: AiSendMessageInput,
  handlers: AiStreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) throw createAbortError();

  let csrfToken: string;
  try {
    csrfToken = await getCsrfToken();
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw createAbortError();
    throw error;
  }
  if (signal?.aborted) throw createAbortError();

  let response: Response;
  try {
    response = await fetch(
      `/api/v1/ai/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          "X-CSRF-Token": csrfToken,
        },
        credentials: "include",
        body: JSON.stringify(input),
        signal,
      },
    );
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw createAbortError();
    throw new ApiError(0, "NETWORK_ERROR", "无法连接 AI 服务，请检查网络后重试。");
  }

  if (!response.ok) throw await parseHttpError(response);
  if (!response.body) {
    throw new ApiError(502, "AI_STREAM_ERROR", "服务没有返回可读取的回答流，请稍后重试。");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;

  function dispatch(block: string): boolean {
    const parsed = parseSseBlock(block);
    if (!parsed) return false;
    let payload: unknown;
    try {
      payload = JSON.parse(parsed.data);
    } catch {
      return false;
    }
    const record = asRecord(payload);
    if (!record) return false;

    if (parsed.event === "meta") {
      handlers.onMeta?.(record as unknown as AiStreamMeta);
      return false;
    }
    if (parsed.event === "delta") {
      handlers.onDelta?.(record as unknown as AiStreamDelta);
      return false;
    }
    if (parsed.event === "done") {
      handlers.onDone?.(record as unknown as AiStreamDone);
      return true;
    }
    if (parsed.event === "error") {
      handlers.onError?.(record as unknown as AiStreamError);
      return true;
    }
    // Unknown events are ignored so newer servers can add fields/events safely.
    return false;
  }

  try {
    while (!finished) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary = SSE_BOUNDARY.exec(buffer);
      while (boundary) {
        const block = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        if (dispatch(block)) {
          finished = true;
          break;
        }
        boundary = SSE_BOUNDARY.exec(buffer);
      }
    }

    if (!finished) {
      buffer += decoder.decode();
      let boundary = SSE_BOUNDARY.exec(buffer);
      while (boundary) {
        const block = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        if (dispatch(block)) {
          finished = true;
          break;
        }
        boundary = SSE_BOUNDARY.exec(buffer);
      }
      // Tolerate a final event that was not followed by a blank line.
      if (!finished && buffer.trim()) finished = dispatch(buffer);
    }
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw createAbortError();
    throw new ApiError(0, "AI_STREAM_ERROR", "回答连接中断，请稍后重试。");
  } finally {
    if (finished) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }

  if (!finished) {
    if (signal?.aborted) throw createAbortError();
    throw new ApiError(502, "AI_STREAM_INCOMPLETE", "回答意外中断，请稍后重试。");
  }
}
