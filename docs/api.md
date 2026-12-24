# STUDY OS API（阶段 03 已实现）

Base URL：开发环境经前端代理访问 `/api/v1`；生产环境由同一域名的 Nginx `/api` 反代到 API。
所有 JSON 请求使用 `Content-Type: application/json`。错误统一返回：

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "请检查填写的内容。",
    "fieldErrors": { "email": "请输入有效的邮箱地址。" },
    "requestId": "请求编号"
  }
}
```

非 2xx 的 HTTP 状态会同时通过状态码和 `error.code` 表达；每个响应都有 `X-Request-Id`。

## 安全约定

- **CSRF**：任何非 GET/HEAD/OPTIONS 的 `/api/v1` 请求都必须带上与 `studyos_csrf` Cookie 相同的 `X-CSRF-Token` 请求头。令牌由 `GET /api/v1/auth/csrf` 签发。浏览器还受到允许来源（`APP_ORIGINS`）与 `Sec-Fetch-Site` 校验。
- **会话**：登录/注册成功后由服务端 `Set-Cookie: studyos_session=...`，`HttpOnly; SameSite=Lax; Path=/`，生产环境加 `Secure`。Cookie 中是随机令牌；数据库只保存带 pepper 的 HMAC-SHA256 哈希。
- **过期**：默认登录会话 12 小时；`rememberMe: true` 为 30 天。退出、退出所有设备、修改密码或重置密码会按规则撤销会话。过期/撤销返回 `401`，前端回到登录页。
- **限流**：基于 IP / 账户的失败尝试限制（数据库持久化）；超限返回 `429` 和 `Retry-After`。示例：登录 IP 40 次/15 分钟、同一账户标识 10 次/15 分钟；注册 10 次/小时/IP；改密 6 次/15 分钟/用户。
- **口令**：Argon2id（19 MiB、2 次、并行 1、32 字节输出）；从不返回密码哈希。
- **邮箱令牌**：随机 256-bit，只保存 HMAC 哈希；一次性、短时有效。邮件链接使用 URL 片段（`#token=...`）携带原始令牌，不进入服务器访问日志或 Referer。
- **头像**：只接受真实内容为 JPG/PNG/WebP 的图片，最大 5 MB、宽高 ≤ 6000；服务端以 Sharp 解码，重新编码为 320×320 WebP，另生成 96×96 缩略图；不保存原始上传，不信任原始文件名/MIME，Web 根目录之外随机存储，只能由所有者通过鉴权接口读取。

## 认证接口

| 方法与路径 | 认证 | 输入 | 成功响应 |
|---|---|---|---|
| `GET /api/v1/auth/csrf` | 否 | — | `200 {csrfToken}`，同时设置 `studyos_csrf` Cookie |
| `GET /api/v1/auth/capabilities` | 否 | — | `200 {capabilities:{emailVerificationRequired,emailDeliveryAvailable,passwordResetAvailable}}` |
| `POST /api/v1/auth/register` | 否 | `username, email, password, confirmPassword` | `201 {account|null, requiresEmailVerification, verificationEmailSent}`；不需要邮箱验证时同时建立会话 |
| `POST /api/v1/auth/login` | 否 | `identifier, password, rememberMe?` | `200 {account}` + 会话 Cookie；错误统一 `401 INVALID_CREDENTIALS` |
| `POST /api/v1/auth/logout` | 是 | — | `204`，撤销当前会话并清 Cookie |
| `POST /api/v1/auth/logout-all` | 是 | — | `204`，撤销该账户全部会话并清 Cookie |
| `GET /api/v1/auth/sessions` | 是 | — | `200 {sessions:[{id,current,device,rememberMe,createdAt,lastSeenAt,expiresAt}]}` |
| `DELETE /api/v1/auth/sessions/:sessionId` | 是 | — | `200 {revokedCurrent}`；只可撤销自己的会话，否则 `404` |
| `POST /api/v1/auth/change-password` | 是 | `currentPassword, newPassword, confirmNewPassword` | `200 {revokedOtherSessions}`；当前会话保留，其他会话撤销 |
| `POST /api/v1/auth/verify-email` | 否 | `token` | `200 {verified:true}`；无效/重放 `400 EMAIL_TOKEN_INVALID` |
| `POST /api/v1/auth/resend-verification` | 是 | — | `200 {sent:true}`；已配置 SMTP 且邮箱未验证时才发送；已证实 `400 EMAIL_ALREADY_VERIFIED` |
| `POST /api/v1/auth/forgot-password` | 否 | `email` | 已配置 SMTP：`202 {accepted:true}`（无论邮箱是否存在都同一响应）；未配置：`503 EMAIL_NOT_CONFIGURED`，不会假发信 |
| `POST /api/v1/auth/reset-password` | 否 | `token, newPassword, confirmNewPassword` | `200 {reset:true}`；令牌一次性，成功后撤销所有旧会话 |

校验规则（服务端同样执行，客户端校验不能替代）：

- 用户名 3–20 位，仅中文、字母、数字、下划线；与邮箱均大小写不敏感唯一。
- 密码 10–128 位，至少包含一个字母和一个数字；两次输入必须一致。
- 个人资料：昵称 ≤ 30、简介 ≤ 300、学习目标 ≤ 500、考试名称 ≤ 80；考试日期为有效的 `YYYY-MM-DD` 或空字符串；时区必须来自支持列表。

`account` 形态：

```json
{
  "user": {
    "id": "uuid",
    "username": "zhixia",
    "email": "zhixia@example.test",
    "role": "user",
    "emailVerified": false,
    "createdAt": "2026-12-24T07:00:00.000Z"
  },
  "profile": {
    "nickname": "知夏",
    "bio": "",
    "goal": "",
    "examName": "2027 年职教高考",
    "examDate": "2027-03-15",
    "timezone": "Asia/Shanghai",
    "avatarUrl": "/api/v1/files/<fileId>?variant=avatar"
  },
  "preferences": {
    "theme": "light",
    "fontSize": "md",
    "density": "comfortable",
    "learning": { "defaultSubject": "math", "dailyGoalMinutes": 60 }
  }
}
```

## 当前账户接口

| 方法与路径 | 认证 | 输入 | 成功响应 |
|---|---|---|---|
| `GET /api/v1/me` | 是 | — | `200 {account}` |
| `PATCH /api/v1/me/profile` | 是 | 任意字段子集：`nickname, bio, goal, examName, examDate, timezone` | `200 {account}` |
| `PATCH /api/v1/me/preferences` | 是 | 任意字段子集：`theme, fontSize, density, learning:{defaultSubject, dailyGoalMinutes}` | `200 {account}` |
| `POST /api/v1/me/avatar` | 是 | `multipart/form-data`，字段 `avatar`（单文件，≤ 5 MB） | `200 {account}`；替换旧头像并清理旧文件 |
| `DELETE /api/v1/me/avatar` | 是 | — | `200 {account}`，`avatarUrl=null`，清理文件 |
| `GET /api/v1/files/:fileId` | 是 | 可选 `?variant=avatar|thumb` | `200 image/webp`、`ETag`、`Cache-Control: private, max-age=300`；非所有者 `404` |

学习数据接口（科目、题库、刷题、考试、计划、统计、AI、财经）属于后续阶段，目前不存在；前端对应入口只显示阶段说明，不发送伪造请求。

## 健康检查

`GET /healthz`（不带 `/api/v1` 前缀）执行 `SELECT 1` 验证数据库连通性；正常返回 `{ "status": "ok" }`。
