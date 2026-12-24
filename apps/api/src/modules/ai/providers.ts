import { z } from "zod";
import { config } from "../../config";
import { AppError } from "../../lib/errors";

const providerSchema = z.object({
  id: z.string().min(1).max(40).regex(/^[a-z0-9_-]+$/i),
  label: z.string().min(1).max(60),
  type: z.enum(["openai-compatible", "anthropic"]),
  baseUrl: z.string().url(),
  apiKey: z.string().min(1),
  models: z.array(z.object({ id: z.string().min(1).max(100), label: z.string().min(1).max(100).optional() })).min(1),
});
const providersSchema = z.array(providerSchema).max(20);
export type AiProviderConfig = z.infer<typeof providerSchema>;
export type AiModelOption = { key: string; label: string; providerId: string; providerLabel: string; model: string; modelLabel: string; type: AiProviderConfig["type"] };

let cachedRaw: string | null = null;
let cachedProviders: AiProviderConfig[] = [];

function providers(): AiProviderConfig[] {
  const raw = config.aiProvidersJson.trim();
  if (cachedRaw === raw) return cachedProviders;
  cachedRaw = raw;
  if (!raw) { cachedProviders = []; return cachedProviders; }
  try {
    const parsed = providersSchema.parse(JSON.parse(raw));
    cachedProviders = parsed.map((provider) => ({ ...provider, baseUrl: provider.baseUrl.replace(/\/+$/, "") }));
  } catch {
    console.warn("[ai] AI_PROVIDERS_JSON 格式无效，AI 功能保持不可用。");
    cachedProviders = [];
  }
  return cachedProviders;
}

export function listModelOptions(): AiModelOption[] {
  return providers().flatMap((provider) => provider.models.map((model) => ({
    key: `${provider.id}:${model.id}`,
    label: `${provider.label} · ${model.label ?? model.id}`,
    providerId: provider.id,
    providerLabel: provider.label,
    model: model.id,
    modelLabel: model.label ?? model.id,
    type: provider.type,
  })));
}

export function resolveModel(key: string) {
  const separator = key.indexOf(":");
  if (separator <= 0) return null;
  const providerId = key.slice(0, separator);
  const modelId = key.slice(separator + 1);
  const provider = providers().find((entry) => entry.id === providerId);
  if (!provider || !provider.models.some((model) => model.id === modelId)) return null;
  return { provider, model: modelId, option: listModelOptions().find((entry) => entry.key === key)! };
}

export function getAiCapabilities() {
  const models = listModelOptions();
  const searchAvailable = Boolean(config.searchApiKey.trim());
  return {
    available: models.length > 0,
    models: models.map((model) => ({ key: model.key, label: model.label, providerLabel: model.providerLabel, modelLabel: model.modelLabel, type: model.type })),
    search: { available: searchAvailable, provider: searchAvailable ? "Tavily-compatible" : null },
  };
}

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type ModelStreamEvent = { type: "delta"; content: string } | { type: "usage"; promptTokens: number; completionTokens: number };

async function* readSseData(response: Response): AsyncGenerator<string> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const block = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const data = block.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
        if (data) yield data;
      }
    }
    const trailing = buffer.trim();
    if (trailing) {
      const data = trailing.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
      if (data) yield data;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function* streamModel(options: { modelKey: string; messages: ChatMessage[]; signal: AbortSignal }): AsyncGenerator<ModelStreamEvent> {
  const resolved = resolveModel(options.modelKey);
  if (!resolved) throw new AppError(400, "AI_MODEL_NOT_FOUND", "所选模型不可用。");
  const { provider, model } = resolved;
  const timeout = AbortSignal.timeout(120_000);
  const signal = AbortSignal.any([options.signal, timeout]);
  const url = provider.type === "anthropic" ? `${provider.baseUrl}/v1/messages` : `${provider.baseUrl}/chat/completions`;
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "text/event-stream" };
  let body: unknown;
  if (provider.type === "anthropic") {
    headers["x-api-key"] = provider.apiKey;
    headers["anthropic-version"] = "2023-06-01";
    const system = options.messages.filter((message) => message.role === "system").map((message) => message.content).join("\n\n");
    body = {
      model,
      max_tokens: 2048,
      stream: true,
      ...(system ? { system } : {}),
      messages: options.messages.filter((message) => message.role !== "system").map((message) => ({ role: message.role, content: message.content })),
    };
  } else {
    headers.Authorization = `Bearer ${provider.apiKey}`;
    body = { model, messages: options.messages, stream: true, stream_options: { include_usage: true } };
  }
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal });
  } catch (error) {
    if (options.signal.aborted) throw error;
    throw new AppError(502, "AI_UPSTREAM_UNAVAILABLE", "模型服务暂时无法连接，请稍后重试。");
  }
  if (!response.ok) throw new AppError(502, "AI_UPSTREAM_ERROR", `模型服务暂时不可用（HTTP ${response.status}），请稍后重试。`);

  let promptTokens = 0;
  let completionTokens = 0;
  for await (const data of readSseData(response)) {
    if (data === "[DONE]") break;
    let payload: Record<string, unknown>;
    try { payload = JSON.parse(data) as Record<string, unknown>; } catch { continue; }
    if (provider.type === "anthropic") {
      const type = payload.type as string | undefined;
      if (type === "message_start") {
        const usage = (payload.message as { usage?: { input_tokens?: number } } | undefined)?.usage;
        promptTokens = usage?.input_tokens ?? promptTokens;
      } else if (type === "content_block_delta") {
        const delta = payload.delta as { type?: string; text?: string } | undefined;
        if (delta?.type === "text_delta" && typeof delta.text === "string") yield { type: "delta", content: delta.text };
      } else if (type === "message_delta") {
        const usage = payload.usage as { output_tokens?: number } | undefined;
        completionTokens = usage?.output_tokens ?? completionTokens;
      } else if (type === "error") {
        throw new AppError(502, "AI_STREAM_ERROR", "模型服务在回答过程中出错，请重试。");
      }
    } else {
      const choices = payload.choices as Array<{ delta?: { content?: unknown } }> | undefined;
      const content = choices?.[0]?.delta?.content;
      if (typeof content === "string" && content.length > 0) yield { type: "delta", content };
      const usage = payload.usage as { prompt_tokens?: number; completion_tokens?: number } | null | undefined;
      if (usage) {
        promptTokens = usage.prompt_tokens ?? promptTokens;
        completionTokens = usage.completion_tokens ?? completionTokens;
      }
      const error = payload.error as { message?: string } | undefined;
      if (error) throw new AppError(502, "AI_STREAM_ERROR", "模型服务在回答过程中出错，请重试。");
    }
  }
  if (promptTokens || completionTokens) yield { type: "usage", promptTokens, completionTokens };
}

export type SearchResult = { title: string; url: string; snippet: string };

export async function webSearch(query: string, limit = 5): Promise<SearchResult[]> {
  if (!config.searchApiKey.trim()) throw new AppError(400, "SEARCH_NOT_CONFIGURED", "尚未配置联网搜索服务。");
  let response: Response;
  try {
    response = await fetch(`${config.searchApiUrl}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: config.searchApiKey, query, max_results: limit, search_depth: "basic" }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new AppError(502, "SEARCH_FAILED", "联网搜索暂时不可用，请稍后重试。");
  }
  if (!response.ok) throw new AppError(502, "SEARCH_FAILED", "联网搜索暂时不可用，请稍后重试。");
  const payload = (await response.json().catch(() => null)) as { results?: Array<{ title?: unknown; url?: unknown; content?: unknown; snippet?: unknown }> } | null;
  const rows = Array.isArray(payload?.results) ? payload.results : [];
  const results: SearchResult[] = [];
  for (const row of rows) {
    if (typeof row.url !== "string" || typeof row.title !== "string") continue;
    let parsed: URL;
    try { parsed = new URL(row.url); } catch { continue; }
    if (!["http:", "https:"].includes(parsed.protocol)) continue;
    results.push({ title: row.title.slice(0, 300), url: parsed.toString().slice(0, 2000), snippet: String(row.content ?? row.snippet ?? "").replace(/\s+/g, " ").slice(0, 600) });
    if (results.length >= limit) break;
  }
  return results;
}
