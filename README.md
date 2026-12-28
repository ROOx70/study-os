# STUDY OS

[下载 Android APK 和 Windows 安装程序](https://github.com/ROOx70/study-os/releases/latest) · [客户端构建说明](clients/README.md)

个人学习与升学备考空间。阶段 07 已部署上线：**https://***.***.***.***:3000**（HTTPS，Let's Encrypt IP 证书）。旧站应用与旧 MySQL 已按用户要求停用，旧数据未删除。

设计基线：**暖纸白 × 松墨绿 × 赤陶橙；折页 S · 进度点**。参考 [设计基线](docs/design-system.md)。

## 当前可用

- 原创品牌标识、网站图标、加载动效、空状态图形与完整响应式界面。
- 真实注册、用户名/邮箱登录、记住登录、退出登录与登录守卫。
- Argon2id 密码哈希、HttpOnly 会话 Cookie、服务端会话撤销、CSRF 校验、登录与注册限流。
- 个人资料、头像（服务端校验、WebP 重编码与鉴权读取）、外观与学习偏好保存到账户。
- 账户与安全：查看登录会话、撤销单个会话、退出所有设备、修改密码、邮箱验证状态。
- 可配置 SMTP 邮箱验证与找回密码流程；**未配置 SMTP 时明确显示不可用，不伪造发送成功**。
- AI 工作空间只调用真实模型：可在「系统设置 → AI 与联网」填写自己的模型 API（服务商、接口地址、模型、API Key，仅保存在当前浏览器 `localStorage`），也兼容服务端 `AI_PROVIDERS_JSON` 配置；两者都没有时如实显示不可用，不产生假回答；AI 回答支持 Markdown 渲染（表格、标题、加粗/斜体、列表、引用、代码块与安全链接），不执行模型输出中的 HTML；联网搜索仍由服务端配置，未配置时明确禁用。
- 阶段 04 已可用：自定义科目/多级章节/知识点、五种题型题库、XLSX/CSV/JSON 模板与预览导入导出、六种练习模式、服务端判分、错题间隔复习、独立反馈系统、自动/手动组卷模拟考试与成绩报告。
- 阶段 05 已可用：任意起止日期的学习计划与任务、服务端权威计时（启动/暂停/恢复/停止保存，放弃本次计时，撤销保存与删除已保存记录并重新统计）、按用户时区统计、科目/题型表现和规则型复习建议；首页显示真实今日任务与计时状态。
- 阶段 06 已可用：OpenAI 兼容 / Anthropic 多模型、SSE 流式对话、停止生成、对话历史与 token 用量、可选联网搜索与编号来源引用、基于真实记录的规则型学习分析；财经分析未实现（按用户决定暂不做）。
- 生产部署：独立系统用户/目录、独立 MySQL 8（127.0.0.1:3307）、Node 24 API systemd 服务（127.0.0.1:3100）、独立 Nginx vhost（TLS 3000）、每日数据库与 uploads 备份、自动续期 IP 证书。

## 本地启动

要求：Node.js 24、pnpm 11、MySQL 8。详细步骤见 [本地开发与运行](docs/local-development.md)。

```powershell
# 终端 A：项目专用 MySQL（127.0.0.1:3307）
& 'D:\mysql\MySQL\MySQL Server 8.0\bin\mysqld.exe' `
  --defaults-file='D:\work\study-os\var\mysql-dev\my.ini' --console

# 终端 B：API（127.0.0.1:3000）
pnpm dev:api

# 终端 C：前端（127.0.0.1:5173，/api 代理至 3000）
pnpm dev
```

生产配置模板见 [apps/api/.env.example](apps/api/.env.example)。`.env` 与 `var/` 中的本地凭据/数据库/上传目录不入库；首次在新机器启动需按本地开发文档初始化。

## 检查与构建

```powershell
pnpm typecheck
pnpm typecheck:api
pnpm build
pnpm build:api
```

验收脚本与测试环境前提见 [阶段 03 验收报告](docs/phase-3-report.md#2-验证结果) 与 [本地开发文档](docs/local-development.md)。原始结果归档在 [docs/test-results](docs/test-results)。

## 文档

- [阶段 03 验收报告](docs/phase-3-report.md)
- [阶段 04 验收报告](docs/phase-4-report.md)
- [阶段 05 验收报告](docs/phase-5-report.md)
- [阶段 06 验收报告](docs/phase-6-report.md)
- [阶段 07 部署验收报告](docs/phase-7-report.md)
- [生产部署与运维](docs/deployment.md)
- [API 参考](docs/api.md)
- [本地开发与运行](docs/local-development.md)
- [已确认决策](docs/decisions.md)
- [设计基线](docs/design-system.md)
- [产品与技术架构](docs/architecture.md)
- [阶段 02 验收报告](docs/phase-2-report.md)（历史记录）

## 当前边界

- 阶段 04 的科目、章节、知识点、题库导入、刷题、反馈引擎、错题本和模拟考试已实现（见阶段 04 验收报告）。
- 财经分析按用户决定暂不启用；需另行确认后再评估。
- 生产地址为 `https://***.***.***.***:3000`，无自有域名，使用 7 天短周期 Let's Encrypt IP 证书（acme.sh cron 自动续期）。生产默认未配置 SMTP 与 AI/搜索真实凭据。
- 旧站源码、数据与旧 Nginx 配置均保留，但旧站 PM2 应用与旧 MySQL 5.7 已停止并 disabled；详见部署报告。
- 默认本地环境未配置真实 SMTP；邮箱验证/重置路径已用本地 SMTP 捕获服务验证，公网邮箱送达需在配置真实 SMTP 凭据后验收。
