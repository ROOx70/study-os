import {
  Coins,
  BookMarked,
  Fish,
  BarChart3,
  BookOpen,
  CalendarDays,
  ChartCandlestick,
  FileCheck2,
  Home,
  Library,
  ListChecks,
  NotebookPen,
  Settings,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  to: string;
  icon: LucideIcon;
  caption: string;
  keywords?: string;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

export const navGroups: NavGroup[] = [
  {
    label: "今天",
    items: [{ label: "学习首页", to: "/app", icon: Home, caption: "回到今天", keywords: "home 首页 今日" }],
  },
  {
    label: "学习",
    items: [
      { label: "积分中心", to: "/app/points", icon: Coins, caption: "余额与积分练习" },
      { label: "我的笔记书柜", to: "/app/library", icon: BookMarked, caption: "笔记本与搜索" },
      { label: "我的电子小鱼", to: "/app/fish", icon: Fish, caption: "喂食、装饰与背包" },
      { label: "我的科目", to: "/app/subjects", icon: BookOpen, caption: "科目、章节与知识点", keywords: "科目 章节 知识点" },
      { label: "在线题库", to: "/app/questions", icon: Library, caption: "管理并导入自己的题库", keywords: "题 题库 导入 导出" },
      { label: "在线刷题", to: "/app/practice", icon: ListChecks, caption: "专注练习与即时反馈", keywords: "刷题 练习 做题" },
      { label: "模拟考试", to: "/app/exams", icon: FileCheck2, caption: "组卷、作答与成绩报告", keywords: "考试 组卷 成绩" },
      { label: "错题本", to: "/app/wrong-book", icon: NotebookPen, caption: "回看错误，安排复习", keywords: "错题 复习" },
      { label: "学习计划", to: "/app/plan", icon: CalendarDays, caption: "日计划与周目标", keywords: "计划 任务 日历" },
      { label: "学习统计", to: "/app/stats", icon: BarChart3, caption: "从真实记录看懂进度", keywords: "数据 统计 图表 分析" },
    ],
  },
  {
    label: "智能",
    items: [
      { label: "AI 助手", to: "/app/ai", icon: Sparkles, caption: "多模型对话与学习分析", keywords: "聊天 对话 模型 联网" },
      { label: "财经分析", to: "/app/finance", icon: ChartCandlestick, caption: "行情、财报与风险信息", keywords: "股票 财经 行情" },
    ],
  },
  {
    label: "账户",
    items: [
      { label: "个人资料", to: "/app/profile", icon: UserRound, caption: "头像、目标与考试信息", keywords: "头像 昵称 资料 目标" },
      { label: "系统设置", to: "/app/settings", icon: Settings, caption: "外观、反馈、AI 与数据", keywords: "设置 外观 主题 字体 密度" },
    ],
  },
];

export const primaryNav = navGroups.flatMap((group) => group.items);

export const mobileTabItems: NavItem[] = [
  { label: "首页", to: "/app", icon: Home, caption: "学习首页" },
  { label: "刷题", to: "/app/practice", icon: ListChecks, caption: "在线刷题" },
  { label: "计划", to: "/app/plan", icon: CalendarDays, caption: "学习计划" },
  { label: "AI", to: "/app/ai", icon: Sparkles, caption: "AI 助手" },
];

export type UpcomingMeta = {
  title: string;
  kicker: string;
  phase: number;
  phaseLabel: string;
  description: string;
  bullets: string[];
};

export const upcomingModules: Record<string, UpcomingMeta> = {
  subjects: {
    title: "我的科目",
    kicker: "SUBJECTS & KNOWLEDGE",
    phase: 4,
    phaseLabel: "第四阶段接入",
    description: "把学习内容整理成一棵可以生长的树：科目、章节与知识点彼此关联，练习记录回到对应的位置。",
    bullets: ["四个初始科目与自定义科目", "多级章节目录与知识点笔记", "掌握状态、关联题目与历史练习"],
  },
  questions: {
    title: "在线题库",
    kicker: "QUESTION LIBRARY",
    phase: 4,
    phaseLabel: "第四阶段接入",
    description: "你的题库由你定义。自主添加或导入题目，让每一道题都归属于正确的科目、章节与知识点。",
    bullets: ["单选、多选、判断、填空与简答", "XLSX、CSV、JSON 预览式导入", "筛选、批量编辑、归档与导出"],
  },
  practice: {
    title: "在线刷题",
    kicker: "FOCUSED PRACTICE",
    phase: 4,
    phaseLabel: "第四阶段接入",
    description: "留出一块不被打扰的地方，认真读完一道题。提交之后，答案、解析和恰当的学习反馈会一起出现。",
    bullets: ["顺序、随机、章节与知识点练习", "服务端判分与可配置的学习反馈", "错题自动收集与间隔复习"],
  },
  exams: {
    title: "模拟考试",
    kicker: "MOCK EXAMINATIONS",
    phase: 4,
    phaseLabel: "第四阶段接入",
    description: "按自己的节奏组一份卷子，用服务端倒计时、自动保存和清晰报告，把练习变成一次可回看的检验。",
    bullets: ["自动组卷与手动选题", "答案卡、自动保存与断网恢复", "客观题自动判分与简答题人工评分"],
  },
  "wrong-book": {
    title: "错题本",
    kicker: "LEARN FROM MISSES",
    phase: 4,
    phaseLabel: "第四阶段接入",
    description: "错误不是被惩罚的痕迹，而是一条复习线索。错误历史、间隔安排与个人笔记会在这里汇合。",
    bullets: ["按科目、章节与知识点回看", "错误次数、历史答案与个人笔记", "经过多次复习才进入已掌握"],
  },
  plan: {
    title: "学习计划",
    kicker: "PLAN WITH INTENT",
    phase: 5,
    phaseLabel: "第五阶段接入",
    description: "把目标拆成今天能完成的一页。你决定任务和节奏，系统只负责清晰地记录与提醒。",
    bullets: ["日计划、周目标与自定义任务", "优先级、预计与实际学习时长", "延期历史与 AI 提案确认写入"],
  },
  stats: {
    title: "学习统计",
    kicker: "EVIDENCE OF PROGRESS",
    phase: 5,
    phaseLabel: "第五阶段接入",
    description: "只从真实的练习、考试与学习记录出发。看到趋势，也看到每个结论背后的样本量。",
    bullets: ["学习时长、正确率与成绩趋势", "错题变化、计划完成率与连续天数", "带样本量提示的薄弱知识点分析"],
  },
  ai: {
    title: "AI 工作空间",
    kicker: "THINK WITH AI",
    phase: 6,
    phaseLabel: "第六阶段已接入",
    description: "接入自己的模型服务，在清晰的对话和来源里分析问题。AI 的建议需要你的确认，才会进入学习计划。",
    bullets: ["DeepSeek、OpenAI 与兼容服务", "流式对话、搜索引用与工具调用", "授权的学习数据分析与计划提案"],
  },
  finance: {
    title: "财经分析",
    kicker: "NOT ENABLED",
    phase: 6,
    phaseLabel: "暂不启用",
    description: "按你的决定，阶段 06 不实现财经分析：不连接行情、财报或交易服务，也不会显示虚假的行情数据。",
    bullets: ["不接入任何实时行情或财经数据", "此页面仅保留为未启用说明", "以后需要时可单独评估"],
  },
};

export type SettingsMeta = {
  label: string;
  caption: string;
  phase?: number;
  phaseLabel?: string;
  title?: string;
  description?: string;
  bullets?: string[];
  kicker?: string;
};

export const settingsSections: Record<string, SettingsMeta> = {
  appearance: {
    label: "外观",
    caption: "主题、字号与密度",
    title: "外观",
    kicker: "APPEARANCE",
    description: "让这个空间适合你的阅读习惯。外观设置会即时生效，并安全保存到你的 STUDY OS 账户。",
  },
  learning: {
    label: "学习偏好",
    caption: "默认科目与每日目标",
    title: "学习偏好",
    kicker: "LEARNING PREFERENCES",
    description: "设定默认的起点和每天想投入的时间。偏好会保存到账户，登录其他设备时也会跟随你。",
  },
  feedback: {
    label: "学习反馈",
    caption: "音效、动画与触觉回馈",
    title: "学习反馈",
    kicker: "LEARNING FEEDBACK",
    description: "决定答对、答错与连击时的声音、视觉庆祝和触感回馈。所有偏好都会保存到你的账户，并尊重系统的“减少动态效果”设置。",
    bullets: ["正确、错误与连对奖励音效", "烟花、Emoji 与可调动画强度", "设备能力检测与考试模式自动静默"],
  },
  ai: {
    label: "AI 与联网",
    caption: "浏览器本地模型 API 与搜索",
    title: "AI 与联网",
    kicker: "AI CONNECTIONS",
    description: "在浏览器里填写自己的模型服务商、接口地址、模型 ID 与 API Key。密钥只保存在当前浏览器，不写入数据库；联网搜索仍由服务端配置。",
    bullets: ["支持 OpenAI 兼容协议与 Anthropic 协议", "密钥仅保存在当前浏览器，随请求在内存中转发", "服务端模型与浏览器本地模型可同时使用"],
  },
  data: {
    label: "数据管理",
    caption: "备份、恢复与导出",
    phase: 7,
    phaseLabel: "部署与数据阶段接入",
    title: "数据管理",
    kicker: "YOUR DATA",
    description: "数据备份、恢复和导出会基于真实账户数据实现，不包含 API Key 等机密凭据。",
    bullets: ["账户数据导出与版本校验", "恢复前安全快照与事务恢复", "定时数据库备份与恢复演练"],
  },
  account: {
    label: "账户与安全",
    caption: "昵称、密码与登录会话",
    title: "账户与安全",
    kicker: "ACCOUNT & SECURITY",
    description: "查看当前账户的登录会话，修改密码，或在离开时退出所有设备。",
  },
};

export const settingsOrder = ["appearance", "learning", "feedback", "ai", "data", "account"] as const;

export function getPageChrome(pathname: string, search = "") {
  if (pathname === "/app") return { title: "学习首页", eyebrow: "TODAY" };
  if (pathname === "/app/profile") return { title: "个人资料", eyebrow: "PROFILE" };
  if (pathname.startsWith("/app/settings")) {
    const section = pathname.split("/")[3] ?? new URLSearchParams(search).get("section") ?? "appearance";
    const meta = settingsSections[section] ?? settingsSections.appearance;
    return { title: meta?.label === "外观" ? "系统设置" : `系统设置 / ${meta?.label ?? "外观"}`, eyebrow: "SETTINGS" };
  }
  const item = primaryNav.find((nav) => nav.to !== "/app" && pathname.startsWith(nav.to));
  if (item) {
    const key = item.to.split("/").pop() ?? "";
    const meta = upcomingModules[key];
    return { title: meta?.title ?? item.label, eyebrow: meta?.kicker ?? item.label };
  }
  return { title: "STUDY OS", eyebrow: "WORKSPACE" };
}
