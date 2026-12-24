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
export type AiModelOption = { key: string; label: string; providerId: string; providerLabel: string; model: string; modelLabel: string; type: AiProviderConfig["type"]; source: "server" | "client" };
export type ResolvedAiModel = { provider: AiProviderConfig; model: string; option: AiModelOption };

export const clientProviderSchema = z.object({
  label: z.string().trim().min(1, "请填写连接名称。").max(60, "连接名称最多 60 个字符。"),
  type: z.enum(["openai-compatible", "anthropic"]),
  baseUrl: z.string().trim().min(1, "请填写接口地址。").max(500, "接口地址过长。"),
  apiKey: z.string().trim().min(1, "请填写 API Key。").max(500, "API Key 过长。").refine((value) => !/[\u0000-\u001f\u007f]/.test(value), "API Key 格式无效。"),
  model: z.string().trim().min(1, "请填写模型 ID。").max(100, "模型 ID 过长。").refine((value) => !/[\u0000-\u001f\u007f]/.test(value), "模型 ID 格式无效。"),
  modelLabel: z.string().trim().max(100, "模型显示名称最多 100 个字符。").optional(),
});
export type ClientAiProviderInput = z.infer<typeof clientProviderSchema>;

// Browser-supplied credentials are proxied by the API. Restrict the destination
// to trusted HTTPS provider hosts so an authenticated user cannot turn this
// endpoint into a general-purpose SSRF primitive.
const DEFAULT_CLIENT_AI_ALLOWED_HOSTS = [
  "api.deepseek.com",
  "api.openai.com",
  "api.anthropic.com",
  "dashscope.aliyuncs.com",
  "api.siliconflow.cn",
  "open.bigmodel.cn",
  "api.moonshot.cn",
  "openrouter.ai",
  "api.groq.com",
  "generativelanguage.googleapis.com",
];
const CLIENT_MODEL_PREFIX = "client:";

export function clientModelKey(model: string) {
  return `${CLIENT_MODEL_PREFIX}${model}`;
}

function normalizeClientProvider(input: ClientAiProviderInput): AiProviderConfig {
  let parsed: URL;
  try {
    parsed = new URL(input.baseUrl);
  } catch {
    throw new AppError(400, "AI_CLIENT_URL_INVALID", "接口地址不是有效的 URL。");
  }
  if (parsed.username || parsed.password) throw new AppError(400, "AI_CLIENT_URL_INVALID", "接口地址不能包含用户名或密码。");
  if (parsed.search || parsed.hash) throw new AppError(400, "AI_CLIENT_URL_INVALID", "接口地址不能包含查询参数或锚点。");
  const hostname = parsed.hostname.toLowerCase();
  const localTest = config.NODE_ENV !== "production" && ["localhost", "127.0.0.1", "::1"].includes(hostname);
  if (parsed.protocol !== "https:" && !(localTest && parsed.protocol === "http:")) {
    throw new AppError(400, "AI_CLIENT_URL_NOT_ALLOWED", "客户端模型接口必须使用 HTTPS。");
  }
  const allowedHosts = new Set([...DEFAULT_CLIENT_AI_ALLOWED_HOSTS, ...config.aiClientAllowedHosts]);
  if (!localTest && !allowedHosts.has(hostname)) {
    throw new AppError(400, "AI_CLIENT_URL_NOT_ALLOWED", "当前服务允许的 AI 接口域名不包含这个地址，请使用预设中的服务商，或联系管理员将域名加入允许列表。");
  }
  if (!localTest && parsed.port && parsed.port !== "443") throw new AppError(400, "AI_CLIENT_URL_NOT_ALLOWED", "客户端模型接口只允许使用标准 HTTPS 端口。");
  const path = parsed.pathname.replace(/\/+$/, "");
  const modelLabel = input.modelLabel?.trim() || input.model;
  return {
    id: "client",
    label: input.label,
    type: input.type,
    baseUrl: `${parsed.origin}${path}`,
    apiKey: input.apiKey,
    models: [{ id: input.model, label: modelLabel }],
  };
}

function clientModelOption(provider: AiProviderConfig, model: string, key: string): AiModelOption {
  const modelLabel = provider.models[0]?.label ?? model;
  return { key, label: `${provider.label} · ${modelLabel}`, providerId: "client", providerLabel: provider.label, model, modelLabel, type: provider.type, source: "client" };
}

/**
 * Resolve either a server-configured model (`provider:model`) or a browser
 * model (`client:model`). Browser credentials are never cached by this module.
 */
export function resolveRequestModel(modelKey: string | undefined, clientProvider?: ClientAiProviderInput | null): { modelKey: string; resolved: ResolvedAiModel } {
  const requestedKey = modelKey ?? (clientProvider ? clientModelKey(clientProvider.model) : undefined);
  if (requestedKey?.startsWith(CLIENT_MODEL_PREFIX)) {
    if (!clientProvider) throw new AppError(400, "AI_CLIENT_CONFIG_REQUIRED", "这个对话使用浏览器本地的模型配置，请在当前浏览器填写模型 API 后再试。");
    const expectedKey = clientModelKey(clientProvider.model);
    if (requestedKey !== expectedKey) throw new AppError(400, "AI_MODEL_NOT_FOUND", "所选模型与本地配置不一致，请重新选择模型。");
    const provider = normalizeClientProvider(clientProvider);
    return { modelKey: expectedKey, resolved: { provider, model: clientProvider.model, option: clientModelOption(provider, clientProvider.model, expectedKey) } };
  }
  const targetKey = requestedKey ?? listModelOptions()[0]?.key;
  if (!targetKey) throw new AppError(503, "AI_NOT_CONFIGURED", "尚未配置可用的 AI 模型。");
  const resolved = resolveModel(targetKey);
  if (!resolved) throw new AppError(400, "AI_MODEL_NOT_FOUND", "所选模型不可用。");
  return { modelKey: targetKey, resolved };
}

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
    source: "server",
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
    models: models.map((model) => ({ key: model.key, label: model.label, providerLabel: model.providerLabel, modelLabel: model.modelLabel, type: model.type, source: model.source })),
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

export async function* streamModel(options: { modelKey: string; clientProvider?: ClientAiProviderInput | null; messages: ChatMessage[]; signal: AbortSignal }): AsyncGenerator<ModelStreamEvent> {
  const { resolved } = resolveRequestModel(options.modelKey, options.clientProvider);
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
    throw new AppError(502, "AI_UPSTREAM_UNAVAILABLE", provider.id === "client" ? "无法连接你在客户端填写的模型服务，请检查接口地址和网络后重试。" : "模型服务暂时无法连接，请稍后重试。");
  }
  if (!response.ok) {
    const hint = provider.id === "client" ? "请检查客户端填写的 API Key、模型 ID 与接口地址。" : "请稍后重试。";
    throw new AppError(502, "AI_UPSTREAM_ERROR", `模型服务返回错误（HTTP ${response.status}）。${hint}`);
  }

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
