import type { Question, SubjectListItem } from "./content-api";
import type { StatsOverview } from "./stats-api";
import type { FishState } from "./fish-api";
import type { Book, Note } from "./library-api";
import { ApiError } from "./api";
import { guestAccount } from "./guest";

const now = new Date().toISOString();
const day = (offset: number) => new Date(Date.now() + (offset * 24 + 8) * 3600000).toISOString().slice(0, 10);
const topics = [
  { id: "00000000-0000-4000-8000-000000000001", name: "数学", color: "pine", icon: "sigma", chapter: "函数与方程", point: "一元二次方程" },
  { id: "00000000-0000-4000-8000-000000000002", name: "计算机", color: "slate", icon: "monitor", chapter: "网络基础", point: "网络协议" },
  { id: "00000000-0000-4000-8000-000000000003", name: "英语", color: "ochre", icon: "languages", chapter: "常用表达", point: "动词时态" },
];
const emptyStats = { answered: 0, correct: 0, accuracy: null, wrongCount: 0 };

function question(subjectId: string, id: string, stem: string, options: string[], answer: string, explanation: string): Question {
  const topic = topics.find(item => item.id === subjectId)!;
  return {
    id, type: "single_choice", stem, explanation, difficulty: 2, source: "游客示例", status: "active",
    subject: topic, chapter: { id: topic.id.replace("8000", "8001"), name: topic.chapter },
    knowledgePoints: [{ id: topic.id.replace("8000", "8002"), name: topic.point }], tags: [],
    options: options.map((content, i) => ({ key: "ABCD"[i]!, content })),
    correctKeys: [answer], acceptedAnswers: [], referenceAnswer: "", rubric: "", createdAt: now, updatedAt: now,
  };
}

export const guestQuestions = [
  question("00000000-0000-4000-8000-000000000001", "roots", "方程 x² − 5x + 6 = 0 的两个根是什么？", ["1 和 6", "2 和 3", "−2 和 −3", "1 和 5"], "B", "把左边分解为 (x − 2)(x − 3)，两个因式分别为零时得到 x = 2 或 x = 3。"),
  question("00000000-0000-4000-8000-000000000001", "sum", "方程 x² − 7x + 10 = 0 的两根之和是多少？", ["2", "5", "7", "10"], "C", "由韦达定理，两根之和为 −b/a = 7。"),
  question("00000000-0000-4000-8000-000000000002", "dns", "浏览器将域名解析为 IP 地址时，通常使用哪种服务？", ["DNS", "SMTP", "FTP", "SSH"], "A", "DNS 负责把域名解析为对应的记录，例如 IPv4 地址。"),
  question("00000000-0000-4000-8000-000000000002", "tcp", "哪种协议提供可靠、有序的字节流？", ["UDP", "IP", "ARP", "TCP"], "D", "TCP 通过序列号、确认和重传机制保证可靠传输。"),
  question("00000000-0000-4000-8000-000000000003", "past", "She ___ to the library yesterday.", ["go", "goes", "went", "going"], "C", "yesterday 表示过去的时间，动词 go 使用过去式 went。"),
  question("00000000-0000-4000-8000-000000000003", "present", "He ___ English every morning.", ["studies", "study", "studied", "studying"], "A", "every morning 表示习惯，第三人称单数主语搭配 studies。"),
];

const subjects = topics.map((topic, position) => ({
  ...topic, position, description: "游客示例 · " + topic.chapter,
  counts: { chapters: 1, knowledgePoints: 1, questions: 2 }, stats: emptyStats,
} satisfies SubjectListItem));
const category = { id: "guest-category", name: "计算机" };
const book: Book = {
  id: "guest-book", title: "网络基础", description: "从浏览器访问网页的过程理解网络协议。",
  category, categoryId: category.id, style: "classic", color: "#31594d", createdAt: now, updatedAt: now, _count: { notes: 1 },
};
const note: Note = {
  id: "guest-note", title: "域名是怎样找到服务器的？", notebookId: book.id, lastSaveId: null, version: 1,
  body: [
    { tag: "h2", children: ["第一次访问网页"] },
    { tag: "p", children: ["浏览器先通过 DNS 查询域名对应的地址，再与服务器建立连接。"] },
    { tag: "blockquote", children: ["记住：域名方便人阅读，IP 地址用来定位网络中的主机。"] },
  ],
};
const fish: FishState = {
  fish: { name: "小澄", animation: true, sound: false, environment: "pond", feeds: 0 },
  balance: 0, inventory: {}, equipment: {},
  items: [
    { id: "flakes", name: "普通鱼食", price: 2, slot: "food", preview: "· ·", description: "一小撮薄片，轻轻漂在水面。" },
    { id: "crown", name: "小皇冠", price: 12, slot: "head", preview: "♕", description: "戴在头顶的金色皇冠。" },
    { id: "mint", name: "薄荷绿", price: 6, slot: "color", preview: "●", description: "清凉的绿色鱼身。" },
    { id: "grass", name: "水草", price: 6, slot: "plant", preview: "♧", description: "一丛小水草。" },
  ],
};

function stats(days: number): StatsOverview {
  return {
    generatedAt: now, timezone: "Asia/Shanghai", days,
    summary: {
      totalStudySeconds: 0, todayStudySeconds: 0, weekStudySeconds: 0, practiceTotal: 0, practiceCorrect: 0,
      accuracy: null, todayPracticeCount: 0, todayAccuracy: null, examSubmitted: 0, gradedExamCount: 0,
      averageExamPercent: null, dailyGoalMinutes: 0, wrongCount: 0, dueWrongCount: 0, masteredWrongCount: 0, streakDays: 0,
    },
    daily: Array.from({ length: days }, (_, i) => ({ date: day(i - days + 1), studySeconds: 0, practiceCount: 0, examCount: 0 })),
    subjects: subjects.map(s => ({ ...s, questionCount: 2, studySeconds: 0, practiceCount: 0, correctCount: 0, accuracy: null, wrongCount: 0 })),
    questionTypes: [],
  };
}

// Guest data is local to the browser bundle. Never fall through to a private endpoint.
export function guestData(pathname: string): unknown {
  const { pathname: path, searchParams: params } = new URL(pathname, "https://guest.invalid");
  const id = path.split("/").pop();
  if (path === "/me") return { account: guestAccount };
  if (path === "/subjects") return { subjects };
  if (path.startsWith("/subjects/")) {
    const subject = subjects.find(item => item.id === id);
    if (subject) return {
      subject, stats: { ...emptyStats, questions: 2 },
      chapters: [{ id: subject.id.replace("8000", "8001"), name: subject.chapter, parentId: null, position: 0, questionCount: 2, children: [] }],
      knowledgePoints: [{ id: subject.id.replace("8000", "8002"), name: subject.point, subjectId: id, chapterId: subject.id.replace("8000", "8001"),
        description: subject.description, notes: "", mastery: "not_started", difficulty: 2, questionCount: 2,
        stats: { attempts: 0, correct: 0, accuracy: null } }],
    };
  }
  if (path === "/questions") {
    const search = params.get("search")?.toLowerCase() ?? "";
    const questions = guestQuestions.filter(q => q.stem.toLowerCase().includes(search) &&
      (!params.has("subjectId") || q.subject.id === params.get("subjectId")) &&
      (!params.has("chapterId") || q.chapter?.id === params.get("chapterId")) &&
      (!params.has("type") || q.type === params.get("type")) &&
      (!params.has("difficulty") || String(q.difficulty) === params.get("difficulty")));
    const pageSize = Number(params.get("pageSize")) || 20;
    const page = Number(params.get("page")) || 1;
    return { questions: questions.slice((page - 1) * pageSize, page * pageSize), total: questions.length, page, pageSize };
  }
  if (path.startsWith("/questions/")) {
    const found = guestQuestions.find(q => q.id === id);
    if (found) return { question: found };
  }
  if (path === "/plans") return { plans: [{ id: "guest-plan", title: "网络基础复习", description: "先掌握协议用途，再做题巩固。",
    status: "active", startDate: day(0), endDate: day(6), taskCount: 1, completedTaskCount: 0 }] };
  if (path === "/tasks") {
    const task = { id: "guest-task", title: "复习 DNS 与 TCP", description: "试着用自己的话解释两者的作用。",
    dueDate: day(0), plannedMinutes: 20, priority: "medium", status: "todo", completedAt: null,
    subject: subjects[1], plan: { id: "guest-plan", title: "网络基础复习" }, createdAt: now };
    const matches = (!params.get("from") || task.dueDate >= params.get("from")!) &&
      (!params.get("to") || task.dueDate <= params.get("to")!) &&
      (!params.get("status") || task.status === params.get("status")) &&
      (!params.get("subjectId") || task.subject?.id === params.get("subjectId")) &&
      (!params.get("planId") || task.plan.id === params.get("planId"));
    return { tasks: matches ? [task] : [] };
  }
  if (path === "/timer") return { active: null, serverNow: now };
  if (path === "/study-records") return { records: [] };
  if (path === "/practice/sessions" || path === "/exams/sessions") return { sessions: [] };
  if (path === "/wrong-book") return { entries: [] };
  if (path === "/exams/papers") return { papers: [{ id: "guest-paper", title: "基础知识小测", description: "游客示例试卷",
    durationMinutes: 10, totalScore: 60, assemblyMode: "manual", questionCount: 6, sessionCount: 0, createdAt: now }] };
  if (path === "/stats/overview") return stats(Math.min(90, Math.max(1, Number(params.get("days")) || 7)));
  if (path === "/stats/review-suggestions") return { generatedAt: now, suggestions: [] };
  if (path === "/points") return { balance: 0, earned: 0, spent: 0, active: null };
  if (path === "/points/transactions") return { rows: [], next: null };
  if (path === "/fish") return fish;
  if (path === "/library/categories") return [category];
  if (path === "/library/notebooks") return { items: params.get("trash") === "1" ? [] : [book], more: false };
  if (path === "/library/notebooks/" + book.id) return book;
  if (path === "/library/notes/" + note.id) return note;
  if (path === "/library/notes") {
    const search = params.get("q") ?? "";
    const { body, ...summary } = note;
    const match = (!params.has("notebookId") || params.get("notebookId") === book.id) &&
      (!params.has("categoryId") || params.get("categoryId") === category.id) &&
      (!search || note.title.includes(search) || JSON.stringify(body).includes(search));
    return { items: match && params.get("trash") !== "1" ? [{ ...summary, notebook: book, updatedAt: now }] : [], more: false };
  }
  if (path === "/auth/sessions") return { sessions: [] };
  if (path === "/ai/capabilities") return { available: false, models: [], search: { available: false, provider: null }, learningAnalysisAvailable: false };
  if (path === "/ai/conversations") return { conversations: [] };
  throw new ApiError(404, "GUEST_SAMPLE_NOT_FOUND", "游客模式下没有这项记录。");
}
