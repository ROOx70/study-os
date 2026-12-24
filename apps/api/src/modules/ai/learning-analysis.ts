import { computeOverview } from "../planning/stats";

type Insight = { title: string; detail: string; actionPath?: string };

export async function buildLearningAnalysis(userId: string) {
  const overview = await computeOverview(userId, 14);
  const { summary, subjects, questionTypes } = overview;
  const strengths: Insight[] = [];
  const needsAttention: Insight[] = [];
  const studyHabits: Insight[] = [];
  const practiced = subjects.filter((subject) => subject.practiceCount > 0);
  const strongest = [...practiced].filter((subject) => subject.practiceCount >= 2 && subject.accuracy !== null).sort((a, b) => (b.accuracy ?? 0) - (a.accuracy ?? 0))[0];
  const weakest = [...practiced].filter((subject) => subject.practiceCount >= 2 && subject.accuracy !== null && (subject.accuracy ?? 0) < 80).sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0))[0];
  if (strongest && (strongest.accuracy ?? 0) >= 75) {
    strengths.push({ title: `${strongest.name}是目前的稳定项`, detail: `累计作答 ${strongest.practiceCount} 次，正确率 ${strongest.accuracy}%。保持当前节奏，不必额外加量。`, actionPath: `/app/subjects/${strongest.id}` });
  }
  if (weakest) {
    needsAttention.push({ title: `${weakest.name}更值得回看`, detail: `累计作答 ${weakest.practiceCount} 次，正确率 ${weakest.accuracy}%。建议从错题本和对应知识点开始复习。`, actionPath: `/app/wrong-book` });
  }
  const weakType = questionTypes.filter((type) => type.total >= 2 && (type.accuracy ?? 100) < 70).sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0))[0];
  const labels: Record<string, string> = { single_choice: "单选题", multiple_choice: "多选题", true_false: "判断题", fill_blank: "填空题", short_answer: "简答题" };
  if (weakType) {
    needsAttention.push({ title: `${labels[weakType.type] ?? weakType.type}正确率偏低`, detail: `作答 ${weakType.total} 次，正确 ${weakType.correct} 次，正确率 ${weakType.accuracy}%。可以在错题本按类型回看。`, actionPath: "/app/wrong-book" });
  }
  if (summary.dueWrongCount > 0) {
    needsAttention.push({ title: `有 ${summary.dueWrongCount} 道错题到期待复习`, detail: "先复习到期的错题，比继续做新题更能补上漏洞。", actionPath: "/app/wrong-book" });
  }
  const studyMinutes = Math.round(summary.totalStudySeconds / 60);
  const todayMinutes = Math.round(summary.todayStudySeconds / 60);
  if (summary.totalStudySeconds > 0) {
    studyHabits.push({ title: `近 14 天共专注学习 ${studyMinutes} 分钟`, detail: `其中今天累计 ${todayMinutes} 分钟；学习时长只来自真实计时记录。`, actionPath: "/app/plan" });
  } else {
    needsAttention.push({ title: "还没有学习计时记录", detail: "从学习计划页开始一次真实计时，统计页才会有学习时长。", actionPath: "/app/plan" });
  }
  if (summary.streakDays >= 2) {
    strengths.push({ title: `已经连续学习 ${summary.streakDays} 天`, detail: "连续记录来自真实计时、练习或考试数据。保持连续性比一次堆量更重要。", actionPath: "/app/stats" });
  }
  if (summary.dailyGoalMinutes > 0) {
    if (todayMinutes >= summary.dailyGoalMinutes) strengths.push({ title: "今日学习目标已完成", detail: `今天已专注 ${todayMinutes} 分钟，目标 ${summary.dailyGoalMinutes} 分钟。`, actionPath: "/app/plan" });
    else needsAttention.push({ title: `距离今日目标还差 ${summary.dailyGoalMinutes - todayMinutes} 分钟`, detail: "可以选一个未完成的任务，开始一段不被打扰的计时。", actionPath: "/app/plan" });
  }
  if (summary.examSubmitted > 0 && summary.averageExamPercent !== null) {
    studyHabits.push({ title: "模拟考试平均得分率", detail: `已提交 ${summary.examSubmitted} 场考试，其中 ${summary.gradedExamCount} 场已完成评分，平均得分率 ${summary.averageExamPercent}%。`, actionPath: "/app/exams" });
  }
  if (practiced.length === 0 && summary.practiceTotal === 0) {
    needsAttention.unshift({ title: "还没有足够的练习记录", detail: "完成一次刷题或导入题库，分析才会基于你的真实表现给出观察。", actionPath: "/app/practice" });
  }
  const activeDays = overview.daily.filter((day) => day.studySeconds > 0 || day.practiceCount > 0 || day.examCount > 0).length;
  if (activeDays > 0) studyHabits.push({ title: `近 14 天有 ${activeDays} 天留下学习记录`, detail: "这是按天聚合的真实计时、练习与考试记录；不包含手动编辑的数据。", actionPath: "/app/stats" });
  return {
    generatedAt: overview.generatedAt,
    rangeDays: 14,
    timezone: overview.timezone,
    hasEnoughData: summary.practiceTotal > 0 || summary.totalStudySeconds > 0 || summary.examSubmitted > 0,
    metrics: {
      totalStudySeconds: summary.totalStudySeconds, todayStudySeconds: summary.todayStudySeconds,
      practiceTotal: summary.practiceTotal, accuracy: summary.accuracy,
      examSubmitted: summary.examSubmitted, averageExamPercent: summary.averageExamPercent,
      dueWrongCount: summary.dueWrongCount, masteredWrongCount: summary.masteredWrongCount,
      streakDays: summary.streakDays, dailyGoalMinutes: summary.dailyGoalMinutes,
    },
    strengths, needsAttention, studyHabits,
  };
}
