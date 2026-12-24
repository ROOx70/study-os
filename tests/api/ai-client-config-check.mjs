import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

// Run against the isolated test API (3100 / study_os_test), with the local mock provider on 3310.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API = process.env.STUDY_OS_TEST_API_URL ?? "http://127.0.0.1:3100";
const ORIGIN = process.env.STUDY_OS_TEST_WEB_ORIGIN ?? "http://127.0.0.1:4173";
const MOCK = process.env.STUDY_OS_MOCK_AI_URL ?? "http://127.0.0.1:3310";
const env = fs.readFileSync(path.join(ROOT, "apps/api/.env"), "utf8").split(/\r?\n/);
const testUrl = env.find((line) => line.startsWith("TEST_DATABASE_URL="))?.slice("TEST_DATABASE_URL=".length);
if (!testUrl) throw new Error("TEST_DATABASE_URL missing");
const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
const results = [];
let failed = 0;
let userId = null;
const check = (name, condition, detail = "") => {
  const pass = Boolean(condition);
  if (!pass) failed += 1;
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`);
};
const findEvent = (events, name) => events.find((event) => event.event === name)?.data;
const fullText = (events) => events.filter((event) => event.event === "delta").map((event) => event.data.content).join("");
const mockStats = async () => (await fetch(`${MOCK}/mock/stats`)).json();

class Client {
  constructor() { this.cookies = new Map(); this.csrf = null; }
  store(response) {
    for (const raw of response.headers.getSetCookie?.() || []) {
      const [pair] = raw.split(";"); const i = pair.indexOf("="); const k = pair.slice(0, i); const v = pair.slice(i + 1);
      if (v) { this.cookies.set(k, v); if (k === "studyos_csrf") this.csrf = v; } else this.cookies.delete(k);
    }
  }
  async init() { const r = await fetch(`${API}/api/v1/auth/csrf`, { headers: { Origin: ORIGIN } }); this.store(r); this.csrf = (await r.json()).csrfToken; }
  headers(extra = {}) {
    const headers = { Origin: ORIGIN, ...extra };
    const cookie = [...this.cookies].map(([key, value]) => `${key}=${value}`).join("; ");
    if (cookie) headers.Cookie = cookie;
    if (this.csrf) headers["X-CSRF-Token"] = this.csrf;
    return headers;
  }
  async request(method, pathname, body) {
    if (!this.csrf) await this.init();
    const headers = this.headers(body !== undefined ? { "Content-Type": "application/json" } : {});
    const response = await fetch(`${API}/api/v1${pathname}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) });
    this.store(response);
    const text = await response.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: response.status, data };
  }
  async stream(pathname, body) {
    if (!this.csrf) await this.init();
    const response = await fetch(`${API}/api/v1${pathname}`, { method: "POST", headers: this.headers({ "Content-Type": "application/json", Accept: "text/event-stream" }), body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    this.store(response);
    if (response.status !== 200) return { status: response.status, data: await response.json().catch(() => null), events: [] };
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ""; const events = [];
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary;
      while ((boundary = buffer.indexOf("\n\n")) >= 0) {
        const frame = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
        let event = "message"; let data = "";
        for (const line of frame.split("\n")) { if (line.startsWith("event:")) event = line.slice(6).trim(); else if (line.startsWith("data:")) data += line.slice(5).trim(); }
        if (data) { try { events.push({ event, data: JSON.parse(data) }); } catch { /* ignore malformed event */ } }
      }
    }
    return { status: 200, events };
  }
}

async function main() {
  try {
    await prisma.securityRateLimit.deleteMany({});
    const client = new Client();
    const suffix = `${Date.now().toString(36).slice(-5)}${crypto.randomBytes(3).toString("hex")}`;
    const username = `ai_${suffix}`;
    const password = "AiClient#2026";
    const registered = await client.request("POST", "/auth/register", { username, email: `${username}@example.test`, password, confirmPassword: password });
    userId = registered.data?.account?.user?.id ?? null;
    check("测试账户注册成功", registered.status === 201 && Boolean(userId), `status=${registered.status}`);
    const caps = await client.request("GET", "/ai/capabilities");
    check("仅测试环境：此时服务端没有配置模型", caps.status === 200 && caps.data.available === false && caps.data.models.length === 0, JSON.stringify(caps.data));

    const provider = { label: "我的浏览器模型", type: "openai-compatible", baseUrl: "http://127.0.0.1:3310/v1", apiKey: "client-openai-secret-12345", model: "client-study-test", modelLabel: "客户端测试模型" };
    const modelKey = "client:client-study-test";
    const noConfig = await client.request("POST", "/ai/conversations", {});
    check("既无服务端模型也无客户端配置时仍如实拒绝创建对话", noConfig.status === 503 && noConfig.data.error.code === "AI_NOT_CONFIGURED", `status=${noConfig.status}`);
    const missingProvider = await client.request("POST", "/ai/conversations", { modelKey });
    check("只有客户端模型 key 没有对应配置时被拒绝", missingProvider.status === 400 && missingProvider.data.error.code === "AI_CLIENT_CONFIG_REQUIRED", `status=${missingProvider.status}`);

    const created = await client.request("POST", "/ai/conversations", { modelKey, clientProvider: provider });
    const conv = created.data?.conversation;
    check("仅凭客户端配置即可创建使用浏览器本地模型的对话", created.status === 201 && conv?.modelKey === modelKey, JSON.stringify(created.data));
    const noProviderSend = await client.stream(`/ai/conversations/${conv.id}/messages`, { content: "没有提供客户端配置" });
    check("使用客户端模型的对话在发送时缺少配置会被拒绝", noProviderSend.status === 400 && noProviderSend.data.error.code === "AI_CLIENT_CONFIG_REQUIRED", `status=${noProviderSend.status}`);
    const mismatch = await client.stream(`/ai/conversations/${conv.id}/messages`, { content: "错配", modelKey: "client:other-model", clientProvider: provider });
    check("模型 key 与客户端声明的模型不一致时被拒绝", mismatch.status === 400 && mismatch.data.error.code === "AI_MODEL_NOT_FOUND", `status=${mismatch.status}`);
    const disallowed = await client.stream(`/ai/conversations/${conv.id}/messages`, { content: "外部地址", modelKey, clientProvider: { ...provider, baseUrl: "https://evil.example/v1" } });
    check("不在允许列表的客户端接口地址被拒绝（防止 SSRF）", disallowed.status === 400 && disallowed.data.error.code === "AI_CLIENT_URL_NOT_ALLOWED", `status=${disallowed.status}`);
    const plainHttp = await client.stream(`/ai/conversations/${conv.id}/messages`, { content: "明文地址", modelKey, clientProvider: { ...provider, baseUrl: "http://api.deepseek.com/v1" } });
    check("非本地测试环境不接受非 HTTPS 的客户端接口地址", plainHttp.status === 400 && plainHttp.data.error.code === "AI_CLIENT_URL_NOT_ALLOWED", `status=${plainHttp.status}`);
    const withCredentials = await client.stream(`/ai/conversations/${conv.id}/messages`, { content: "带凭据 URL", modelKey, clientProvider: { ...provider, baseUrl: "http://user:pass@127.0.0.1:3310/v1" } });
    check("客户端接口地址包含用户名密码时被拒绝", withCredentials.status === 400 && withCredentials.data.error.code === "AI_CLIENT_URL_INVALID", `status=${withCredentials.status}`);

    const before = await mockStats();
    const stream = await client.stream(`/ai/conversations/${conv.id}/messages`, { content: "测试客户端 API 配置", modelKey, clientProvider: provider });
    const after = await mockStats();
    const meta = findEvent(stream.events, "meta"); const done = findEvent(stream.events, "done");
    check("客户端模型可正常流式回答并返回用量", stream.status === 200 && fullText(stream.events).includes("模拟回答：测试客户端 API 配置") && done?.usage?.promptTokens === 31 && meta?.modelKey === modelKey, `status=${stream.status}`);
    check("后端把客户端填写的 API Key 转发给模型服务商", after.chatRequests === before.chatRequests + 1 && after.lastChat?.model === "client-study-test" && after.lastChat?.authorization === `Bearer ${provider.apiKey}`, JSON.stringify({ model: after.lastChat?.model, hasBearer: Boolean(after.lastChat?.authorization) }));
    check("响应流不包含客户端 API Key", !JSON.stringify(stream.events).includes(provider.apiKey));
    const storedConversation = await prisma.aiConversation.findFirst({ where: { id: conv.id, userId } });
    const storedMessages = await prisma.aiMessage.findMany({ where: { conversationId: conv.id } });
    check("客户端 API Key 不写入对话、消息或用量记录", storedConversation?.modelKey === modelKey && !JSON.stringify({ storedConversation, storedMessages, done }).includes(provider.apiKey));
    const detail = await client.request("GET", `/ai/conversations/${conv.id}`);
    check("重新读取对话详情也不泄露客户端 API Key", detail.status === 200 && detail.data.messages.length === 2 && !JSON.stringify(detail.data).includes(provider.apiKey));

    const anthropic = { label: "我的 Anthropic", type: "anthropic", baseUrl: "http://127.0.0.1:3310", apiKey: "client-anthropic-secret-67890", model: "client-anthropic-test", modelLabel: "客户端 Claude 测试" };
    const anthropicKey = "client:client-anthropic-test";
    const anthropicCreated = await client.request("POST", "/ai/conversations", { modelKey: anthropicKey, clientProvider: anthropic });
    const anthropicConv = anthropicCreated.data?.conversation;
    const anthropicBefore = await mockStats();
    const anthropicStream = anthropicConv ? await client.stream(`/ai/conversations/${anthropicConv.id}/messages`, { content: "测试 Anthropic 协议", modelKey: anthropicKey, clientProvider: anthropic }) : { status: 0, events: [] };
    const anthropicAfter = await mockStats();
    check("客户端 Anthropic 协议配置同样可用", anthropicCreated.status === 201 && anthropicStream.status === 200 && fullText(anthropicStream.events) === "Anthropic 模拟回答 [1]" && anthropicAfter.lastAnthropic?.model === "client-anthropic-test" && anthropicAfter.lastAnthropic?.apiKeyHeader === anthropic.apiKey && anthropicAfter.anthropicRequests === anthropicBefore.anthropicRequests + 1, `status=${anthropicStream.status}`);

    const serverCaps = await client.request("GET", "/ai/capabilities");
    check("能力接口仍不暴露任何客户端填写的密钥或地址", serverCaps.status === 200 && !JSON.stringify(serverCaps.data).includes(provider.apiKey) && !JSON.stringify(serverCaps.data).includes("3310") && !JSON.stringify(serverCaps.data).includes(anthropic.apiKey));
  } finally {
    if (userId) await prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    await prisma.securityRateLimit.deleteMany({}).catch(() => {});
    await prisma.$disconnect();
    fs.mkdirSync(path.join(ROOT, "test-artifacts"), { recursive: true });
    fs.writeFileSync(path.join(ROOT, "test-artifacts/ai-client-config-check.json"), JSON.stringify({ checkedAt: new Date().toISOString(), api: API, failed, results }, null, 2));
    if (failed > 0) process.exitCode = 1;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
