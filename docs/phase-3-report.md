# STUDY OS 阶段 03 验收报告

日期：2026-12-24
范围：真实账户、服务端会话、安全控制、资料/偏好同步、头像安全上传、可选邮箱流程
结论：**实现完成，API + 真实浏览器 + 本地 SMTP 捕获共 113 项断言全部通过；等待用户验收后进入阶段 04。**

## 1. 已交付

### 独立账户 API 与数据库

- 新增 [`apps/api`](../apps/api)（Node.js 24 / Express 5 / TypeScript / Prisma 6 / MySQL 8）。
- 独立本机开发 MySQL 实例 `127.0.0.1:3307`，数据在 `var/mysql-dev`（不提交）；独立开发库 `study_os_dev`、测试库 `study_os_test`，运行时使用最小权限账号。
- 首个 Prisma 迁移 [20261224065914_init_accounts/migration.sql](../apps/api/prisma/migrations/20261224065914_init_accounts/migration.sql)：`users`、`user_profiles`、`user_preferences`、`user_sessions`、`auth_tokens`、`uploaded_files`、`security_rate_limits`。
- 账户 API 按领域拆分：认证、会话、资料、偏好、头像服务与文件读取；原始请求日志只记录方法、路径、状态、耗时与请求编号，不记录密码、令牌或请求体。
- 接口文档：[API 参考](api.md)；本地运行说明：[local-development.md](local-development.md)。

### 真实账户与安全

- 注册：用户名/邮箱大小写不敏感唯一，Argon2id 密码哈希，服务端二次校验邮箱格式、密码强度和确认密码；成功后原子创建资料与默认偏好并建立会话。
- 登录：支持用户名或邮箱、记住我（30 天）与默认 12 小时会话；统一错误提示避免泄露账户是否存在；错误密码也执行 Argon2 校验以降低时序差异。
- 会话：Cookie `studyos_session` 为 `HttpOnly + SameSite=Lax + Path=/`（生产 `Secure`）；数据库只保存带 pepper 的 HMAC 哈希；会话过期/撤销立即返回 `401` 并清理 Cookie。
- 可查看当前账户的登录会话、撤销指定会话、退出所有设备；跨账户撤销会话得到 `404`。
- 修改密码需验证当前密码，不允许与当前密码相同；成功后撤销其他设备会话并保留当前设备。
- 登录/注册/改密/找回密码/验证等关键入口使用持久化限流；超限返回 `429` 与 `Retry-After`。
- 全站非只读 API 均要求 CSRF 双提交令牌 + 同站来源校验；缺少或错误令牌、非允许 Origin 均被拒绝。
- 注册、登录等响应不包含密码哈希、会话令牌或内部密钥；`X-Powered-By` 关闭，Helmet 安全响应头生效。

### 个人资料、偏好与头像

- 个人资料（昵称、简介、学习目标、考试名称/日期、时区）与外观/学习偏好全部保存到账户，不再写入 `localStorage` 作为事实来源；刷新、换浏览器上下文（重新登录）仍从服务端读取。
- 前端移除了阶段 02 的预览横幅、预览入口与“本机预览”文案；`/app` 及所有子路由由登录守卫保护。
- 头像上传：客户端裁剪后以 `multipart/form-data` 上传；服务端校验真实图片内容、大小与尺寸，用 Sharp 重新编码为 WebP 并生成缩略图，随机 UUID 文件名存放于 Web 根目录之外；文件经所有者鉴权接口读取，支持 ETag 缓存。
- 非图片（伪装 MIME）、SVG、空字段、超过 5 MB 的上传均被拒绝；更换/删除头像会清理旧记录与旧文件；其他账户访问头像返回 `404`。
- 未配置 SMTP 时，注册页与忘记密码页明确说明邮件不可用，不显示可发送按钮、不伪造成功；注册仍可正常使用。

### 可配置邮箱流程

- 服务端支持 SMTP 环境变量（host/port/secure/user/password/from），`EMAIL_VERIFICATION_REQUIRED=false` 或 `true` 两种模式；要求验证但缺少 SMTP 时拒绝启动。
- 可选验证模式：注册自动登录并真实发送验证邮件；强制验证模式：注册不自动登录，未验证邮箱登录返回 `403 EMAIL_NOT_VERIFIED`，验证后可登录。
- 忘记密码仅在 SMTP 已配置时启用；令牌通过邮件 URL 片段（`#token=...`）传递，数据库只保存 HMAC 哈希，链接 24 小时 / 30 分钟有效且一次性；重置成功后撤销全部旧会话并使旧密码失效。
- 已用本地 SMTP 捕获服务验证真实发信、解析链接、验证、重置、重放拒绝、旧/新密码切换与强制验证模式。**真实公网邮箱送达尚未验证**，因为当前未提供真实 SMTP 凭据；默认配置仍为未启用。

## 2. 验证结果

| 测试 | 结果 | 原始记录 |
|---|---:|---|
| API 安全/功能集成测试 | **59 通过，0 失败** | [phase3-api-results.json](test-results/phase3-api-results.json) |
| 真实 Edge 浏览器端到端测试 | **38 通过，0 失败**；无未捕获 JS 异常；无脚本 `console.error`/`console.warn`；12 条预期 400/401 网络日志（故意测试错误密码等） | [phase3-ui-results.json](test-results/phase3-ui-results.json) |
| 本地 SMTP 捕获邮件流程 | **16 通过，0 失败** | [phase3-email-results.json](test-results/phase3-email-results.json) |
| TypeScript 类型检查（web + api） | 通过 | 命令：`pnpm typecheck` / `pnpm typecheck:api` |
| 生产构建（web + api） | 通过 | 命令：`pnpm build` / `pnpm build:api` |

浏览器验收在 1440×1000 桌面和 390×844 移动视口下实际操作前端；覆盖未登录跳转、填写注册表单创建真实账户、HttpOnly Cookie 检查、刷新保持会话、资料保存与刷新、头像裁剪上传/鉴权读取/删除、外观与学习偏好保存与刷新、账户安全页会话列表与确认弹窗、UI 撤销其他设备、错误当前密码提示、UI 改密并撤销其他会话、退出后旧密码失败/新密码成功、移动端无横向溢出、退出所有设备、无 SMTP 时忘记密码不可用、无效重置/验证链接不伪装成功。

API 测试覆盖：CSRF 缺失/非法来源、注册字段校验与唯一性、Argon2id 哈希、登录大小写/记住我/错误口令统一提示、SQL 注入型输入、会话过期/撤销、跨账户隔离、资料/偏好边界校验、头像格式伪造/大文件/权限/替换/删除、令牌重放、过期会话、错误当前密码、改密撤销其他会话、退出所有设备不影响其他账户、429 限流与 `Retry-After`。

> 测试只使用隔离的 `study_os_test` 数据库和 `var/uploads-test`。截图中的 `zhixia / zhixia@example.test` 账户及“知夏”资料是验收脚本通过真实页面创建并填写的测试数据，不是正式用户数据。

## 3. 界面截图

![登录页（阶段 03）](screenshots/phase3/01-login.png)

![注册后的真实学习首页](screenshots/phase3/02-home-authenticated.png)

![个人资料：真实保存的昵称、目标与上传头像](screenshots/phase3/03-profile-account.png)

![外观设置：账户保存的深色 + 特大 + 紧凑](screenshots/phase3/04-appearance-dark.png)

![账户与安全：会话、修改密码与退出所有设备](screenshots/phase3/05-account-security.png)

![移动端首页](screenshots/phase3/06-home-mobile.png)

![移动端账户与安全](screenshots/phase3/07-account-security-mobile.png)

## 4. 运维与安全注意

- `apps/api/.env`、`var/mysql-dev/admin.cnf`、`var/uploads*` 均在 `.gitignore` 内，未提交；**不要把凭据、真实用户数据或上传文件加入 Git**。
- 生产环境必须设置 `COOKIE_SECURE=true`、真实 `APP_BASE_URL`/`APP_ORIGINS`、随机 `TOKEN_PEPPER`，并通过 HTTPS 提供前端与 API。
- 正式上线前配置真实 SMTP 并完成真实收件测试；配置前系统会如实关闭验证邮件发送与邮箱找回入口。
- 账号/会话管理仍只面向普通个人用户；管理员角色字段已预留，但本阶段没有管理员后台或账户删除功能。
- 阶段 04 才会创建并写入科目、题库、刷题、反馈系统、错题本与模拟考试数据；目前对应入口仍是阶段说明页。

## 5. 下一步进入阶段 04 的前置

1. 用户验收阶段 03 的页面与交互。
2. 讨论并确认正式环境 SMTP（阶段 07 前提供即可；本机开发与测试不需要真实 SMTP 凭据）。
3. 阶段 04 开始后，在同一账户数据库上新增科目/章节/知识点/题库/导入/练习/错题/考试迁移，保持用户隔离与真实数据规则。
