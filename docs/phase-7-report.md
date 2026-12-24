# STUDY OS 阶段 07 部署验收报告

日期：2026-12-24
公网地址：**https://***.***.***.***:3000**
部署版本：阶段 06 提交 `8c23ee7` 的构建产物

## 1. 最终状态

- 网站已上线，HTTPS 证书由 Let's Encrypt 为 IP `***.***.***.***` 签发，浏览器校验通过（SAN 为 IP，非域名证书）。
- Nginx 在 `0.0.0.0:3000` 监听 TLS，静态前端来自 `/srv/study-os/current/apps/web/dist`，`/api/` 反向代理到仅监听 `127.0.0.1:3100` 的独立 API。Nginx 配置在独立文件 `/srv/study-os/deploy/nginx/study-os.conf`，符号链接加到既有 Nginx 的 vhost include 目录。
- 独立 MySQL 8.0.46 仅监听 `127.0.0.1:3307`，数据目录 `/srv/study-os/mysql/data`，生产库 `study_os_prod`（35 张表、4 个已完成迁移）；API 运行时使用只对该库有权限的 `study_os_app_prod@127.0.0.1`，备份使用只读权限账号。
- API 为独立 systemd 服务 `study-os-api.service`（用户 `studyos`，Node `/opt/study-os-node/bin/node` v24.22.3，启用、运行中）；MySQL 为独立 `study-os-mysql.service`（用户 `studyos-mysql`，启用、运行中）。两者与旧站 PM2 无关。
- 已配置 `study-os-backup.timer`：每天 03:30（服务器时区）备份数据库与 uploads，保留 14 天，写 SHA-256 清单，备份失败不会留下可见半成品；已手工执行备份、校验清单并恢复进临时库验证（35 张表与 4 个迁移一致，验证后删除临时库）。
- 新增 UFW 规则未长期保留：最终使用云安全组此前已放通的 TCP 3000；曾临时添加的 8443 规则已删除。API 的 `APP_BASE_URL` 为 `https://***.***.***.***:3000`，`APP_ORIGINS` 只包含该 origin。
- 生产库初始无用户、无测试数据。验收用临时账户已删除并验证 `users=0`、`tasks=0`、`subjects=0`。

## 2. 按用户要求停用旧站服务

用户明确要求“先把之前旧账的服务给关掉”。最终状态：

- 旧站 PM2 应用已停止，PM2 daemon 已终止；端口 `3000` 现在属于 STUDY OS 的 Nginx，旧 Node 应用不再监听。
- 旧 MySQL 5.7（`mysqld.service`，数据 `/www/server/data`）已停止并 disabled；端口 `3306` 不再监听。
- 旧站源码、环境文件、数据库文件、Nginx 旧配置均未删除或改写；旧 Nginx vhost `***.***.***.***.conf` 等三个配置的 SHA-256 与部署前基线一致。旧站入口因后端/旧库已停用而为 502；这是停用旧站服务的预期结果。
- 共享 Nginx 进程必须继续运行以承载 STUDY OS 的 3000 端口，因此未停止 Nginx 本身。旧 Nginx 配置保持原样。
- 旧站可恢复材料仍在：`/www/server/env/quiz-site.env`、旧源码、旧 MySQL 数据目录、原 PM2 dump；但恢复旧站前需先停用占用 3000 的 STUDY OS 入口，不能同时占用该端口。

## 3. 部署中发生的事故与处理

- 首次运行服务器端 `pnpm install` 时，服务器只有约 1.6 GB 内存 + 1 GB swap，旧站当时仍在运行；依赖安装耗尽内存导致系统卡死、SSH 与旧站 HTTP 无响应。阿里云普通重启请求失败后，用户手动强制重启恢复。
- 重启后旧站 PM2 丢失环境变量，先恢复旧站运行确认正常，随后按用户要求停掉旧站应用与旧 MySQL。
- 本次增加持久化 2 GB swap（现在 3 GB swap + 1.6 GB 内存）后才重新安装；依赖安装以低并发、带 420 秒 timeout 的方式在 **53.8 秒**内完成，未再发生内存问题。最终可用内存约 780 MB。
- 事故期间未发现旧库/旧源码被写入；旧站当前不可用是用户要求停用旧站服务的状态。

## 4. 验证结果

| 测试 | 结果 | 证据 |
|---|---|---|
| 公网 HTTPS API 冒烟（含真实注册、会话 Cookie、科目、任务、统计、AI 未配置 503） | **16 / 16 通过** | [phase7-api-smoke.json](test-results/phase7-api-smoke.json) |
| 公网真实 Edge 浏览器冒烟（登录、首页真实任务、六个学习页面、AI 诚实不可用、移动端、0 console error） | **18 项通过** | [phase7-browser-smoke.json](test-results/phase7-browser-smoke.json) |
| 备份校验与临时库恢复演练 | 通过（35 表 / 4 迁移一致） | 本报告第 1 节 |
| 旧 Nginx 配置未被改写 | 通过（SHA-256 与基线一致） | 本报告第 2 节 |

公网验证使用真实 `https://***.***.***.***:3000`，未使用本地代理或 mock。截图：

![生产首页（验收账户已删除）](screenshots/phase7/production-home.png)

![生产 AI 未配置诚实状态](screenshots/phase7/production-ai-unavailable.png)

![生产移动端首页](screenshots/phase7/production-mobile.png)

## 5. 证书、自动续期与运维

- IP 证书有效期约 7 天（Let's Encrypt `shortlived` profile）：本次 notBefore `2026-12-24T08:39:27Z`，notAfter `2026-12-31T00:39:26Z`。acme.sh 已存在 cron（每天 5/11/17/23 点第 4 分开跑），本次安装证书时写入 `Le_Real*` 到 `/srv/study-os/shared/certs/le-ip.*`，reloadcmd 为 `/www/server/nginx/sbin/nginx -s reload`；计划下次续期时间 `2026-12-27T17:01:19Z`。
- 证书、API env、MySQL admin/app/backup 凭据均只在服务器上、权限收紧；未进入 Git 或前端。API env：`/srv/study-os/shared/api.env`（root:studyos 640）。
- 部署与日常命令见 [deployment.md](deployment.md)；可复用的 systemd/Nginx/备份文件在仓库 `deploy/`。
- 真实 SMTP、真实 AI 模型/搜索凭据仍未配置，能力接口如实返回不可用；AI 功能 UI 已上线，但当前只显示未配置状态。

## 6. 已知边界

- 没有用户自有域名；用 Let's Encrypt IP 证书 + TCP 3000。证书是短周期（7 天），依赖 acme.sh 自动续期；如续期失败需人工重新 `--issue`/检查 cron。
- 未能在阿里云安全组放通 8443/39080（外部超时），因此只保留已验证可达的 3000。以后可申请域名并补云安全组/标准 443。
- 旧站服务已按要求停用；如用户以后想同时运行旧站与 STUDY OS，需要先解决端口 3000 冲突与内存容量，再单独确认恢复方案。
- 本轮未执行服务器重启来验证开机自启；验证了 `systemctl is-enabled` 均为 enabled、服务 active、timer 已排程。下次维护窗口可做一次受控重启演练。
- 备份为同机备份（不是异地备份）；应另做异地副本。无真实用户数据前未做恢复业务级比对，仅做了 schema/迁移与完整性验证。
- 财经分析未实现（阶段 06 用户决定略过）。
