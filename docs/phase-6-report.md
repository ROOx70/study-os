# STUDY OS 阶段 06 验收报告

日期：2026-12-24
范围：多模型 AI 对话、SSE 流式输出、联网搜索引用、学习分析
**用户明确决定本阶段不实现财经分析**；本报告中的“阶段 06 完成”仅指上述已确认范围。

## 已交付

### 数据模型（迁移 `20261224081631_phase6_ai_conversations`）

- `ai_conversations`：每账户自己的对话标题、模型标识、创建/更新时间。
- `ai_messages`：用户与助手消息、引用 JSON、输入/输出 token 用量、时间。
- `ai_tool_runs`：联网搜索的真实查询、成功/失败状态、结果数与引用。
- `ai_usage_records`：每次对话的模型、prompt/completion/total token 用量（供应商返回用量时记录）。

### 多模型与流式

- 服务端环境变量 `AI_PROVIDERS_JSON` 配置若干模型服务，不把 API Key 或 base URL 发送给浏览器，也不写入数据库；`.env` 被忽略。
- 支持 **OpenAI 兼容协议**（`/chat/completions`，如 DeepSeek、Qwen、OpenAI 等兼容端点）与 **Anthropic Messages API**（`/v1/messages`）两种适配器；同一服务商可有多个模型。
- `GET /api/v1/ai/capabilities` 只返回模型标签、类型与联网搜索可用性。未配置模型时 `available=false`，新建对话/发送消息返回 `503 AI_NOT_CONFIGURED`，不产生假回答。
- 对话创建、列表、读取、重命名、删除均按用户隔离；对话服务端保存历史，不信任客户端传入的上下文。
- `POST /api/v1/ai/conversations/:id/messages` 返回 `text/event-stream`：`meta`（模型、引用）、多个 `delta`（增量文本）、`done`（消息 ID、用量、标题）或 `error`。请求传入 `AbortSignal`/前端“停止生成”会中止上游模型请求；结束时保存助手消息，客户端中断时保存已收到的非空片段。
- 错误映射：上游不可用/HTTP 错误返回 502，不在错误中泄漏密钥或内部地址；模型返回空文本视为错误。

### 联网搜索与引用

- 可选配置 `SEARCH_API_KEY`、`SEARCH_API_URL`（Tavily 兼容 `/search` POST 接口）；未配置时能力接口 `search.available=false`，搜索请求返回 `400 SEARCH_NOT_CONFIGURED`，普通对话仍可用。
- 启用搜索的每轮对话先实际调用搜索服务，保存真实查询、成功/失败工具运行记录和结果；结果以带编号来源注入模型上下文，要求模型用 `[1]`、`[2]` 标注。
- SSE `meta`、`done` 与助手消息历史都包含来源标题、URL、摘要和编号；前端可点击打开原链接（`noopener noreferrer`）。
- 搜索服务失败不会伪造来源；工具记录标记失败。单次最多取 5 个 HTTP(S) 来源，URL 经协议校验。

### 学习分析

- `GET /api/v1/ai/learning-analysis` 使用真实账户数据（练习、错题、学习计时、考试统计、科目/题型正确率）生成 14 天分析。
- 返回真实指标、优势、需关注项与学习习惯三类结论，并附执行入口；没有足够数据时 `hasEnoughData=false` 且不编造优势。
- 分析是**透明规则**，不是 AI 判断；即使没有配置模型也可用。AI 对话的系统提示会附上真实的近期学习概况摘要，仅供回答参考。
- 前端 `/app/ai` 提供“AI 对话”和“学习分析”两个标签；未配置模型/搜索时有明确不可用说明而不是假输入。

### 明确排除

- **财经分析未实现**，不接入行情、财报或交易服务，不显示任何假行情；侧栏对应入口仅保留“暂不启用”说明。这是按用户决定缩减的范围，不是遗漏。
- AI 配置为服务端环境变量方式，本阶段不提供在网页里保存 API Key 的表单；未实现每用户 token 预算/计费控制。

## 验证结果

| 测试 | 结果 | 证据 |
|---|---|---|
| 阶段 06 API 集成测试 | **25 通过，0 失败** | [phase6-api-results.json](test-results/phase6-api-results.json) |
| 真实 Edge 浏览器冒烟 | **15 项检查通过**：模型下拉、SSE 对话、搜索开关、来源引用、安全外链、学习分析、390px 无溢出、0 JS 异常/console.error | [phase6-ui-smoke.json](test-results/phase6-ui-smoke.json) |
| 后端/前端 TypeScript 类型检查与生产构建 | 通过 | `tsc --noEmit` / `vite build` |

API 测试使用本地模拟的 OpenAI 兼容/Anthropic 协议端点与 Tavily 兼容搜索服务（仅测试用，不在生产代码中）验证：能力接口不泄漏配置、多模型列表、对话 CRUD 与账户隔离、OpenAI SSE 分块、Anthropic SSE 与用量、历史上下文、SSE `done`/`meta`、搜索实际调用与引用注入、工具运行记录、token 用量写入、停止生成中止上游且服务仍可用、空消息/未知模型/超长标题校验、删除级联、未配置模型 503、未配置搜索禁用但不影响普通对话、真实数据学习分析与空数据账户不编造优势、退出后 401。

### 重要测试边界

- **没有真实第三方模型或真实公网搜索凭据被用于本轮测试**；默认 `.env` 仍未配置 AI/搜索。真实 DeepSeek/OpenAI/Anthropic/Tavily 的线上连通性、账号配额与真实网络情况未验证。服务端适配器按公开协议实现并用本地 mock 协议验证，不等于已实际调用过付费服务。
- 截图中的“模拟回答”来自本地模拟协议端点，仅用于验证 UI/SSE/引用链路，不是真实模型效果评估；默认 `.env` 未配置任何模型或搜索密钥。
- 财经分析按用户要求未做，未连接任何财经/行情数据。
- 阶段 07 线上部署仍未执行，服务器未修改；所有测试服务已停止。
