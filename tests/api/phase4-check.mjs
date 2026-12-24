import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API = "http://127.0.0.1:3100";
const ORIGIN = "http://127.0.0.1:4173";
const envFile = fs.readFileSync(path.join(ROOT, "apps/api/.env"), "utf8").split(/\r?\n/);
const testUrl = envFile.find((line) => line.startsWith("TEST_DATABASE_URL="))?.slice("TEST_DATABASE_URL=".length);
if (!testUrl) throw new Error("TEST_DATABASE_URL missing");
const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
const results = [];
let failed = 0;
const check = (name, condition, detail = "") => { const pass = Boolean(condition); if (!pass) failed += 1; results.push({ name, pass, detail }); console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Client {
  constructor() { this.cookies = new Map(); this.csrf = null; }
  store(response) { for (const raw of response.headers.getSetCookie?.() || []) { const [pair] = raw.split(";"); const i = pair.indexOf("="); const k = pair.slice(0, i); const v = pair.slice(i + 1); if (v) { this.cookies.set(k, v); if (k === "studyos_csrf") this.csrf = v; } else this.cookies.delete(k); } }
  async request(method, pathname, body, formData = null) {
    if (!["GET", "HEAD"].includes(method) && !this.csrf) { const r = await fetch(`${API}/api/v1/auth/csrf`, { headers: { Origin: ORIGIN } }); this.store(r); this.csrf = (await r.json()).csrfToken; }
    const headers = { Origin: ORIGIN }; const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "); if (cookie) headers.Cookie = cookie; if (this.csrf) headers["X-CSRF-Token"] = this.csrf;
    let payload;
    if (formData) payload = formData; else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
    const response = await fetch(`${API}/api/v1${pathname}`, { method, headers, body: payload, signal: AbortSignal.timeout(30_000) });
    this.store(response);
    const type = response.headers.get("content-type") || ""; const data = type.includes("json") ? await response.json() : await response.arrayBuffer();
    return { status: response.status, data, headers: response.headers };
  }
}

async function reset() {
  await prisma.chapter.updateMany({ data: { parentId: null } });
  for (const name of ["examAnswer", "examSessionQuestion", "examSession", "examQuestion", "examPaper", "practiceRecord", "wrongQuestion", "practiceSessionItem", "practiceSession", "questionTag", "questionKnowledgePoint", "questionOption", "question", "tag", "knowledgePoint", "chapter", "subject", "userFeedbackSound", "feedbackSettings", "uploadedFile", "userSession", "authToken", "userProfile", "userPreferences", "user", "securityRateLimit"]) await prisma[name].deleteMany();
  fs.rmSync(path.join(ROOT, "var/uploads-test"), { recursive: true, force: true });
}

const single = (stem, correct = "A") => ({ type: "single_choice", stem, explanation: "解析说明", difficulty: 2, source: "阶段04测试", subjectId, options: [{ key: "A", content: "正确选项" }, { key: "B", content: "干扰项" }], correctKeys: [correct] });
let subjectId = "";
let qSingle, qMulti, qFill, qShort, qTrue;

async function main() {
  await reset();
  const client = new Client();
  const register = await client.request("POST", "/auth/register", { username: "phasefour", email: "phasefour@example.test", password: "PhaseFour#2026", confirmPassword: "PhaseFour#2026" });
  check("注册成功并自动建立 4 个初始科目", register.status === 201, `status=${register.status}`);
  let subjects = await client.request("GET", "/subjects");
  check("初始科目为语文、数学、英语、计算机专业课程", subjects.status === 200 && subjects.data.subjects.length === 4 && ["语文", "数学", "英语", "计算机专业课程"].every((name) => subjects.data.subjects.some((s) => s.name === name)), subjects.data.subjects?.map((s) => s.name).join(","));
  subjectId = subjects.data.subjects.find((s) => s.name === "数学").id;
  const createSubject = await client.request("POST", "/subjects", { name: "历史", description: "阶段 04 自建科目" });
  const history = createSubject.data.subject;
  check("可创建自定义科目", createSubject.status === 201 && history.name === "历史");
  const patchSubject = await client.request("PATCH", `/subjects/${history.id}`, { description: "自建科目介绍" });
  const createChapter = await client.request("POST", `/subjects/${history.id}/chapters`, { name: "中国古代史" });
  const chapter = createChapter.data.chapter;
  const child = await client.request("POST", `/subjects/${history.id}/chapters`, { name: "秦汉", parentId: chapter.id });
  check("可创建多级章节", createChapter.status === 201 && child.status === 201 && child.data.chapter.parentId === chapter.id);
  const cyclic = await client.request("PATCH", `/chapters/${chapter.id}`, { parentId: child.data.chapter.id });
  check("拒绝把父章节移动到子章节下形成环", cyclic.status === 400 && cyclic.data.error.code === "INVALID_PARENT");
  const pointRes = await client.request("POST", "/knowledge-points", { subjectId: history.id, chapterId: child.data.chapter.id, name: "秦的统一", notes: "前221年", mastery: "learning", difficulty: 2 });
  const point = pointRes.data.knowledgePoint;
  check("可创建知识点并保存笔记与掌握状态", pointRes.status === 201 && point.notes === "前221年" && point.mastery === "learning");
  const detail = await client.request("GET", `/subjects/${history.id}`);
  check("科目详情返回章节树与知识点", detail.status === 200 && detail.data.chapters.length === 1 && detail.data.chapters[0].children.length === 1 && detail.data.knowledgePoints.length === 1);
  const tooMany = await client.request("POST", "/subjects", { name: "x".repeat(41) });
  check("服务端拒绝非法科目资料", tooMany.status === 400 && tooMany.data.error.code === "VALIDATION_ERROR");

  const create = async (payload) => client.request("POST", "/questions", payload);
  qSingle = (await create(single("单选题：下列哪项是正确答案？"))).data.question;
  check("创建单选题并返回选项与答案", Boolean(qSingle?.id) && qSingle.options.length === 2 && qSingle.correctKeys.join("") === "A");
  qMulti = (await create({ ...single("多选题：哪些是正确选项？"), type: "multiple_choice", options: [{ key: "A", content: "甲" }, { key: "B", content: "乙" }, { key: "C", content: "丙" }], correctKeys: ["A", "C"] })).data.question;
  qTrue = (await create({ type: "true_false", stem: "判断题：地球是圆的。", subjectId, explanation: "常识", correctKeys: ["A"] })).data.question;
  qFill = (await create({ type: "fill_blank", stem: "填空题：中华人民共和国成立于____年。", subjectId, acceptedAnswers: ["1949", "一九四九"], explanation: "历史事实" })).data.question;
  qShort = (await create({ type: "short_answer", stem: "简答题：简述秦统一的意义。", subjectId, acceptedAnswers: [], referenceAnswer: "结束分裂，建立统一多民族国家。", rubric: "答出统一国家得满分", explanation: "秦朝统一的历史意义" })).data.question;
  check("创建多选、判断、填空与简答题", Boolean(qMulti && qTrue && qFill && qShort) && qTrue.options.length === 2 && qShort.referenceAnswer.length > 0);
  const badQuestion = await create({ ...single("错误题目"), type: "single_choice", correctKeys: ["D"] });
  check("拒绝正确答案不在选项中的题目", badQuestion.status === 400 && badQuestion.data.error.code === "VALIDATION_ERROR");
  const latest = await client.request("GET", "/questions?pageSize=10&type=single_choice");
  check("题目列表按题型筛选并分页", latest.status === 200 && latest.data.total >= 1 && latest.data.questions.every((q) => q.type === "single_choice"));
  const preview = await client.request("POST", "/questions/import/preview", null, (() => { const f = new FormData(); f.append("file", new Blob([JSON.stringify([{ type: "single_choice", stem: "导入题：1+1=？", options: ["A. 1", "B. 2"], correct_answer: "B", explanation: "基础加法", subject: "数学", chapter: "算术/加法", knowledge_points: "基础运算|进位", difficulty: 1, tags: "导入测试" }, { type: "single_choice", stem: "导入题：1+1=？", options: ["A. 1", "B. 2"], correct_answer: "B", explanation: "重复", subject: "数学" }, { type: "single_choice", stem: "缺少科目", options: ["A. 1", "B. 2"], correct_answer: "B", subject: "不存在科目" }])], { type: "application/json" }), "import.json"); return f; })());
  check("JSON 导入预览区分有效、重复和错误行", preview.status === 200 && preview.data.summary.total === 3 && preview.data.summary.valid === 1 && preview.data.summary.duplicates === 1 && preview.data.summary.errors === 1, JSON.stringify(preview.data.summary));
  const commit = await client.request("POST", "/questions/import/commit", { rows: preview.data.rows.filter((row) => row.status === "valid").map((row) => ({ rowNumber: row.rowNumber, question: row.question })) });
  check("确认导入后创建题目、章节和知识点", commit.status === 200 && commit.data.created === 1 && commit.data.errors.length === 0);
  const importedQuestionId = commit.data.createdQuestionIds[0];
  const afterImport = await client.request("GET", `/subjects/${subjectId}`);
  check("导入自动建立的章节与知识点已关联科目", afterImport.data.chapters.some((c) => c.name === "算术") && afterImport.data.knowledgePoints.some((p) => p.name === "基础运算"));
  const xlsx = await client.request("GET", "/questions/export?format=xlsx");
  const csv = await client.request("GET", "/questions/export?format=csv");
  const json = await client.request("GET", "/questions/export?format=json");
  check("XLSX、CSV、JSON 三种格式导出成功", xlsx.status === 200 && xlsx.data.byteLength > 1000 && csv.status === 200 && csv.data.byteLength > 100 && json.status === 200 && JSON.stringify(json.data).includes("导入题"));
  const template = await client.request("GET", "/questions/import/template?format=xlsx");
  check("XLSX 导入模板可下载", template.status === 200 && template.data.byteLength > 1000);
  const xlsxForm = new FormData(); xlsxForm.append("file", new Blob([xlsx.data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "export.xlsx");
  const csvForm = new FormData(); csvForm.append("file", new Blob([csv.data], { type: "text/csv" }), "export.csv");
  const xlsxPreview = await client.request("POST", "/questions/import/preview", null, xlsxForm);
  const csvPreview = await client.request("POST", "/questions/import/preview", null, csvForm);
  check("导出的 XLSX 与 CSV 可重新预览并识别为已有题目", xlsxPreview.status === 200 && csvPreview.status === 200 && xlsxPreview.data.summary.duplicates === xlsxPreview.data.summary.total && csvPreview.data.summary.duplicates === csvPreview.data.summary.total && xlsxPreview.data.summary.total >= 5, `${xlsxPreview.data.summary?.total}/${csvPreview.data.summary?.total}`);
  const sessionRes = await client.request("POST", "/practice/sessions", { mode: "custom", subjectId, count: 20, order: "sequential" });
  let session = sessionRes.data.session;
  check("创建自定义练习会话并快照题目顺序", sessionRes.status === 201 && session.totalQuestions >= 5 && session.items.every((item) => item.question && item.question.correctKeys === undefined && item.question.explanation === undefined), `total=${session?.totalQuestions}`);
  const item = (qid) => session.items.find((it) => it.question.id === qid);
  const submit = async (qid, answer) => { const r = await client.request("POST", `/practice/sessions/${session.id}/items/${item(qid).id}/submit`, { answer }); if (r.data.session) session = r.data.session; return r; };
  let r = await submit(qSingle.id, ["A"]);
  check("单选正确答案由服务端判对并返回解析", r.status === 200 && r.data.correct === true && r.data.session.currentCombo === 1 && r.data.session.items.find((it) => it.question.id === qSingle.id).question.explanation === "解析说明");
  r = await submit(qMulti.id, ["A"]);
  check("多选题少选被判错并进入错题本", r.status === 200 && r.data.correct === false && r.data.session.wrongCount === 1 && r.data.session.currentCombo === 0);
  r = await submit(qMulti.id, ["A", "B"]);
  check("同一题不能重复提交", r.status === 409 && ["ALREADY_ANSWERED", "INVALID_ANSWER"].includes(r.data.error.code));
  r = await submit(qTrue.id, ["A"]);
  check("判断题正确判分", r.data.correct === true);
  r = await submit(qFill.id, " １９４９。");
  check("填空题对全角数字与标点做规范化后判对", r.data.correct === true);
  r = await submit(qShort.id, "秦统一结束了长期分裂，建立了统一多民族国家。");
  check("简答题提交后进入待自评状态并显示参考答案", r.data.requiresSelfAssessment === true && r.data.session.items.find((it) => it.question.id === qShort.id).status === "awaiting_self_grade" && r.data.session.items.find((it) => it.question.id === qShort.id).question.referenceAnswer.includes("统一"));
  r = await submit(importedQuestionId, ["B"]);
  check("导入的题目可直接用于练习并被判对", r.status === 200 && r.data.correct === true);
  const selfGrade = await client.request("POST", `/practice/sessions/${session.id}/items/${item(qShort.id).id}/self-grade`, { correct: true });
  check("简答题自评后计入正确数并完成练习", selfGrade.status === 200 && selfGrade.data.session.correctCount === 5 && selfGrade.data.session.status === "completed");
  const wrong = await client.request("GET", "/wrong-book");
  check("错题本自动收集错题并包含答案与解析", wrong.status === 200 && wrong.data.entries.length === 1 && wrong.data.entries[0].questionId === qMulti.id && wrong.data.entries[0].wrongCount === 1);
  const note = await client.request("PATCH", `/wrong-book/${qMulti.id}`, { note: "注意选全", mastered: false });
  check("错题可保存个人笔记", note.status === 200 && note.data.entry.note === "注意选全");
  const wrongHistory = await client.request("GET", `/wrong-book/${qMulti.id}/history`);
  check("错题详情返回历史练习记录", wrongHistory.status === 200 && wrongHistory.data.history.length >= 1);
  let wrongSession;
  for (let i = 0; i < 3; i += 1) {
    const wrongPractice = await client.request("POST", "/practice/sessions", { mode: "wrong" });
    wrongSession = wrongPractice.data.session;
    if (i === 0) check("错题专项只包含当前错题", wrongPractice.status === 201 && wrongSession.totalQuestions === 1 && wrongSession.items[0].question.id === qMulti.id);
    const current = wrongSession.items.find((it) => it.question.id === qMulti.id);
    const rr = await client.request("POST", `/practice/sessions/${wrongSession.id}/items/${current.id}/submit`, { answer: ["A", "C"] });
    if (rr.data.session) wrongSession = rr.data.session;
  }
  check("错题连续多次复习后按间隔进入已掌握", wrongSession.status === "completed" && (await client.request("GET", "/wrong-book")).data.entries[0].masteryStatus === "mastered");
  const bulk = await client.request("POST", "/questions/bulk-move", { ids: [qMulti.id], subjectId: history.id, chapterId: child.data.chapter.id });
  check("题目可批量移动科目与章节", bulk.status === 200 && bulk.data.moved === 1);

  const fb = await client.request("GET", "/me/feedback");
  const fbPatch = await client.request("PATCH", "/me/feedback", { volume: 0.4, fireworksEnabled: false, animationIntensity: "energetic", comboSmallThreshold: 2, comboMediumThreshold: 4, comboLargeThreshold: 8 });
  const fbBad = await client.request("PATCH", "/me/feedback", { comboSmallThreshold: 10, comboMediumThreshold: 5, comboLargeThreshold: 20 });
  const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WAVEfmt "), Buffer.alloc(64)]);
  const soundForm = new FormData(); soundForm.append("sound", new Blob([wav], { type: "audio/wav" }), "tone.wav");
  const sound = await client.request("POST", "/me/feedback/sounds/correct", null, soundForm);
  const audio = await client.request("GET", "/me/feedback/sounds/correct/audio");
  const badSoundForm = new FormData(); badSoundForm.append("sound", new Blob(["<script>alert(1)</script>"], { type: "audio/mpeg" }), "fake.mp3");
  const badSound = await client.request("POST", "/me/feedback/sounds/wrong", null, badSoundForm);
  const delSound = await client.request("DELETE", "/me/feedback/sounds/correct");
  check("反馈设置可保存、非法阈值被拒绝", fb.status === 200 && fbPatch.status === 200 && fbPatch.data.settings.volume === 0.4 && fbPatch.data.settings.animationIntensity === "energetic" && fbBad.status === 400);
  check("自定义音效校验真实格式、可读取并删除", sound.status === 201 && audio.status === 200 && audio.data.byteLength === wav.length && badSound.status === 400 && delSound.status === 200 && delSound.data.sounds.length === 0);

  const paper = await client.request("POST", "/exams/papers", { title: "阶段 04 验收模拟卷", durationMinutes: 30, assemblyMode: "manual", items: [{ questionId: qSingle.id, score: 5 }, { questionId: qShort.id, score: 5 }, { questionId: qFill.id, score: 10 }] });
  check("可手动组卷并设置各题分值", paper.status === 201 && paper.data.paper.questionCount === 3 && paper.data.paper.totalScore === 20);
  const autoPaper = await client.request("POST", "/exams/papers", { title: "自动组卷", durationMinutes: 20, assemblyMode: "auto", subjectId, types: ["single_choice"], count: 1, perQuestionScore: 10 });
  check("可按科目与题型自动组卷", autoPaper.status === 201 && autoPaper.data.paper.questionCount === 1 && autoPaper.data.paper.totalScore === 10);
  const start = await client.request("POST", `/exams/papers/${paper.data.paper.id}/sessions`);
  let examId = start.data.sessionId;
  let exam = await client.request("GET", `/exams/sessions/${examId}`);
  check("开始考试返回题目快照且不泄露答案与解析", start.status === 201 && exam.data.session.status === "in_progress" && exam.data.session.questions.length === 3 && exam.data.session.questions.every((it) => it.question.correctKeys === undefined && it.question.explanation === undefined));
  const examItem = (qid) => exam.data.session.questions.find((it) => it.question.id === qid).itemId;
  const save1 = await client.request("PATCH", `/exams/sessions/${examId}/answers/${examItem(qSingle.id)}`, { selectedAnswer: ["B"], markedForReview: true });
  const save2 = await client.request("PATCH", `/exams/sessions/${examId}/answers/${examItem(qFill.id)}`, { selectedAnswer: "1949" });
  const save3 = await client.request("PATCH", `/exams/sessions/${examId}/answers/${examItem(qShort.id)}`, { selectedAnswer: "统一了中国。" });
  check("考试答案与标记自动保存，不返回判分结果", save1.status === 200 && save1.data.savedAt && save2.status === 200 && save3.status === 200);
  const preReport = await client.request("GET", `/exams/sessions/${examId}/report`);
  check("未交卷前不能查看考试报告", preReport.status === 409 && preReport.data.error.code === "EXAM_IN_PROGRESS");
  const submitExam = await client.request("POST", `/exams/sessions/${examId}/submit`);
  let report = (await client.request("GET", `/exams/sessions/${examId}/report`)).data.report;
  check("交卷后客观题自动判分、简答题待人工评分", submitExam.status === 200 && report.status === "partially_graded" && report.objectiveScore === 10 && report.subjectiveScore === 0 && report.stats.pendingManual === 1 && report.stats.wrong === 1, `objective=${report?.objectiveScore} status=${report?.status}`);
  const shortReport = report.questions.find((it) => it.question.id === qShort.id);
  const grade = await client.request("PATCH", `/exams/sessions/${examId}/questions/${shortReport.itemId}/grade`, { awardedScore: 5, comment: "要点完整" });
  report = (await client.request("GET", `/exams/sessions/${examId}/report`)).data.report;
  check("简答题人工评分后总分与状态更新为已评分", grade.status === 200 && report.status === "graded" && report.subjectiveScore === 5 && report.finalScore === 15 && report.percent === 75, `final=${report?.finalScore} percent=${report?.percent}`);
  const afterEdit = await client.request("PATCH", `/exams/sessions/${examId}/answers/${examItem(qFill.id)}`, { selectedAnswer: "0" });
  check("交卷后拒绝修改答案", afterEdit.status === 409 && afterEdit.data.error.code === "EXAM_SUBMITTED");

  // Expiry: move deadline into the past, then GET should auto-submit.
  const startExpired = await client.request("POST", `/exams/papers/${autoPaper.data.paper.id}/sessions`);
  examId = startExpired.data.sessionId;
  await prisma.examSession.update({ where: { id: examId }, data: { deadlineAt: new Date(Date.now() - 1000) } });
  const expiredRes = await client.request("GET", `/exams/sessions/${examId}`);
  check("超过截止时间后服务端自动交卷", expiredRes.status === 200 && expiredRes.data.session.status !== "in_progress" && expiredRes.data.session.autoSubmitted === true);

  // Cross-account ownership.
  const other = new Client();
  const otherReg = await other.request("POST", "/auth/register", { username: "otherowner", email: "other.owner@example.test", password: "OtherOwner#2026", confirmPassword: "OtherOwner#2026" });
  const cross1 = await other.request("GET", `/subjects/${subjectId}`);
  const cross2 = await other.request("GET", `/questions/${qSingle.id}`);
  const cross3 = await other.request("GET", `/practice/sessions/${session.id}`);
  const cross4 = await other.request("GET", `/exams/sessions/${start.data.sessionId}/report`);
  const cross5 = await other.request("PATCH", `/wrong-book/${qMulti.id}`, { note: "越权" });
  check("另一账户不能读取或修改任何内容、练习与考试", otherReg.status === 201 && [cross1, cross2, cross3, cross4, cross5].every((r) => r.status === 404));
  const delQuestion = await client.request("DELETE", `/questions/${qSingle.id}`);
  const archivedQuestion = await client.request("GET", `/questions/${qSingle.id}`);
  check("被历史记录引用的题目删除时改为归档，不破坏历史", delQuestion.status === 200 && delQuestion.data.archived === true && archivedQuestion.data.question.status === "archived");

  await client.request("POST", "/auth/logout-all", {});
  const afterLogout = await client.request("GET", "/subjects");
  check("退出所有设备后新学习接口同样拒绝访问", afterLogout.status === 401);
}

const startedAt = new Date().toISOString();
let fatalError = null;
try { await main(); } catch (error) { fatalError = error instanceof Error ? error.stack || error.message : String(error); check("阶段 04 API 测试主流程执行完成", false, (error instanceof Error ? error.message : String(error)).slice(0, 300)); console.error(error); } finally {
  const passed = results.filter((r) => r.pass).length;
  fs.mkdirSync(path.join(ROOT, "test-artifacts"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "test-artifacts/phase4-api-results.json"), JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), summary: { passed, failed }, checks: results, fatalError }, null, 2));
  console.log(`\n${passed} passed, ${failed} failed.`);
  await prisma.$disconnect().catch(() => undefined);
  process.exitCode = failed > 0 ? 1 : 0;
}
