import { isGuest } from "./guest";
import { requireGuestLogin } from "./api";
import type {
  AiCapabilities,
  AiClientProviderPayload,
  AiModelOption,
  AiModelType,
} from "./ai-api";

/**
 * Browser-local AI provider settings (bring your own key).
 *
 * These values live in this browser only. They are sent with the individual
 * chat request and forwarded by the API in memory; they are never written to
 * the account database or server logs.
 */
export const CLIENT_AI_STORAGE_KEY = "study-os:ai-provider:v1";
export const CLIENT_AI_CONFIG_EVENT = "study-os:ai-provider-changed";

export type ClientAiModelSuggestion = { id: string; label: string };
export type ClientAiPreset = {
  id: string;
  label: string;
  type: AiModelType;
  baseUrl: string;
  models: ClientAiModelSuggestion[];
};

// Model IDs are suggestions; the form accepts any model ID the provider offers.
export const CLIENT_AI_PRESETS: ClientAiPreset[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    type: "openai-compatible",
    baseUrl: "https://api.deepseek.com/v1",
    models: [
      { id: "deepseek-chat", label: "DeepSeek Chat" },
      { id: "deepseek-reasoner", label: "DeepSeek Reasoner" },
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    type: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    models: [
      { id: "gpt-4o-mini", label: "GPT-4o mini" },
      { id: "gpt-4o", label: "GPT-4o" },
      { id: "gpt-4.1-mini", label: "GPT-4.1 mini" },
    ],
  },
  {
    id: "anthropic",
    label: "Anthropic",
    type: "anthropic",
    baseUrl: "https://api.anthropic.com",
    models: [
      { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5" },
      { id: "claude-haiku-4-5", label: "Claude Haiku 4.5" },
    ],
  },
  {
    id: "qwen",
    label: "通义千问",
    type: "openai-compatible",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    models: [
      { id: "qwen-plus", label: "Qwen Plus" },
      { id: "qwen-max", label: "Qwen Max" },
      { id: "qwen-turbo", label: "Qwen Turbo" },
    ],
  },
  {
    id: "siliconflow",
    label: "硅基流动",
    type: "openai-compatible",
    baseUrl: "https://api.siliconflow.cn/v1",
    models: [
      { id: "deepseek-ai/DeepSeek-V3", label: "DeepSeek V3" },
      { id: "Qwen/Qwen2.5-72B-Instruct", label: "Qwen2.5 72B" },
    ],
  },
  {
    id: "bigmodel",
    label: "智谱 BigModel",
    type: "openai-compatible",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    models: [
      { id: "glm-4-plus", label: "GLM-4 Plus" },
      { id: "glm-4-flash", label: "GLM-4 Flash" },
    ],
  },
  {
    id: "moonshot",
    label: "Kimi（Moonshot）",
    type: "openai-compatible",
    baseUrl: "https://api.moonshot.cn/v1",
    models: [
      { id: "moonshot-v1-8k", label: "Moonshot v1 8K" },
      { id: "moonshot-v1-32k", label: "Moonshot v1 32K" },
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    type: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    models: [
      { id: "openai/gpt-4o-mini", label: "OpenAI GPT-4o mini" },
      { id: "deepseek/deepseek-chat", label: "DeepSeek Chat" },
    ],
  },
  {
    id: "groq",
    label: "Groq",
    type: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    models: [{ id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B" }],
  },
  {
    id: "gemini",
    label: "Google Gemini",
    type: "openai-compatible",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    models: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
    ],
  },
  {
    id: "custom",
    label: "自定义 / 其他兼容接口",
    type: "openai-compatible",
    baseUrl: "",
    models: [],
  },
];

export type ClientAiConfig = AiClientProviderPayload & {
  presetId: string;
  updatedAt: string;
};

export type ClientAiConfigDraft = AiClientProviderPayload & { presetId: string };

export const EMPTY_CLIENT_AI_PRESET = CLIENT_AI_PRESETS[CLIENT_AI_PRESETS.length - 1]!;

export function findClientAiPreset(presetId: string): ClientAiPreset {
  return CLIENT_AI_PRESETS.find((preset) => preset.id === presetId) ?? EMPTY_CLIENT_AI_PRESET;
}

export function draftFromPreset(preset: ClientAiPreset): ClientAiConfigDraft {
  const firstModel = preset.models[0];
  return {
    presetId: preset.id,
    label: preset.label,
    type: preset.type,
    baseUrl: preset.baseUrl,
    apiKey: "",
    model: firstModel?.id ?? "",
    ...(firstModel?.label ? { modelLabel: firstModel.label } : {}),
  };
}

export function clientModelKey(model: string): string {
  return `client:${model}`;
}

export function isClientModelKey(modelKey: string): boolean {
  return modelKey.startsWith("client:");
}

export function getClientAiModelOption(config: ClientAiConfig): AiModelOption {
  const modelLabel = config.modelLabel?.trim() || config.model;
  return {
    key: clientModelKey(config.model),
    label: `${config.label} · ${modelLabel}`,
    providerLabel: config.label,
    modelLabel,
    type: config.type,
    source: "client",
  };
}

export function withClientAiConfig(
  capabilities: AiCapabilities,
  config: ClientAiConfig | null,
): AiCapabilities {
  if (!config) return capabilities;
  const clientModel = getClientAiModelOption(config);
  return {
    ...capabilities,
    available: true,
    models: [clientModel, ...capabilities.models.filter((model) => model.key !== clientModel.key)],
  };
}

export function getClientProviderPayload(config: ClientAiConfig): AiClientProviderPayload {
  const modelLabel = config.modelLabel?.trim();
  return {
    label: config.label.trim(),
    type: config.type,
    baseUrl: config.baseUrl.trim(),
    apiKey: config.apiKey.trim(),
    model: config.model.trim(),
    ...(modelLabel ? { modelLabel } : {}),
  };
}

export type ClientAiDraftErrors = Record<string, string>;

export function validateClientAiDraft(draft: ClientAiConfigDraft): ClientAiDraftErrors {
  const errors: ClientAiDraftErrors = {};
  if (!draft.label.trim()) errors.label = "请填写连接名称。";
  if (!draft.apiKey.trim()) errors.apiKey = "请填写 API Key。";
  if (!draft.model.trim()) errors.model = "请填写模型 ID。";
  try {
    const url = new URL(draft.baseUrl.trim());
    if (!["http:", "https:"].includes(url.protocol)) errors.baseUrl = "接口地址需要以 http:// 或 https:// 开头。";
    if (url.username || url.password) errors.baseUrl = "接口地址不能包含用户名或密码。";
  } catch {
    errors.baseUrl = "请填写完整的接口地址，例如 https://api.deepseek.com/v1。";
  }
  return errors;
}

export function readClientAiConfig(): ClientAiConfig | null {
  if (isGuest()) return null;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CLIENT_AI_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ClientAiConfig> | null;
    if (
      !parsed ||
      typeof parsed.label !== "string" ||
      typeof parsed.baseUrl !== "string" ||
      typeof parsed.apiKey !== "string" ||
      typeof parsed.model !== "string" ||
      typeof parsed.presetId !== "string" ||
      typeof parsed.updatedAt !== "string" ||
      !["openai-compatible", "anthropic"].includes(parsed.type ?? "")
    ) {
      return null;
    }
    const config: ClientAiConfig = {
      presetId: parsed.presetId,
      label: parsed.label,
      type: parsed.type as AiModelType,
      baseUrl: parsed.baseUrl,
      apiKey: parsed.apiKey,
      model: parsed.model,
      updatedAt: parsed.updatedAt,
      ...(typeof parsed.modelLabel === "string" && parsed.modelLabel.trim()
        ? { modelLabel: parsed.modelLabel }
        : {}),
    };
    // Ignore a half-written or manually corrupted value rather than sending it.
    return Object.keys(validateClientAiDraft(config)).length === 0 ? config : null;
  } catch {
    return null;
  }
}

export function saveClientAiConfig(draft: ClientAiConfigDraft): ClientAiConfig {
  if (isGuest()) requireGuestLogin();
  const config: ClientAiConfig = {
    ...getClientProviderPayload({ ...draft, updatedAt: new Date().toISOString() }),
    presetId: draft.presetId,
    updatedAt: new Date().toISOString(),
  };
  window.localStorage.setItem(CLIENT_AI_STORAGE_KEY, JSON.stringify(config));
  window.dispatchEvent(new Event(CLIENT_AI_CONFIG_EVENT));
  return config;
}

export function clearClientAiConfig(): void {
  if (isGuest()) requireGuestLogin();
  window.localStorage.removeItem(CLIENT_AI_STORAGE_KEY);
  window.dispatchEvent(new Event(CLIENT_AI_CONFIG_EVENT));
}
