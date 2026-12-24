# STUDY OS 生产部署与运维

## 访问地址与组成

- 网站：`https://***.***.***.***:3000`（Let's Encrypt IP 证书）。
- Nginx：独立 vhost `/srv/study-os/deploy/nginx/study-os.conf`，在现有 Nginx 的 include 目录中只增加 `study-os.conf` 符号链接；监听 TLS 3000，静态目录 `/srv/study-os/current/apps/web/dist`，`/api/` → `http://127.0.0.1:3100`。
- API：`study-os-api.service`（systemd，用户 `studyos`，Node 24 `/opt/study-os-node/bin/node`，监听 `127.0.0.1:3100`）。
- 数据库：专用 MySQL 8.0.46 `study-os-mysql.service`（用户 `studyos-mysql`，`127.0.0.1:3307`，数据 `/srv/study-os/mysql/data`，库 `study_os_prod`）。不使用旧站 MySQL 5.7（已停用并 disabled）。
- 代码：`/srv/study-os/current` → `/srv/study-os/releases/20261224-phase06`；后续升级用新 release 目录并切换 current 符号链接，旧 release 可回滚。
- 环境文件：`/srv/study-os/shared/api.env`（root:studyos 640）；备份配置 `/srv/study-os/shared/backup.cnf`（studyos 600）；MySQL 管理文件在 `/srv/study-os/shared/mysql/`（root 600）。
- 上传目录：`/srv/study-os/shared/uploads`；备份 `/srv/study-os/backups`。
- 日志：Nginx `/srv/study-os/logs/nginx/`（logrotate `/etc/logrotate.d/study-os`）；API `journalctl -u study-os-api`；MySQL `/srv/study-os/logs/mysql/error.log`。

## 日常命令（root）

```bash
systemctl status study-os-api study-os-mysql study-os-backup.timer nginx
systemctl restart study-os-api        # 仅重启 API
systemctl restart study-os-mysql      # 仅重启专用 MySQL 8（先考虑 API 连接）
journalctl -u study-os-api -n 100 --no-pager
journalctl -u study-os-backup -n 30 --no-pager
/www/server/nginx/sbin/nginx -t       # 先测试；务必检查旧站不受影响
/www/server/nginx/sbin/nginx -s reload
curl -sS https://***.***.***.***:3000/api/v1/auth/capabilities
```

配置 TLS/Proxy：`deploy/nginx/study-os.conf`。本机到服务器部署文件通过受控 SSH 完成，脚本仅供参考，不能把 `.env` 或 MySQL 凭据复制进 Git。

## 数据备份与恢复

- 自动：`study-os-backup.timer` 每日约 03:30（服务器时区）触发 `study-os-backup.service` → `/srv/study-os/deploy/backup.sh`。
- 文件：`/srv/study-os/backups/db/study_os_prod-<UTC>.sql.gz`、`uploads/uploads-<UTC>.tar.gz`、对应 `backup-<UTC>.sha256`；保留 14 天。备份写临时文件后原子改名，失败不会留下可见半成品。
- 手工：`systemctl start study-os-backup.service`，查看 `journalctl` 与 `ls -lh /srv/study-os/backups/{db,uploads}`。
- 校验恢复（用临时库，不影响生产）：

```bash
cd /srv/study-os/backups
sha256sum -c backup-<stamp>.sha256
mysql --defaults-extra-file=/srv/study-os/shared/mysql/admin.cnf \
  -e "CREATE DATABASE study_os_restore_check CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
gunzip -c db/study_os_prod-<stamp>.sql.gz | mysql --defaults-extra-file=/srv/study-os/shared/mysql/admin.cnf study_os_restore_check
# 核对 information_schema.tables 与 _prisma_migrations 后：
mysql --defaults-extra-file=/srv/study-os/shared/mysql/admin.cnf -e "DROP DATABASE study_os_restore_check"
```

生产恢复前务必先确认目标库、先停 API（避免写入）、保留当前库副本；恢复后再 `systemctl start study-os-api`。

## TLS 证书（重要）

- 这是 Let's Encrypt **IP 证书**，有效期 7 天：`/srv/study-os/shared/certs/le-ip.fullchain.pem` / `le-ip.key`。
- `acme.sh` cron 已存在：每天 05/11/17/23 点第 4 分执行 `--cron`；本次续期计划约 `2026-12-27T17:01:19Z`，续期后会自动执行 `/www/server/nginx/sbin/nginx -s reload`。
- 检查：`openssl x509 -in /srv/study-os/shared/certs/le-ip.fullchain.pem -noout -dates`；如失败，查看 `/root/.acme.sh/acme.sh.log` 或 `journalctl`，重新 `--issue` 时要使用能通过 IP HTTP-01 的既有 webroot（`/www/server/nginx/html`）并重新 `--install-cert` 写入本项目的证书路径。

## 旧站状态（按用户要求停用）

- 旧 PM2 应用已停止，PM2 daemon 已终止；旧 MySQL 5.7 `mysqld.service` 已停止并 disabled，端口 3306 不再监听。
- 旧站源码、MySQL 数据、环境文件 `/www/server/env/quiz-site.env`、原 Nginx vhost 配置均未删除或改写；旧 Nginx vhost 哈希与部署前一致。
- 共享 Nginx 仍运行以承载本项目 3000 端口，因此旧站 80/443 入口仍由旧 vhost 接管，但后端/旧库停止后返回 502。
- 若以后要同时恢复旧站与 STUDY OS：需要先解决 TCP 3000 归属与服务器内存容量，再单独确认恢复方案；不要直接启用旧 MySQL 和 PM2。

## 升级与回滚

1. 本地构建（API `tsc -p apps/api/tsconfig.json`；Web `vite build`），打包新 release（不要包含 `.env`、`var`、`test-artifacts`）。
2. 上传到 `/srv/study-os/releases/<name>`，`chown -R studyos:studyos`，使用 `/opt/study-os-node/bin/pnpm install --frozen-lockfile --filter @study-os/api...`（保持低并发；必要时先确认内存/swap）。
3. 运行 Prisma `generate` / `migrate deploy`，切换 `/srv/study-os/current` 符号链接，`systemctl restart study-os-api`，执行 `nginx -t` 后 reload。
4. 回滚：把 `/srv/study-os/current` 指回上一 release，重启 API；数据库迁移回滚必须先评估，不能直接回退有写入的数据。

## 事故与容量教训

该服务器仅 1.6 GB 内存。依赖安装等桌面级 Node 操作必须先在低峰执行、使用低并发/timeout，并先备份/增加 swap；本项目已持久增加 `/swapfile-studyos` 2 GB（总计 3 GB swap）。
