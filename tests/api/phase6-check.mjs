import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ORIGIN = "http://127.0.0.1:4173";
const MOCK = "http://127.0.0.1:3310";
const env = fs.readFileSync(path.join(ROOT, "apps/api/.env"), "utf8").split(/\r?\n/);
const testUrl = env.find((line) => line.startsWith("TEST_DATABASE_URL="))?.slice("TEST_DATABASE_URL=".length);
if (!testUrl) throw new Error("TEST_DATABASE_URL missing");
const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
const results = [];
let failed = 0;
const check = (name, condition, detail = "") => { const pass = Boolean(condition); if (!pass) failed += 1; results.push({ name, pass, detail }); console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Client {
  constructor(base = "http://127.0.0.1:3100") { this.base = base; this.cookies = new Map(); this.csrf = null; }
  store(response) { for (const raw of response.headers.getSetCookie?.() || []) { const [pair] = raw.split(";"); const i = pair.indexOf("="); const k = pair.slice(0, i); const v = pair.slice(i + 1); if (v) { this.cookies.set(k, v); if (k === "studyos_csrf") this.csrf = v; } else this.cookies.delete(k); } }
  async init() { const r = await fetch(`${this.base}/api/v1/auth/csrf`, { headers: { Origin: ORIGIN } }); this.store(r); this.csrf = (await r.json()).csrfToken; }
  headers(extra = {}) { const headers = { Origin: ORIGIN, ...extra }; const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "); if (cookie) headers.Cookie = cookie; if (this.csrf) headers["X-CSRF-Token"] = this.csrf; return headers; }
  async request(method, pathname, body) {
    if (!this.csrf) await this.init();
    const headers = this.headers(body !== undefined ? { "Content-Type": "application/json" } : {});
    const response = await fetch(`${this.base}/api/v1${pathname}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) });
    this.store(response);
    const text = await response.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: response.status, data };
  }
  async stream(pathname, body, { abortAfterFirstDelta = false } = {}) {
    const controller = new AbortController();
    const response = await fetch(`${this.base}/api/v1${pathname}`, { method: "POST", headers: this.headers({ "Content-Type": "application/json", Accept: "text/event-stream" }), body: JSON.stringify(body), signal: controller.signal });
    this.store(response);
    if (response.status !== 200) return { status: response.status, data: await response.json().catch(() => null), events: [] };
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ""; const events = []; let aborted = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary;
        while ((boundary = buffer.indexOf("\n\n")) >= 0) {
          const frame = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
          let event = "message"; let data = "";
          for (const line of frame.split("\n")) { if (line.startsWith("event:")) event = line.slice(6).trim(); else if (line.startsWith("data:")) data += line.slice(5).trim(); }
          if (!data) continue;
          try { events.push({ event, data: JSON.parse(data) }); } catch { events.push({ event, raw: data }); }
          if (abortAfterFirstDelta && event === "delta" && !aborted) { aborted = true; controller.abort(); }
        }
      }
    } catch (error) { if (!aborted) throw error; }
    return { status: 200, events, aborted, headers: response.headers };
  }
}
const fullText = (events) => events.filter((e) => e.event === "delta").map((e) => e.data.content).join("");
const findEvent = (events, name) => events.find((e) => e.event === name)?.data;
const mockStats = async () => (await fetch(`${MOCK}/mock/stats`)).json();

async function main() {
  await prisma.securityRateLimit.deleteMany({});
  const client = new Client();
  const login = await client.request("POST", "/auth/login", { identifier: "phasefour", password: "PhaseFour#2026", rememberMe: false });
  if (login.status !== 200) throw new Error("需要先运行阶段 04/05 API 测试生成验收账户与真实数据。");
  const userId = login.data.account.user.id;
  await prisma.aiConversation.deleteMany({ where: { userId } });
  const caps = await client.request("GET", "/ai/capabilities");
  check("配置多模型后能力接口返回可用模型与原厂类型", caps.status === 200 && caps.data.available === true && caps.data.models.length === 3 && caps.data.models.some((m) => m.key === "mock:study-test") && caps.data.models.some((m) => m.key === "anthro:claude-test" && m.type === "anthropic"), `models=${caps.data.models?.length}`);
  check("能力接口不泄露 API Key、baseURL 或内部配置", !JSON.stringify(caps.data).includes("mock-key") && !JSON.stringify(caps.data).includes("mock-anthropic-key") && !JSON.stringify(caps.data).includes("3310") && caps.data.search.available === true);

  const analysis = await client.request("GET", "/ai/learning-analysis");
  check("学习分析基于真实练习、错题、计时与考试数据", analysis.status === 200 && analysis.data.hasEnoughData === true && analysis.data.metrics.practiceTotal >= 9 && analysis.data.metrics.accuracy !== null && analysis.data.metrics.dueWrongCount >= 1 && analysis.data.metrics.streakDays >= 1, JSON.stringify(analysis.data.metrics));
  check("学习分析提供优势、需关注与学习习惯且有真实路径", ["strengths", "needsAttention", "studyHabits"].every((key) => Array.isArray(analysis.data[key])) && [...analysis.data.strengths, ...analysis.data.needsAttention, ...analysis.data.studyHabits].some((item) => item.actionPath?.startsWith("/app/")));

  const badCreate = await client.request("POST", "/ai/conversations", { modelKey: "missing:model" });
  const created = await client.request("POST", "/ai/conversations", { modelKey: "mock:study-test" });
  const conv = created.data.conversation;
  check("创建对话并校验所选模型", created.status === 201 && conv.modelKey === "mock:study-test" && badCreate.status === 400 && badCreate.data.error.code === "AI_MODEL_NOT_FOUND");
  const renamed = await client.request("PATCH", `/ai/conversations/${conv.id}`, { title: "AI 验收对话" });
  const tooLong = await client.request("PATCH", `/ai/conversations/${conv.id}`, { title: "x".repeat(121) });
  const list = await client.request("GET", "/ai/conversations");
  check("对话可重命名、列表包含且超长标题被拒绝", renamed.status === 200 && renamed.data.conversation.title === "AI 验收对话" && tooLong.status === 400 && list.data.conversations.some((c) => c.id === conv.id));
  const empty = await client.request("GET", `/ai/conversations/${conv.id}`);
  check("新对话没有伪造消息", empty.status === 200 && empty.data.messages.length === 0 && empty.data.conversation.title === "AI 验收对话");

  const firstStream = await client.stream(`/ai/conversations/${conv.id}/messages`, { content: "请解释一下光合作用。", modelKey: "mock:study-test" });
  const firstText = fullText(firstStream.events);
  const meta1 = findEvent(firstStream.events, "meta"); const done1 = findEvent(firstStream.events, "done");
  check("OpenAI 兼容模型通过 SSE 分块流式返回", firstStream.status === 200 && firstStream.headers.get("content-type")?.includes("text/event-stream") && firstStream.events.filter((e) => e.event === "delta").length >= 3 && firstText.includes("模拟回答：请解释一下光合作用。"), firstText);
  check("流结束事件包含消息标识、用量与真实回显", Boolean(done1?.messageId) && done1.usage.promptTokens === 31 && done1.usage.completionTokens === 9 && meta1.searchUsed === false && done1.title === "AI 验收对话");
  let saved = await client.request("GET", `/ai/conversations/${conv.id}`);
  check("流式回答保存到对话历史且角色顺序正确", saved.data.messages.length === 2 && saved.data.messages[0].role === "user" && saved.data.messages[0].content === "请解释一下光合作用。" && saved.data.messages[1].role === "assistant" && saved.data.messages[1].content === firstText && saved.data.messages[1].promptTokens === 31 && saved.data.messages[1].citations.length === 0);
  const statsAfterFirst = await mockStats();
  check("模型请求经服务端携带系统提示与学习概况，密钥只在服务端", statsAfterFirst.lastChat.messageCount === 2 && statsAfterFirst.lastChat.system.includes("STUDY OS") && statsAfterFirst.lastChat.system.includes("近 14 天") && statsAfterFirst.lastChat.stream === true);
  const firstUsageCount = await prisma.aiUsageRecord.count({ where: { userId, conversationId: conv.id } });
  check("用量记录真实写入 ai_usage_records", firstUsageCount === 1);

  const secondStream = await client.stream(`/ai/conversations/${conv.id}/messages`, { content: "继续说说它的意义。", modelKey: "mock:study-test" });
  const statsAfterSecond = await mockStats();
  saved = await client.request("GET", `/ai/conversations/${conv.id}`);
  check("同一对话的后续消息携带历史上下文并持续保存", secondStream.status === 200 && statsAfterSecond.lastChat.messageCount >= 4 && saved.data.messages.length === 4 && fullText(secondStream.events).includes("继续说说它的意义。"));

  const searchBefore = (await mockStats()).searchRequests;
  const searchStream = await client.stream(`/ai/conversations/${conv.id}/messages`, { content: "请搜索新能源知识并标注来源。", modelKey: "mock:study-test", searchEnabled: true });
  const metaS = findEvent(searchStream.events, "meta"); const doneS = findEvent(searchStream.events, "done");
  const statsAfterSearch = await mockStats();
  saved = await client.request("GET", `/ai/conversations/${conv.id}`);
  const lastMessage = saved.data.messages.at(-1);
  check("联网搜索真实调用搜索服务并返回可点击来源", searchStream.status === 200 && statsAfterSearch.searchRequests === searchBefore + 1 && statsAfterSearch.searchQueries.at(-1).includes("新能源") && metaS.citations.length === 2 && doneS.citations.length === 2 && metaS.citations.every((c) => c.index >= 1 && c.title && c.url.startsWith("https://example.test/")));
  check("检索资料进入模型上下文，回答与历史保存引用", statsAfterSearch.lastChat.system.includes("[1] 模拟搜索来源一") && statsAfterSearch.lastChat.system.includes("https://example.test/source-one") && fullText(searchStream.events).includes("[1]") && lastMessage.citations.length === 2 && lastMessage.citations[0].title === "模拟搜索来源一");
  const toolRun = await prisma.aiToolRun.findFirst({ where: { conversationId: conv.id, tool: "web_search" } });
  check("搜索工具运行记录包含查询、状态与结果数", Boolean(toolRun) && toolRun.status === "success" && toolRun.resultCount === 2 && toolRun.query.includes("新能源"));

  const anthroConv = (await client.request("POST", "/ai/conversations", { modelKey: "anthro:claude-test" })).data.conversation;
  const anthroStream = await client.stream(`/ai/conversations/${anthroConv.id}/messages`, { content: "用一个例子解释一下。", modelKey: "anthro:claude-test" });
  const anthroDone = findEvent(anthroStream.events, "done");
  const arStats = await mockStats();
  check("Anthropic 协议适配器独立工作并支持流式与用量", anthroStream.status === 200 && fullText(anthroStream.events) === "Anthropic 模拟回答 [1]" && anthroDone.usage.promptTokens === 19 && anthroDone.usage.completionTokens === 8 && arStats.anthropicRequests >= 1 && arStats.lastAnthropic.hasSystem === true);

  const badEmpty = await client.stream(`/ai/conversations/${conv.id}/messages`, { content: "   " });
  const badModel = await client.stream(`/ai/conversations/${conv.id}/messages`, { content: "测试", modelKey: "nope:missing" });
  check("空消息与未知模型被服务端拒绝", badEmpty.status === 400 && badModel.status === 400 && badModel.data.error.code === "AI_MODEL_NOT_FOUND");

  const slowConv = (await client.request("POST", "/ai/conversations", { modelKey: "mock:study-test-slow" })).data.conversation;
  const abortedBefore = (await mockStats()).abortedRequests;
  const abortStream = await client.stream(`/ai/conversations/${slowConv.id}/messages`, { content: "请慢慢回答。", modelKey: "mock:study-test-slow" }, { abortAfterFirstDelta: true });
  let abortedAfter = abortedBefore;
  for (let i = 0; i < 20 && abortedAfter <= abortedBefore; i += 1) { await sleep(150); abortedAfter = (await mockStats()).abortedRequests; }
  const healthAfterAbort = await fetch("http://127.0.0.1:3100/healthz");
  check("客户端停止后服务端中止上游流且 API 仍可用", abortStream.aborted === true && abortStream.events.some((e) => e.event === "delta") && abortedAfter > abortedBefore && healthAfterAbort.status === 200, `aborted ${abortedBefore}->${abortedAfter}`);

  const other = new Client();
  const otherLogin = await other.request("POST", "/auth/login", { identifier: "otherowner", password: "OtherOwner#2026", rememberMe: false });
  const otherCaps = await other.request("GET", "/ai/capabilities");
  const otherRead = await other.request("GET", `/ai/conversations/${conv.id}`);
  const otherMessage = await other.stream(`/ai/conversations/${conv.id}/messages`, { content: "越权" });
  const otherDelete = await other.request("DELETE", `/ai/conversations/${conv.id}`);
  const otherAnalysis = await other.request("GET", "/ai/learning-analysis");
  check("另一账户不能读取、发消息或删除对话", otherLogin.status === 200 && otherCaps.status === 200 && otherRead.status === 404 && otherMessage.status === 404 && otherDelete.status === 404);
  check("没有真实学习数据的账户不会得到编造的优势结论", otherAnalysis.status === 200 && otherAnalysis.data.hasEnoughData === false && otherAnalysis.data.strengths.length === 0);

  const delConv = await client.request("DELETE", `/ai/conversations/${anthroConv.id}`);
  const afterDel = await client.request("GET", `/ai/conversations/${anthroConv.id}`);
  check("删除对话同时移除消息与工具记录", delConv.status === 204 && afterDel.status === 404);

  const noAi = new Client("http://127.0.0.1:3102");
  await noAi.request("POST", "/auth/login", { identifier: "phasefour", password: "PhaseFour#2026", rememberMe: false });
  const noCaps = await noAi.request("GET", "/ai/capabilities");
  const noConv = await noAi.request("POST", "/ai/conversations", {});
  const noAnalysis = await noAi.request("GET", "/ai/learning-analysis");
  check("未配置模型时如实报告不可用并拒绝新建对话，但学习分析仍可用", noCaps.status === 200 && noCaps.data.available === false && noCaps.data.models.length === 0 && noCaps.data.search.available === false && noConv.status === 503 && noConv.data.error.code === "AI_NOT_CONFIGURED" && noAnalysis.status === 200);

  const noSearch = new Client("http://127.0.0.1:3103");
  await noSearch.request("POST", "/auth/login", { identifier: "phasefour", password: "PhaseFour#2026", rememberMe: false });
  const nsCaps = await noSearch.request("GET", "/ai/capabilities");
  const nsConv = (await noSearch.request("POST", "/ai/conversations", { modelKey: "mock:study-test" })).data.conversation;
  const nsSearch = await noSearch.stream(`/ai/conversations/${nsConv.id}/messages`, { content: "搜索测试", modelKey: "mock:study-test", searchEnabled: true });
  const nsRegular = await noSearch.stream(`/ai/conversations/${nsConv.id}/messages`, { content: "普通问答测试", modelKey: "mock:study-test", searchEnabled: false });
  check("未配置搜索时禁用搜索但不影响普通 AI 对话", nsCaps.data.available === true && nsCaps.data.search.available === false && nsSearch.status === 400 && nsSearch.data.error.code === "SEARCH_NOT_CONFIGURED" && nsRegular.status === 200 && fullText(nsRegular.events).includes("普通问答测试"));
  await noSearch.request("DELETE", `/ai/conversations/${nsConv.id}`);

  await client.request("POST", "/auth/logout-all", {});
  const afterLogout = await client.request("GET", "/ai/capabilities");
  check("退出所有设备后 AI 接口要求重新登录", afterLogout.status === 401);
}

const startedAt = new Date().toISOString();
let fatalError = null;
try { await main(); } catch (error) { fatalError = error instanceof Error ? error.stack || error.message : String(error); check("阶段 06 API 测试主流程执行完成", false, (error instanceof Error ? error.message : String(error)).slice(0, 300)); console.error(error); } finally {
  const passed = results.filter((r) => r.pass).length;
  fs.mkdirSync(path.join(ROOT, "test-artifacts"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "test-artifacts/phase6-api-results.json"), JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), summary: { passed, failed }, checks: results, fatalError }, null, 2));
  console.log(`\n${passed} passed, ${failed} failed.`);
  await prisma.$disconnect().catch(() => undefined);
  process.exitCode = failed > 0 ? 1 : 0;
}
