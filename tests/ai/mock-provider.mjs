import http from "node:http";

const PORT = Number(process.env.MOCK_AI_PORT || 3310);
const stats = { chatRequests: 0, anthropicRequests: 0, searchRequests: 0, abortedRequests: 0, searchQueries: [] };
let lastChat = null;
let lastAnthropic = null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => { try { resolve(JSON.parse(body || "{}")); } catch (error) { reject(error); } });
    req.on("error", reject);
  });
}
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (req.method === "GET" && url.pathname === "/mock/stats") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ...stats, lastChat, lastAnthropic }));
      return;
    }
    if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
      const body = await readJson(req);
      stats.chatRequests += 1;
      lastChat = { model: body.model, stream: body.stream, messageCount: Array.isArray(body.messages) ? body.messages.length : 0, lastUser: [...(body.messages || [])].reverse().find((message) => message.role === "user")?.content ?? "", system: (body.messages || []).find((message) => message.role === "system")?.content ?? "", authorization: req.headers.authorization ?? "" };
      res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache", "Connection": "keep-alive" });
      res.on("close", () => { if (!res.writableEnded) stats.abortedRequests += 1; });
      const slow = body.model === "study-test-slow";
      const markdownAnswer = [
        "## 计算机网络基础速览",
        "",
        "> 下面是 **重点对比**，包含 *斜体*、~~删除线~~、`inline code` 与 [MDN 文档](https://developer.mozilla.org/)。",
        "",
        "### 协议对比",
        "",
        "| 层级 | 代表协议 | 主要作用 |",
        "| :--- | :---: | ---: |",
        "| 应用层 | **HTTP / DNS** | 提供网页与域名解析 |",
        "| 传输层 | `TCP` / UDP | 端到端通信 |",
        "| 网络层 | IP | 寻址与路由 |",
        "",
        "1. **先看层次**：按 OSI 或 TCP/IP 模型理解。",
        "2. 再看协议：",
        "   - 应用层：HTTP、DNS",
        "   - 传输层：TCP、UDP",
        "",
        "```ts",
        "const ok = 1 < 2;",
        "console.log(ok);",
        "```",
        "",
        "---",
        "",
        "结尾：纯文本 `<script>alert(1)</script>` 不应被当作 HTML 执行。",
      ].join("\n");
      const chunks = lastChat.lastUser.includes("【Markdown回归】")
        ? Array.from({ length: Math.ceil(markdownAnswer.length / 26) }, (_, index) => markdownAnswer.slice(index * 26, (index + 1) * 26))
        : ["模拟", "回答：", String(lastChat.lastUser || "").slice(0, 80), " [1]"];
      for (let index = 0; index < chunks.length; index += 1) {
        if (res.destroyed) return;
        res.write(`data: ${JSON.stringify({ id: "mock-chat", object: "chat.completion.chunk", model: body.model, choices: [{ index: 0, delta: { content: chunks[index] }, finish_reason: null }] })}\n\n`);
        await sleep(slow ? 220 : 45);
      }
      if (res.destroyed) return;
      res.write(`data: ${JSON.stringify({ id: "mock-chat", object: "chat.completion.chunk", choices: [], usage: { prompt_tokens: 31, completion_tokens: 9, total_tokens: 40 } })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }
    if (req.method === "POST" && url.pathname === "/v1/messages") {
      const body = await readJson(req);
      stats.anthropicRequests += 1;
      lastAnthropic = { model: body.model, messageCount: Array.isArray(body.messages) ? body.messages.length : 0, hasSystem: Boolean(body.system), apiKeyHeader: req.headers["x-api-key"] ?? "" };
      res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" });
      const send = async (payload) => { if (res.destroyed) return; res.write(`data: ${JSON.stringify(payload)}\n\n`); await sleep(40); };
      await send({ type: "message_start", message: { usage: { input_tokens: 19 } } });
      await send({ type: "content_block_delta", delta: { type: "text_delta", text: "Anthropic " } });
      await send({ type: "content_block_delta", delta: { type: "text_delta", text: "模拟回答 [1]" } });
      await send({ type: "message_delta", usage: { output_tokens: 8 } });
      await send({ type: "message_stop" });
      res.end();
      return;
    }
    if (req.method === "POST" && url.pathname === "/search") {
      const body = await readJson(req);
      stats.searchRequests += 1;
      stats.searchQueries.push(body.query);
      if (body.api_key !== "search-test-key") { res.writeHead(401, { "Content-Type": "application/json" }); res.end(JSON.stringify({ detail: "bad key" })); return; }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ results: [
        { title: "模拟搜索来源一", url: "https://example.test/source-one", content: "这是关于该问题的第一份模拟参考资料，包含可引用的说明。" },
        { title: "模拟搜索来源二", url: "https://example.test/source-two", content: "这是第二份模拟参考资料，用来检查多条引用是否完整保存。" },
      ] }));
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "not found" }));
  } catch (error) {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: String(error) }));
  }
});
server.listen(PORT, "127.0.0.1", () => console.log(`[mock-ai] listening on ${PORT}`));
process.on("SIGINT", () => server.close(() => process.exit(0)));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
