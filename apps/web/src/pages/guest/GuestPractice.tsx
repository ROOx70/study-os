import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { guestQuestions } from "../../lib/guest-data";
import { promptGuestLogin, isGuest } from "../../lib/guest";
import type { CreatePracticeSessionInput } from "../../lib/practice-api";

export function GuestPractice() {
  const input = useLocation().state as CreatePracticeSessionInput | null;
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const questions = guestQuestions.filter(q =>
    (!input?.subjectId || q.subject.id === input.subjectId) &&
    (!input?.chapterId || q.chapter?.id === input.chapterId) &&
    (!input?.knowledgePointId || q.knowledgePoints.some(p => p.id === input.knowledgePointId)) &&
    (!input?.difficulty || q.difficulty === input.difficulty) &&
    (!input?.questionType || q.type === input.questionType) && input?.mode !== "wrong"
  ).slice(0, input?.count ?? guestQuestions.length);
  const current = questions[index];
  const answered = current && answers[current.id];
  const correct = questions.filter(q => answers[q.id] === q.correctKeys[0]).length;
  if (!isGuest()) return <Navigate to="/app/practice" replace />;
  return <section className="mx-auto max-w-3xl space-y-6">
    <Link to="/app/practice" className="text-sm text-accent">← 返回练习设置</Link>
    <h1 className="font-serif text-3xl">游客试答</h1>
    {!questions.length ? <p>这个范围没有示例题，请选择单选题或调整练习范围。</p> :
      current ? <>
        <p className="text-muted">{current.subject.name} · 第 {index + 1} / {questions.length} 题</p>
        <h2 className="text-xl font-semibold leading-8">{current.stem}</h2>
        <div className="grid gap-3">
          {current.options.map(option => <button key={option.key} disabled={Boolean(answered)}
            className={"rounded-xl border px-4 py-3 text-left " +
              (answered && current.correctKeys.includes(option.key) ? "border-success bg-success-wash" :
                answered === option.key ? "border-clay bg-clay-wash" : "border-line bg-surface hover:border-accent")}
            onClick={() => setAnswers(prev => ({ ...prev, [current.id]: option.key }))}>
            {option.key} · {option.content}
          </button>)}
        </div>
        {answered && <div role="status" className="space-y-4">
          <p>{answered === current.correctKeys[0] ? "回答正确" : "正确答案为 " + current.correctKeys[0]} · {current.explanation}</p>
          <Button onClick={() => setIndex(index + 1)}>{index + 1 === questions.length ? "查看结果" : "下一题"}</Button>
        </div>}
      </> : <>
        <p className="text-lg">答对 {correct} / {questions.length} 题</p>
        <p className="text-muted">试答结果只在本页展示。登录后可开始正式练习并记录成绩。</p>
        <Button onClick={() => promptGuestLogin("登录或注册后，可在个人题库中练习并保存成绩。")}>登录后开始正式练习</Button>
      </>}
  </section>;
}
