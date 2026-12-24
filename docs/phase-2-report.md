# STUDY OS 阶段 02 验收报告

日期：2026-12-24
范围：品牌与前端基础（登录注册界面、应用外壳、首页、个人资料、系统设置与响应式预览）
结论：**实现完成，浏览器验收 51 / 51 通过；用户已确认并进入阶段 03。本文件保留为历史记录。**

## 1. 本阶段已交付

- 独立项目 `D:\work\study-os`、独立 Git 仓库、pnpm workspace 与锁定依赖。
- 原创品牌标识、favicon、登录/注册品牌海报、加载动效、空状态书页图形。
- 设计令牌与浅色/深色/跟随系统主题，标准/大/特大字号，舒适/紧凑密度。
- 基础组件：按钮、图标按钮、输入框、密码显示切换、选择框、文本域、复选框、弹窗、头像、Toast、加载器。
- 登录、注册页面：真实前端校验；提交时明确提示账户服务未接入，不伪造登录或注册成功；另有诚实的找回密码不可用说明。
- 应用外壳：12 个功能入口、可折叠且刷新后记住状态的侧栏、顶部页面标题、搜索/跳转弹层（Ctrl/⌘ + K）、通知空状态、用户菜单、移动端底部导航与全部功能面板。
- 学习首页：今日任务空状态、未设考试日期的倒计时空状态、真实本地倒计时预览、默认四门科目模板展示、快捷入口的阶段标识；无虚构成绩、任务、时长或完成率。
- 个人资料：昵称、简介、学习目标、考试名称/日期、时区；保存到本机浏览器并在首页生效；支持头像选择、裁剪、缩放、预览和恢复默认头像；非图片会被拒绝。
- 外观与学习偏好：主题、字号、密度即时生效并可刷新保持；跟随系统可随 `prefers-color-scheme` 变化；“恢复默认外观”；默认科目与每日目标本机保存。
- 未接入模块统一使用阶段说明页，并在反馈设置等占位页明确说明没有可操作的表单或伪控件。
- 响应式：桌面、平板和手机布局；360px 窄屏与 390px 移动视口无横向溢出。

主要截图：

![登录页桌面端](screenshots/phase2/01-login-desktop.png)

![学习首页桌面端空状态](screenshots/phase2/03-home-empty-desktop.png)

![外观设置深色模式](screenshots/phase2/06-appearance-dark-desktop.png)

![移动端首页](screenshots/phase2/09-home-mobile.png)

全部截图索引：

| 文件 | 内容 |
|---|---|
| [01-login-desktop.png](screenshots/phase2/01-login-desktop.png) | 登录页桌面端 |
| [02-register-desktop.png](screenshots/phase2/02-register-desktop.png) | 注册页桌面端 |
| [03-home-empty-desktop.png](screenshots/phase2/03-home-empty-desktop.png) | 首页空状态、桌面端整页 |
| [04-profile-desktop.png](screenshots/phase2/04-profile-desktop.png) | 个人资料与头像本机预览输入后的整页 |
| [05-appearance-light-desktop.png](screenshots/phase2/05-appearance-light-desktop.png) | 外观设置浅色 |
| [06-appearance-dark-desktop.png](screenshots/phase2/06-appearance-dark-desktop.png) | 外观设置深色 |
| [07-home-dark-desktop.png](screenshots/phase2/07-home-dark-desktop.png) | 首页深色 |
| [08-login-mobile.png](screenshots/phase2/08-login-mobile.png) | 登录页移动端 |
| [09-home-mobile.png](screenshots/phase2/09-home-mobile.png) | 首页移动端 |
| [10-more-mobile.png](screenshots/phase2/10-more-mobile.png) | 移动端全部功能面板 |
| [11-profile-mobile.png](screenshots/phase2/11-profile-mobile.png) | 移动端个人资料 |
| [12-appearance-mobile.png](screenshots/phase2/12-appearance-mobile.png) | 移动端外观设置 |

## 2. 哪些是本机预览，不是云端数据

阶段 02 没有后端 API、数据库、真实会话、SMTP 或上传服务。因此：

- 个人资料、头像、外观与学习偏好都保存在当前浏览器的 `localStorage`（`study-os.preview.v1`），不离开浏览器。
- 截图中出现的昵称“知夏”、考试“2027 年职教高考”、日期“2027-03-15”和头像图案，是验收脚本通过页面控件输入/选择的本机预览样例，不是生产数据、种子数据或伪造的学习记录。它们只存在于测试浏览器的临时用户目录中，不会写入仓库。
- 首页倒计时（从输入日期计算为 81 天）来自这份本机预览输入，没有伪造考试成绩或完成率。
- 登录/注册提交、通知、找回密码、未接入模块都如实显示未接入；没有网络请求或假成功。

## 3. 自动化与浏览器验收

工具：TypeScript 6 类型检查、Vite 生产构建、真实 Microsoft Edge Headless（CDP 直接驱动）、自写 CDP 验收脚本。阶段 03 已用升级后的 [phase3-check.mjs](../tests/ui/phase3-check.mjs) 取代阶段 02 的预览模式脚本；本报告保留当时的截图与测试结果。

结果来源：[phase2-browser-results.json](test-results/phase2-browser-results.json)

| 项目 | 结果 |
|---|---|
| 类型检查 | 通过（`tsc --noEmit`） |
| 生产构建 | 通过（Vite 8.4.6） |
| 浏览器断言 | **51 通过，0 失败** |
| 控制台错误 / 未捕获异常 | **0** |
| 控制台警告 | **0** |
| 截图数量 | 12 张文档截图；另有裁剪弹窗、输入数据后的首页、占位页、移动端整页等测试产物（不纳入版本库） |

覆盖的浏览器行为：

- 桌面 1440×1000 / 1280×900，平板 768×1024，移动 390×844 与 360×800 宽度下无横向溢出。
- 登录空值校验、格式通过后仍不伪装成功；注册邮箱、密码强度、确认密码校验与不伪装创建；找回密码说明。
- 学习首页初始空状态、全部 12 个侧栏入口、通知空状态、用户菜单、搜索弹层搜索并跳转到阶段说明页。
- 侧栏折叠、刷新保持、展开；移动端隐藏侧栏并显示 5 项底部导航与全部功能面板。
- 个人资料输入、保存、刷新保持、首页欢迎语与倒计时更新。
- 真实文件选择 → 裁剪界面 → 缩放/裁剪结果保存为本机 WebP 数据 → 页面头像更新；非图片被拒绝并显示原因。
- 浅色/深色/跟随系统切换、刷新保持、`prefers-color-scheme` 变化响应；字号与密度切换、刷新保持；恢复默认外观。
- 学习偏好保存与刷新保持；未接入反馈设置没有伪开关或保存按钮。
- 首页浅色/深色主入口链接真实计算对比度分别为 10.48 / 7.97（AA 正文 ≥ 4.5）。

验收期间通过截图走查发现并修复了一个真实的样式问题：全局锚点颜色重置原本在层叠层之外覆盖了 Tailwind 的文字颜色工具类，导致部分深色背景链接文字对比度不足。已把基础重置放进 `@layer base`，并加入真实的文字/背景对比度回归断言后重新跑完 51 项。

## 4. 如何运行

在 `D:\work\study-os`（需要 Node 24、pnpm 11 与 Windows 上的 Edge；其他浏览器路径可用环境变量覆盖）：

```bash
pnpm install
pnpm dev          # http://127.0.0.1:5173
pnpm typecheck
pnpm build
pnpm preview      # http://127.0.0.1:4173
pnpm test:ui      # 需要已 build；若 4173 未启动，脚本会自行启动 vite preview
```

本机 DSH 环境的 Node/pnpm 位于工具运行时目录，不在系统 PATH；本次验证通过该运行时显式执行。项目的 `packageManager`、`.nvmrc` 与 lockfile 已固定正式环境版本。

验收脚本的 Edge 启动在当前受限执行环境中受沙箱管道权限限制，本次通过一次性的更宽执行权限完成本地真实浏览器验收；脚本只访问本机 4173 预览和仓库内测试目录，没有访问外部网络或服务器。

## 5. 当前未实现（按计划留给后续阶段）

以下均为计划内后续阶段，不是本阶段宣称已完成的能力：

- 阶段 03：Express API、Prisma/MySQL 迁移、真实注册登录/会话、限流、CSRF、邮箱、真实头像上传与账户同步。
- 阶段 04：科目/章节/知识点、题库 CRUD、三格式导入预览、刷题判分、音效/烟花/触感反馈引擎、错题本、模拟考试。
- 阶段 05：学习计划、学习记录计时、真实统计与复习建议。
- 阶段 06：AI Provider/流式对话/搜索引用/学习数据授权、财经数据与风险区分。
- 阶段 07–08：Ubuntu 隔离部署、HTTPS、备份恢复、全功能验收。

下一阶段需要用户提供的开发数据库访问方式与 SMTP 选择；当前服务器仍未被连接或修改。
