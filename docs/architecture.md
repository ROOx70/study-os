# STUDY OS 产品与技术架构

状态：阶段 07 已部署上线（财经分析按用户决定不做）。公网地址 `https://***.***.***.***:3000`。本文件是阶段 01 方案与已确认决策的仓库内记录。

## 1. 产品边界

STUDY OS 是个人学习与升学备考空间，服务中职单招、职教高考、普通考试与日常知识学习。它不是学校教务系统，不做班级/机构权限，不做股票交易执行。

核心数据原则：

1. 页面上的学习数据只能来自真实记录；无数据时显示空状态。
2. 未配置的邮件、AI、联网搜索、行情能力明确显示不可用，不伪造成功。
3. 所有私人数据以已认证账户为边界；不接受请求参数指定所有者。
4. 先完成一个阶段并验收，再进入下一阶段。
5. 不修改既有在线备考站点、旧数据库或旧 Nginx 站点。

## 2. 目录规划

```text
study-os/
├─ apps/
│  ├─ web/                 React + Vite 前端（阶段 02 已创建）
│  └─ api/                 Express + Prisma API（阶段 03 创建）
├─ packages/contracts/     共享的 Zod 契约（阶段 04 起逐步抽取）
├─ templates/              题库导入模板（阶段 04 创建）
├─ docs/                  设计、架构、测试与运维文档
├─ deploy/                 Nginx / PM2 / 备份恢复（阶段 07 创建）
└─ tests/                  UI 与端到端验收
```

本地目录为 `D:\work\study-os`，是独立 Git 仓库。父目录 `D:\work` 的原 Git 仓库、旧站点源码与生产系统不在本项目内。

## 3. 技术栈

| 层 | 规划 / 实现 |
|---|---|
| 前端 | React 19、TypeScript 6、Vite 8、Tailwind CSS 4、React Router 7、Lucide；已接真实账户 API；图表阶段 05 接入 ECharts |
| 后端 | Node.js 24、Express 5、TypeScript、Prisma 6、Zod、Helmet、Multer、Sharp、Nodemailer；模块化单体已创建 |
| 数据库 | MySQL 8；项目独立本机实例 3307，开发 `study_os_dev` / 测试 `study_os_test` 分库，Prisma Migrate 管理迁移 |
| 实时 | AI 输出使用 SSE；标准 `fetch` 流与 AbortSignal 停止 |
| 后台任务 | worker 进程 + MySQL 任务表，任务幂等；处理导入、超时交卷、清理和备份编排 |
| 文件 | 存储适配层；本地独立上传目录（Web 根目录之外），DB 只存元数据 |
| 反馈引擎 | 阶段 04 独立实现：事件编排 + Web Audio + Canvas/CSS 粒子 + Vibration 适配器 + 用户偏好 |
| 包管理 | pnpm workspace；`nodeLinker: hoisted` 保证 Windows 上 Vite 依赖解析稳定 |

前端当前依赖已精确锁定版本并生成 `pnpm-lock.yaml`，`package.json` 的 `packageManager` 与 `.nvmrc` 固定工具链。

## 4. 页面路由

公共区：

- `/login`、`/register`、`/forgot-password`（已实现；未配置 SMTP 时找回密码诚实显示不可用）
- `/reset-password`、`/verify-email`（已实现；分别处理邮件重置与邮箱验证令牌）

应用区（`/app`）：

| 路由 | 模块 | 当前状态 |
|---|---|---|
| `/app` | 学习首页 | 已接真实账户；空状态与真实倒计时由账户资料计算 |
| `/app/profile` | 个人资料 | 已实现；资料与头像保存到服务端 |
| `/app/settings/appearance` | 外观设置 | 已实现；保存到账户，跨会话生效 |
| `/app/settings/learning` | 学习偏好 | 已实现；保存到账户 |
| `/app/settings/account` | 账户与安全 | 已实现；会话、改密、退出所有设备、邮箱验证状态 |
| `/app/settings/:section` | 其余设置 | 阶段说明页，无伪开关 |
| `/app/subjects` | 我的科目 | 已实现：科目/多级章节/知识点管理 |
| `/app/questions` | 在线题库 | 已实现：五种题型、筛选、批量操作、导入导出 |
| `/app/practice` | 在线刷题 | 已实现：六种模式、服务端判分、简答自评、历史 |
| `/app/exams` | 模拟考试 | 已实现：手动/自动组卷、计时、保存、自动/人工评分、报告 |
| `/app/wrong-book` | 错题本 | 已实现：自动收集、笔记、历史、间隔复习与已掌握 |
| `/app/plan` | 学习计划 | 已实现：计划/任务管理、真实计时与学习记录 |
| `/app/stats` | 学习统计 | 已实现：真实汇总、每日趋势、科目/题型统计、复习建议 |
| `/app/ai` | AI 工作空间 | 已实现：多模型 SSE 对话、搜索引用、学习分析 |
| `/app/finance` | 财经分析 | 按用户决定暂不启用，仅保留说明页 |

## 5. 数据模型规划

阶段 03–05 已落地账户、学习、计划/计时表；阶段 06 已落地 `ai_conversations`、`ai_messages`、`ai_tool_runs`、`ai_usage_records`。以下为完整规划数据域（`*` 为必要补充），未实现的财经域不占用数据库表：

- 账户与偏好：`users`、`user_profiles`、`user_preferences`、`feedback_settings*`、`user_feedback_sounds*`、`user_sessions`、`auth_tokens*`、`uploaded_files`
- 学习内容：`subjects`、`chapters`、`knowledge_points`、`questions`、`question_options`、`tags*`、`question_tags`、`question_knowledge_points*`、`personal_notes`
- 练习与错题：`practice_sessions`、`practice_session_items*`、`practice_records`、`wrong_questions`
- 考试：`exam_papers`、`exam_questions`、`exam_sessions`、`exam_session_questions*`、`exam_answers`
- 计划与统计：`study_plans*`、`study_tasks`、`study_task_events*`、`study_records`
- AI：`ai_providers`、`ai_conversations`、`ai_messages`、`ai_tool_runs*`、`ai_usage_records`、`ai_plan_proposals*`
- 系统：`user_notifications`、`import_jobs*`、`import_job_rows*`、`backup_jobs*`、`jobs*`、`security_events*`

约束原则：

- 每个私人实体有 `userId`，外键与索引以用户维度优先；服务层从会话取所有者。
- 题目被历史引用时不硬删，归档或阻止删除并说明引用；保存快照防止编辑题库污染历史。
- 错题表 `(userId, questionId)` 唯一，完整尝试记录保存在 `practice_records`。
- 成绩与分值使用定点小数；时间点存 UTC，日期型计划字段按用户时区计算。
- 判分、交卷、导入确认与错题更新在事务中完成，关键写操作支持幂等键。

## 6. 关键业务规则

### 反馈系统

反馈层不写在答题组件中。阶段 04 按 `FeedbackOrchestrator` 统一消费学习事件：

- 正确、错误、连对、考试开始、考试结束、任务完成六类默认音效；Web Audio 单通道避免叠音。
- 正确时局部粒子短暂爆发；连续答对 3 / 5 / 10 题逐级升级，阈值可配置，有频率和数量上限。
- 屏幕震动只在 Vibration API 可用时请求；桌面端不谎称物理震动，用户可完全关闭。
- 模拟考试抑制庆祝、连对奖励和震动，交卷前不返回答案与解析。
- 音效、动画、震动偏好随账户保存，答题逻辑不依赖反馈成功。

### 模拟考试

- 自动/手动组卷校验题型、题量与分值；开始考试生成题目快照。
- 服务端时间控制截止；每次答题带修订号自动保存，前端有离线队列，超时由服务端判定。
- 交卷事务自动判客观题并生成报告；简答题待人工评分，AI 只能建议评分，最终需用户确认。

### 错题与统计

- 错误后按间隔复习（例如 1 → 3 → 7 → 14 → 30 天，可调整），至少多次跨日正确才具备自动掌握资格；新错误立即重新打开。
- 学习时间来自练习、考试或计时任务的真实记录，唯一来源约束避免重复计时。
- 薄弱知识点显示样本量；样本不足不给出过度确定的结论。

### AI 与财经

- Provider 适配层支持 DeepSeek、OpenAI 与兼容服务；API Key AES-256-GCM 加密，主密钥不入库、不出服务端。
- 未配置联网搜索或行情服务时明确不可用，不伪装已访问网络；引用包含来源、时间与获取时间。
- AI 学习数据分析必须经用户授权，只调用服务端受控只读工具；计划提案只能待确认后写入。
- 行情数据必须来自独立数据适配层，标明市场、来源、数据时间、延迟与币种；事实与模型推测分开。

## 7. 安全基线

- Argon2id 密码哈希；服务端会话令牌只保存哈希；Cookie `HttpOnly + Secure + SameSite`。
- 登录与找回密码限流、CSRF 防护、Zod 白名单输入、Prisma 参数化查询、CSP 与安全响应头。
- 上传以真实文件签名、大小/像素/时长限制、服务端重编码和随机存储键处理；拒绝 SVG 与脚本；文件通过鉴权服务读取。
- 自定义 Provider 与网页读取做 SSRF 防护；不向跨域重定向转发授权头。
- 日志脱敏，密码、密钥、完整令牌不落日志；数据隔离使用双账户负例测试覆盖所有资源。
- 重要操作二次确认；备份加密并异地保留；恢复在隔离环境先演练。

## 8. 部署隔离

用户确认继续使用此前提供的 Ubuntu 服务器。此前报告显示该机已有 `quiz-site` PM2 与真实数据库，因此：

1. 阶段 07 前不连接、不修改该服务器。
2. 到时先只读检查目录、数据库、Nginx、PM2、端口、Node 与现有用户。
3. 新项目独立目录（建议 `/srv/study-os`）、独立系统用户、独立数据库和最小权限账号、独立 PM2 应用、独立 Nginx 站点文件。
4. 使用新域名与 Let's Encrypt 证书；不修改其他网站配置，不复用旧库。
5. 配置 UFW、仅回环监听 API、自动启动、日志轮转、定时加密备份与恢复演练。

## 9. 阶段门

| 阶段 | 范围 | 状态 |
|---|---|---|
| 01 | 环境检查与实施方案 | 已完成，用户确认原则 |
| 02 | 品牌、前端基础、登录注册界面、外壳、首页、资料、设置；浏览器验收 | 已完成，用户确认进入阶段 03 |
| 03 | 独立仓库/数据库、真实账户、会话、资料与头像安全上传、CSRF、限流、邮箱流程与隔离 | 已完成，用户确认进入阶段 04 |
| 04 | 科目/知识点/题库/三格式导入/刷题/反馈/错题本/模拟考试 | 已完成，用户确认进入阶段 05 |
| 05 | 学习计划、真实计时、统计、复习建议 | 已完成，用户确认进入阶段 06 |
| 06 | 多模型 AI、流式、搜索引用、学习分析（财经分析按用户决定不做） | 已完成；见 [阶段 06 验收报告](phase-6-report.md) |
| 07 | 独立隔离部署、HTTPS、自动启动、备份恢复 | **已上线**：独立 systemd/MySQL8/Node24/Nginx；旧站应用与旧 MySQL 已按要求停用；见 [阶段 07 部署验收报告](phase-7-report.md) |
| 08 | 全功能验收、安全回归与交付文档 | 未开始 |
