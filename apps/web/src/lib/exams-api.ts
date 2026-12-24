import { apiRequest } from "./api";

/**
 * Typed client for the Phase 4 exam module (`/api/v1/exams`).
 * Shapes mirror `apps/api/src/modules/exams/service.ts`.
 */

export const EXAM_QUESTION_TYPES = [
  "single_choice",
  "multiple_choice",
  "true_false",
  "fill_blank",
  "short_answer",
] as const;

export type ExamQuestionType = (typeof EXAM_QUESTION_TYPES)[number];
export type ExamAssemblyMode = "auto" | "manual";
export type ExamSessionStatus = "in_progress" | "partially_graded" | "graded";

/** Choice answers arrive from the API as an array of option keys; text answers as a string. */
export type ExamAnswerValue = string | string[] | null;

export type ExamAnswerState = {
  selectedAnswer: ExamAnswerValue;
  markedForReview: boolean;
};

export type ExamPaper = {
  id: string;
  title: string;
  description: string;
  durationMinutes: number;
  totalScore: number;
  assemblyMode: ExamAssemblyMode;
  questionCount: number;
  sessionCount: number;
  createdAt: string;
};

export type ExamPaperCreated = {
  id: string;
  title: string;
  questionCount: number;
  totalScore: number;
};

export type ExamPaperItemInput = {
  questionId: string;
  score: number;
};

export type CreateExamPaperInput = {
  title: string;
  description?: string;
  durationMinutes: number;
  assemblyMode: ExamAssemblyMode;
  subjectId?: string;
  types?: ExamQuestionType[];
  count?: number;
  perQuestionScore?: number;
  items?: ExamPaperItemInput[];
};

export type ExamSessionSummary = {
  id: string;
  paperId: string;
  title: string;
  status: ExamSessionStatus;
  maxScore: number;
  finalScore: number;
  objectiveScore: number;
  subjectiveScore: number;
  startedAt: string;
  submittedAt: string | null;
  autoSubmitted: boolean;
};

export type ExamQuestionOption = {
  key: string;
  content: string;
};

/** Question snapshot shown during an exam. Deliberately carries no answer or explanation. */
export type ExamQuestion = {
  id: string;
  type: ExamQuestionType;
  stem: string;
  difficulty: number;
  source: string;
  subject: { id: string; name: string };
  chapter: { id: string; name: string } | null;
  knowledgePoints: { id: string; name: string }[];
  tags: { id: string; name: string }[];
  options: ExamQuestionOption[];
};

export type ExamSessionItem = {
  itemId: string;
  position: number;
  score: number;
  selectedAnswer: ExamAnswerValue;
  markedForReview: boolean;
  question: ExamQuestion;
};

export type ExamSession = {
  id: string;
  paperId: string;
  title: string;
  status: ExamSessionStatus;
  durationMinutes: number;
  maxScore: number;
  objectiveScore: number;
  subjectiveScore: number;
  finalScore: number;
  startedAt: string;
  deadlineAt: string;
  serverNow: string;
  submittedAt: string | null;
  autoSubmitted: boolean;
  lastSavedAt: string;
  progress: { answered: number; flagged: number; total: number };
  questions: ExamSessionItem[];
};

export type SaveExamAnswerInput = {
  selectedAnswer?: ExamAnswerValue;
  markedForReview?: boolean;
};

export type ExamReportQuestionSnapshot = ExamQuestion & {
  explanation: string;
  correctKeys: string[];
  acceptedAnswers: string[];
  referenceAnswer: string;
  rubric: string;
};

export type ExamReportStats = {
  total: number;
  correct: number;
  wrong: number;
  unanswered: number;
  pendingManual: number;
};

export type ExamReportTypeRow = {
  type: ExamQuestionType;
  total: number;
  correct: number;
  score: number;
  maxScore: number;
};

export type ExamReportSubjectRow = {
  subject: string;
  total: number;
  correct: number;
  score: number;
  maxScore: number;
};

export type ExamReportQuestion = {
  itemId: string;
  position: number;
  score: number;
  awardedScore: number | null;
  isCorrect: boolean | null;
  needsManual: boolean;
  selectedAnswer: ExamAnswerValue;
  markedForReview: boolean;
  gradingComment: string;
  question: ExamReportQuestionSnapshot;
};

export type ExamReport = {
  id: string;
  paperId: string;
  title: string;
  status: ExamSessionStatus;
  durationMinutes: number;
  maxScore: number;
  objectiveScore: number;
  subjectiveScore: number;
  finalScore: number;
  percent: number;
  startedAt: string;
  submittedAt: string | null;
  autoSubmitted: boolean;
  stats: ExamReportStats;
  byType: ExamReportTypeRow[];
  bySubject: ExamReportSubjectRow[];
  questions: ExamReportQuestion[];
};

export type ExamSubject = {
  id: string;
  name: string;
  description?: string;
  counts?: { questions: number };
};

export type ExamBankQuestion = {
  id: string;
  type: ExamQuestionType;
  stem: string;
  difficulty?: number;
  source?: string;
  subject: { id: string; name: string };
  options: ExamQuestionOption[];
};

export type ExamQuestionPage = {
  total: number;
  page: number;
  pageSize: number;
  questions: ExamBankQuestion[];
};

export type GradeExamQuestionInput = {
  awardedScore: number;
  comment?: string;
};

export const EXAM_QUESTION_PAGE_SIZE = 100;
export const EXAM_QUESTION_CAP = 500;

function segment(value: string): string {
  return encodeURIComponent(value);
}

/* ------------------------------------------------------------------ */
/* Papers                                                              */
/* ------------------------------------------------------------------ */

export async function listExamPapers(): Promise<ExamPaper[]> {
  const data = await apiRequest<{ papers: ExamPaper[] }>("/exams/papers");
  return data.papers;
}

export async function createExamPaper(input: CreateExamPaperInput): Promise<ExamPaperCreated> {
  const data = await apiRequest<{ paper: ExamPaperCreated }>("/exams/papers", {
    method: "POST",
    body: input,
  });
  return data.paper;
}

export async function deleteExamPaper(paperId: string): Promise<void> {
  await apiRequest<void>(`/exams/papers/${segment(paperId)}`, { method: "DELETE" });
}

export async function startExamSession(paperId: string): Promise<string> {
  const data = await apiRequest<{ sessionId: string }>(`/exams/papers/${segment(paperId)}/sessions`, {
    method: "POST",
  });
  return data.sessionId;
}

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

export async function listExamSessions(): Promise<ExamSessionSummary[]> {
  const data = await apiRequest<{ sessions: ExamSessionSummary[] }>("/exams/sessions");
  return data.sessions;
}

export async function getExamSession(sessionId: string): Promise<ExamSession> {
  const data = await apiRequest<{ session: ExamSession }>(`/exams/sessions/${segment(sessionId)}`);
  return data.session;
}

export async function saveExamAnswer(
  sessionId: string,
  itemId: string,
  input: SaveExamAnswerInput,
): Promise<{ savedAt: string; itemId: string }> {
  return apiRequest<{ savedAt: string; itemId: string }>(
    `/exams/sessions/${segment(sessionId)}/answers/${segment(itemId)}`,
    { method: "PATCH", body: input },
  );
}

export async function submitExamSession(sessionId: string): Promise<{ submitted: boolean; sessionId: string }> {
  return apiRequest<{ submitted: boolean; sessionId: string }>(`/exams/sessions/${segment(sessionId)}/submit`, {
    method: "POST",
  });
}

/* ------------------------------------------------------------------ */
/* Report                                                              */
/* ------------------------------------------------------------------ */

export async function getExamReport(sessionId: string): Promise<ExamReport> {
  const data = await apiRequest<{ report: ExamReport }>(`/exams/sessions/${segment(sessionId)}/report`);
  return data.report;
}

export async function gradeExamQuestion(
  sessionId: string,
  itemId: string,
  input: GradeExamQuestionInput,
): Promise<{ graded: boolean; answerId: string }> {
  return apiRequest<{ graded: boolean; answerId: string }>(
    `/exams/sessions/${segment(sessionId)}/questions/${segment(itemId)}/grade`,
    { method: "PATCH", body: input },
  );
}

/* ------------------------------------------------------------------ */
/* Question bank helpers used by the builder                           */
/* ------------------------------------------------------------------ */

export async function listExamSubjects(): Promise<ExamSubject[]> {
  const data = await apiRequest<{ subjects: ExamSubject[] }>("/subjects");
  return data.subjects;
}

export async function listExamQuestions(page: number): Promise<ExamQuestionPage> {
  const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
  return apiRequest<ExamQuestionPage>(
    `/questions?pageSize=${EXAM_QUESTION_PAGE_SIZE}&page=${safePage}`,
  );
}

/**
 * Iterates `/questions?pageSize=100&page=N` (active questions only) until every
 * page has been read, stopping after `EXAM_QUESTION_CAP` (500) questions.
 */
export async function listExamQuestionBank(): Promise<{ questions: ExamBankQuestion[]; total: number; truncated: boolean }> {
  const first = await listExamQuestions(1);
  const total = Number.isFinite(first.total) ? first.total : first.questions.length;
  const target = Math.min(total, EXAM_QUESTION_CAP);
  const collected: ExamBankQuestion[] = [];
  const seen = new Set<string>();
  let batch = first.questions;

  const append = (questions: ExamBankQuestion[]) => {
    for (const question of questions) {
      if (collected.length >= target) break;
      if (seen.has(question.id)) continue;
      seen.add(question.id);
      collected.push(question);
    }
  };

  append(batch);
  let page = first.page && first.page > 0 ? first.page : 1;
  while (collected.length < target && batch.length > 0) {
    page += 1;
    if (page > Math.ceil(EXAM_QUESTION_CAP / EXAM_QUESTION_PAGE_SIZE) + 1) break;
    const next = await listExamQuestions(page);
    batch = next.questions;
    append(batch);
  }

  return { questions: collected, total, truncated: total > EXAM_QUESTION_CAP };
}
