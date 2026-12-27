# STUDY OS · 积分、笔记书柜与电子小鱼

本次交付针对 STUDY OS 独立仓库。代码、测试和数据库迁移在本地完成，生产发布需另行确认。三项功能沿用 React、Express、Prisma 和 MySQL，未新增运行依赖。

## 使用说明

### 积分中心

从侧栏、移动端更多菜单、在线刷题页或首页进入 /app/points。点击「开始 15 题练习」。题库中至少需要 15 道可用的单选、多选、判断或填空题。每个账号同时有一个进行中的积分组，重新进入时可继续。原有普通练习和模拟考试沿用原流程。简答自评不参加积分结算。

| 有效作答 | 答对 | 本组积分 |
| --- | --- | --- |
| 0–14 | 任意 | 未结算 |
| 15 | 12–15 | 每道正确题 1 SP |
| 15 | 8–11 | 每道正确题 0.5 SP |
| 15 | 0–7 | 0 SP |

服务器按答题记录计算，1 SP 存为 2 个整数单位。错题照常进入错题本。每组仅产生一条流水，包含零分组。累计获得只统计练习奖励，累计消费只统计商城扣款。管理员调整有独立流水。余额不能为负。积分仅用于本站商品。

开组时固定题目快照，优先抽取最近 60 次作答之外的题。每次提交锁定用户行，核对会话、题项、答案和归属。判分、进度、错题、结算、余额与流水在同一个短事务内写入。相同答案重试返回当前结果，修改已提交答案返回冲突。服务端保留进度，网络恢复后重新读取会话。

### 我的笔记书柜

在 /app/library 新建笔记本，指定名称、简介、分类、封面风格和颜色。选择书脊打开目录，再新建笔记。编辑器支持粗体、斜体、下划线、标题、正文、两种列表、引用、代码块及 HTTP/HTTPS 链接。公式可按文本记录。粘贴外部内容时保留纯文本。

笔记正文以结构化 JSON 保存，服务端生成纯文本供关键词搜索。标题和正文均可搜索，按最近编辑排序。分类可以自建。切换编辑器的笔记本选项即可移动笔记。删除时确认移入回收站。整本恢复后，之前单独删除的笔记仍在回收站。

输入后约 800 毫秒自动保存。草稿按账号、笔记和浏览器标签页保存在 localStorage。页面显示「已保存」时服务器已确认写入。断网时保留草稿，恢复联网后重试。服务器通过版本和保存编号识别冲突及重试。冲突时可另存副本。单篇请求上限约 125000 字节，包含结构和标题。浏览器禁用存储或容量不足时需保持编辑页打开直到保存完成。

在答题页或考试报告点击「快速记笔记」，选择已有笔记本并保存。首页展示最近三篇笔记。

### 我的电子小鱼

在 /app/fish 修改鱼名和环境。商城分为鱼食、鱼身装饰和水族装饰。购买后打开背包，食物可喂给小鱼，装饰可反复装备或卸下。同一装备槽一次使用一件。食物按份消耗，装饰永久拥有。20 件初始商品的价格和介绍见 fish_catalog 迁移。互动不增加积分。

小鱼采用 OpenGhost 的群游设计。100 个光点根据邻近位置、速度和距离形成鱼群，默认颜色随速度从绿到黄再到红。移动鼠标或拖动手指可引导鱼群，靠近时光点会散开。头饰和尾鳍跟随领头光点，鱼身颜色改变整群色调。

动画在浏览器 Canvas 中运行，页面隐藏时暂停，首页采用静态缩略图。喂食会吸引鱼群靠近食物，休息时放慢速度。音效默认为关闭。

参考 [OpenGhost](https://github.com/xanderchinxyz/OpenGhost)，原作者 Alexander Chin，MIT 许可见 apps/web/public/OpenGhost.LICENSE.txt。

## API

以下路径统一加 /api/v1，沿用登录 Cookie 和 CSRF 校验。写请求带 X-CSRF-Token。金额字段均为半分整数。所有用户归属由服务端从会话读取。

| 方法和路径 | 请求与结果 |
| --- | --- |
| GET /points | balance、earned、spent、active |
| GET /points/transactions | cursor 可选，返回 rows 与 next，每页 20 条 |
| POST /points/groups | 空对象，返回 sessionId，重复开始复用进行中的组 |
| GET /practice/sessions/:id | 返回练习及 points.groupId、points.reward，未结算为 null |
| POST /practice/sessions/:id/items/:itemId/submit | 只传 answer，选项题传数组，填空传字符串 |
| GET /library/categories | 返回默认和自建分类 |
| POST /library/categories | name |
| GET /library/notebooks | page、categoryId、trash=1 可选，每页 24 本 |
| GET /library/notebooks/:id | 笔记本详情 |
| POST /library/notebooks · PATCH /library/notebooks/:id | title、description、categoryId、color、style |
| GET /library/notes | page、q、categoryId、notebookId、trash=1 可选，每页 20 篇 |
| GET /library/notes/:id | 正文和当前版本 |
| POST /library/notes | title、notebookId、body |
| PATCH /library/notes/:id | 同新建，另传 version 和 UUID 类型的 saveId |
| DELETE /library/notes/:id 或 /library/notebooks/:id | 软删除 |
| POST /library/notes/:id/restore 或 /library/notebooks/:id/restore | 恢复 |
| GET /fish | 名称、环境、偏好、余额、商品、库存和装备 |
| PATCH /fish | name、animation、sound、environment 可部分更新 |
| POST /fish/purchase · POST /fish/feed | itemId、requestId，重试使用同一 UUID |
| POST /fish/equip | itemId、equipped |

笔记 body 为字符串或节点数组。节点包含 tag、children，链接节点另含 href。可用格式见 apps/api/src/modules/library/document.ts。跨账号访问返回 404，未持有装饰返回 403，冲突或余额不足返回 409。

管理员调整使用受控服务器命令，参数依次为已有 ADMIN 用户 ID、目标用户 ID、操作 UUID、带符号的半分整数和原因。运行前核对数据库连接和授权。脚本会校验管理员角色并记录操作人和流水。现有普通账号不会自动获得管理员权限。

```sh
node apps/api/dist/modules/points/adjust.js <admin-id> <user-id> <request-id> <delta-units> "<reason>"
```

## 发布与恢复

按顺序应用四份增量迁移。study_points 新增三张表，note_library 新增三张表，ascii_fish 新增五张表，fish_catalog 写入初始商品。既有账号按需初始化，无历史补发。生产环境原有备份、运行配置和数据路径见 [部署说明](deployment.md)。

1. 在本地构建 API 和 Web。核对生产的 MySQL 迁移状态、可用内存、磁盘空间和现有 release。执行 study-os-backup.service，核对数据库压缩包、上传归档和 SHA256 清单。恢复演练仅使用独立临时库。
2. 在新 release 中复用已安装的依赖，准备与 Linux 平台匹配的 Prisma Client。Windows 本机的引擎文件不能直接用于 Linux。确保新旧版本的生成目录相互独立。使用目标环境的迁移账号执行 prisma migrate deploy。运行账户继续使用现有权限。
3. 验证后切换 current 链接，重启 study-os-api，确认 /healthz、站点、登录、三个模块和日志。观察内存、CPU、交换空间及数据库连接。低内存服务器避免全量安装和并行构建。
4. 应用回滚时将 current 指回前一版本，重启 API 并检查健康状态。保留新增表和已写入的用户数据。数据库恢复前先备份当前状态，在隔离库核对笔记内容、积分流水和库存，再决定恢复范围。

## 本地验收记录

环境为 Node 24、MySQL 8 专用实例、study_os_test、API 3100、Web preview 4173 和本地 Edge。测试使用新建隔离账号。本次执行的命令和脚本如下。

```text
node node_modules/typescript/bin/tsc -p apps/api/tsconfig.json
node node_modules/typescript/bin/tsc -p apps/web/tsconfig.json --pretty false
node tests/api/points-check.mjs
node tests/api/library-check.mjs
node tests/api/fish-check.mjs
node tests/ui/modules-smoke.mjs
```

运行 UI 测试前按本地开发文档启动测试 API、Vite preview，并用 STUDY_OS_EDGE 指定 Edge 可执行文件。测试环境的默认浏览器路径见脚本。测试库须预先应用迁移。

| 项目 | 本地结果 |
| --- | --- |
| API 和 Web 类型检查、Vite 生产构建 | 通过 |
| 积分 | 0–15 正确数的纯函数边界通过。真实请求 15、12、11、8、7、0 题答对分别得到 15、12、5.5、4、0、0 SP。第 14 题不结算，重复提交和并发提交仅结算一次 |
| 书柜 | 默认分类、自建分类、跨账户隔离、非法格式拦截、版本冲突、同一请求重试、移动、正文搜索、删除及恢复通过 |
| 小鱼 | 余额不足、伪造价格、并发购买、重复喂食、装饰归属、偏好、余额和流水核对通过 |
| 浏览器 | 书柜创建、中文输入、断网编辑、重连、刷新、积分练习恢复、结算、购买、喂食、休息、游动、关闭动画及首页入口通过 |
| 手机 | 390 × 844 视口下书柜、编辑器、积分、小鱼、首页未出现页面级横向溢出 |

本地 API 进程峰值工作集约 121 MiB。最近 240 条请求日志的第 95 百分位约 39 毫秒。该数据包含本地测试请求，未进行生产负载测试。实际生产服务器持续负载、长期稳定性、真机输入法及完整历史功能回归待验收。
