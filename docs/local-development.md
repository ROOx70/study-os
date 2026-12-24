# 本地开发与运行

当前阶段：07 已上线 **https://***.***.***.***:3000**（本地开发仍可用；财经分析暂不启用）。生产运维见 [deployment.md](deployment.md)。
目标运行环境：Node.js 24、pnpm 11、MySQL 8。本机另需 Microsoft Edge 用于 UI 验收。

## 1. 目录与凭据边界

- 代码：`D:\work\study-os`（独立 Git 仓库）。
- API 环境文件：`apps/api/.env`，已被 `.gitignore` 排除，**不要提交或发给他人**；模板见 [`.env.example`](../apps/api/.env.example)。
- 本机专用 MySQL 实例：`127.0.0.1:3307`，数据目录 `var/mysql-dev/data`，管理凭据 `var/mysql-dev/admin.cnf`（同样不入库）。
- 本机开发/测试库：`study_os_dev`、`study_os_test`；应用账号 `study_os_app` 只对这两个库有权限。
- 不要使用系统现有的 `MySQL80` 服务（3306 端口）或其中任何数据库；本项目完全不依赖它。
- 上传文件默认在 `var/uploads`（测试：`var/uploads-test`），均已被排除。

## 2. 启动本机专用 MySQL

MySQL 二进制目录：`D:\mysql\MySQL\MySQL Server 8.0\bin`。在独立终端执行（前台运行，关闭终端即退出）：

```powershell
& 'D:\mysql\MySQL\MySQL Server 8.0\bin\mysqld.exe' `
  --defaults-file='D:\work\study-os\var\mysql-dev\my.ini' --console
```

已经初始化过，不要再次用 `--initialize-insecure` 覆盖数据目录。`my.ini` 绑定 `127.0.0.1:3307`，关闭了 MySQL X 协议并设置了独立数据目录。

验证：`mysqladmin --defaults-extra-file=var\mysql-dev\admin.cnf ping`。

## 3. 应用数据库迁移

应用使用 `apps/api/.env` 的 `DATABASE_URL`（开发库）与 `TEST_DATABASE_URL`（测试库）。部署迁移：

```powershell
pnpm --filter @study-os/api exec prisma migrate deploy
```

首次部署或测试新库也要确保 `prisma migrate deploy` 指向正确数据库。Prisma 6 的迁移文件位于 `apps/api/prisma/migrations/`。

**生成新的迁移文件**时，Prisma 需要一个有建库权限的迁移身份来创建 shadow database。本机开发中临时将 `DATABASE_URL` 指向被忽略的 `var/mysql-dev/admin.cnf` 中的 dev root 连接（不要把密码写进命令历史或仓库），再运行 `prisma migrate dev --name <name>`。生产上应使用独立迁移账号和 `prisma migrate deploy`，不要使用应用 runtime 账号管理结构。

## 4. 启动 API 与前端

在 `D:\work\study-os`：

```powershell
# 终端 A：API（127.0.0.1:3000）
pnpm dev:api

# 终端 B：前端（127.0.0.1:5173，/api 代理至 3000）
pnpm dev
```

或运行构建产物：

```powershell
pnpm build        # 前端
pnpm build:api    # API
pnpm preview      # 127.0.0.1:4173；Vite 配置把 /api 代理到 127.0.0.1:3000
```

`apps/web/vite.config.ts` 会读取 `STUDY_OS_API_TARGET` 改变代理目标；`pnpm build` 后可由 `pnpm --filter @study-os/api start` 运行已构建 API。API 始终只监听回环地址；正式环境由 Nginx 同域反代 `/api/v1`，见后续阶段部署文档。

健康检查：`http://127.0.0.1:3000/healthz`。

## 5. 当前邮件 / SMTP 行为

默认 `.env` 的 `SMTP_HOST` 为空：

- `GET /api/v1/auth/capabilities` 返回 `emailDeliveryAvailable=false`、`passwordResetAvailable=false`、`emailVerificationRequired=false`。
- 注册仍可完成；前端不会显示“验证邮件已发送”；忘记密码页明确显示“邮件重置暂未启用”，不提供假发送按钮。
- 邮箱验证、密码重置的后端代码路径已实现，并通过本地 SMTP 捕获服务验证；真实公网邮箱送达需在部署阶段配置真实 SMTP 凭据。

启用 SMTP（示例，值需换成真实服务商信息，不要提交）：

```powershell
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=...
SMTP_PASSWORD=...
SMTP_FROM=STUDY OS <no-reply@example.com>
APP_BASE_URL=https://study.example.com
EMAIL_VERIFICATION_REQUIRED=false   # 或 true；true 时没有 SMTP 配置会拒绝启动
COOKIE_SECURE=true                 # 生产环境强制要求
```

`APP_BASE_URL` 的 origin 必须包含在 `APP_ORIGINS` 中；邮件中的链接从该地址生成，不使用用户可控的 Host 头。

## 6. 验收脚本

脚本的完整结果已归档在 `docs/test-results/phase3-*.json`。重跑时需要先启动独立测试环境，不能指向真实用户库：

```powershell
# 终端 A：构建后用 TEST_DATABASE_URL 启动独立测试 API（3100，使用 study_os_test）
pnpm build:api
$env:DATABASE_URL = ((Get-Content apps/api/.env | Where-Object { $_ -like 'TEST_DATABASE_URL=*' }) -split '=', 2)[1]
$env:PORT = '3100'
$env:UPLOAD_DIR = 'var/uploads-test'
pnpm --filter @study-os/api start

# 终端 B：调用 API 测试（测试脚本会重置 study_os_test）
pnpm test:api

# 浏览器 UI：需要已构建的前端在 4173 启动并代理到 3100 测试 API
# 终端 C：构建后让前端预览代理到 3100 测试 API
pnpm build
$env:STUDY_OS_API_TARGET='http://127.0.0.1:3100'
pnpm --filter @study-os/web preview

# 终端 D：真实浏览器验收（Windows 上默认使用 Microsoft Edge）
pnpm test:ui

# 可选：带 SMTP 的真实邮件路径（本地捕获服务，端口 2526）
node tests/smtp/capture-server.mjs 2526
# 另启 API 3200（可选验证模式）与 3201（EMAIL_VERIFICATION_REQUIRED=true），均连测试库
$env:STUDY_OS_SMTP_API_URL='http://127.0.0.1:3200'
$env:STUDY_OS_REQUIRED_EMAIL_API_URL='http://127.0.0.1:3201'
pnpm test:api:email
```

测试运行前会清空并重置 **study_os_test**（以及 `var/uploads-test`、测试浏览器 profile），不会触碰 `study_os_dev`。不要在指向真实数据的数据库上运行测试脚本。

## 7. 已实现与未实现

- 已实现：真实注册/登录/退出、会话管理、改密、退出所有设备、资料/偏好账户同步、头像安全上传与鉴权读取、邮箱验证与密码重置的可配置路径。
- 已实现阶段 04：科目/章节/知识点、题库、导入导出、刷题、反馈、错题本与模拟考试。
- 已实现阶段 05：学习计划与任务、服务端计时与学习记录、按用户时区统计、规则型复习建议。
- 已实现阶段 06：OpenAI 兼容/Anthropic 多模型流式对话、可选 Tavily 兼容搜索引用、学习分析。模型可在「系统设置 → AI 与联网」由浏览器本地配置（仅 localStorage，按请求传给 API 后内存转发、不入库），也可由服务端 `AI_PROVIDERS_JSON` 配置；默认均为空，两者都没有时 AI 界面会如实显示不可用。可选的 `AI_CLIENT_ALLOWED_HOSTS` 允许额外 HTTPS 模型接口主机名（默认已允许 DeepSeek、OpenAI、Anthropic、通义千问等预设服务商）；联网搜索仍由 `SEARCH_API_KEY`、`SEARCH_API_URL` 配置。所有 `.env` 密钥不要提交。
- 阶段 07 已部署生产：独立 MySQL8、Node24 API systemd、Nginx TLS 3000、每日备份、IP 证书自动续期。旧站服务已按要求停止，旧 Nginx 配置未改。
- 本机 `var/` 与 `.env` 不属于交付源码；正式部署时由部署文档重新创建生产凭据与路径。
