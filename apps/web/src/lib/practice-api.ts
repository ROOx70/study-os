import { apiRequest } from "./api";

export const PRACTICE_MODES = ["sequential", "random", "chapter", "knowledge_point", "wrong", "custom"] as const;
export type PracticeMode = (typeof PRACTICE_MODES)[number];

export const PRACTICE_QUESTION_TYPES = ["single_choice", "multiple_choice", "true_false", "fill_blank", "short_answer"] as const;
export type PracticeQuestionType = (typeof PRACTICE_QUESTION_TYPES)[number];

export type PracticeSessionStatus = "in_progress" | "completed";
export type PracticeItemStatus = "unanswered" | "correct" | "wrong" | "awaiting_self_grade";
export type PracticeMasteryStatus = "learning" | "mastered";
export type PracticeOrder = "sequential" | "random";

export const PRACTICE_MASTERY_FILTERS = ["all", "learning", "mastered"] as const;
export type PracticeMasteryFilter = (typeof PRACTICE_MASTERY_FILTERS)[number];

export const PRACTICE_SORTS = ["wrongCount", "nextReview", "lastWrong"] as const;
export type PracticeSort = (typeof PRACTICE_SORTS)[number];

export type PracticeSubjectRef = {
  id: string;
  name: string;
  color: string;
};

export type PracticeQuestionSubject = PracticeSubjectRef & { icon: string };

export type PracticeOption = {
  id: string;
  key: string;
  content: string;
};

export type PracticeTag = {
  id: string;
  name: string;
};

export type PracticeQuestion = {
  id: string;
  type: PracticeQuestionType;
  stem: string;
  /** Hidden until the session item has been submitted (server-side reveal). */
  explanation?: string;
  difficulty: number;
  source: string;
  status: string;
  subject: PracticeQuestionSubject;
  chapter: { id: string; name: string } | null;
  knowledgePoints: PracticeTag[];
  tags: PracticeTag[];
  options: PracticeOption[];
  createdAt: string;
  updatedAt: string;
  /** Answer fields are included once the item is revealed. */
  correctKeys?: string[];
  acceptedAnswers?: string[];
  referenceAnswer?: string;
  rubric?: string;
};

export type PracticeItem = {
  id: string;
  position: number;
  status: PracticeItemStatus;
  selectedAnswer: unknown;
  markedForReview: boolean;
  answeredAt: string | null;
  question: PracticeQuestion;
};

export type PracticeSession = {
  points?: { groupId: string; reward: number | null } | null;
  id: string;
  mode: PracticeMode;
  status: PracticeSessionStatus;
  subject: PracticeSubjectRef | null;
  startedAt: string;
  completedAt: string | null;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  currentCombo: number;
  bestCombo: number;
  progress: { answered: number; pending: number; remaining: number };
  items: PracticeItem[];
};

export type PracticeSessionSummary = {
  isPoints?: boolean;
  id: string;
  mode: PracticeMode;
  status: PracticeSessionStatus;
  subject: PracticeSubjectRef | null;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  bestCombo: number;
  startedAt: string;
  completedAt: string | null;
};

export type CreatePracticeSessionInput = {
  mode: PracticeMode;
  subjectId?: string;
  chapterId?: string;
  knowledgePointId?: string;
  questionType?: PracticeQuestionType;
  difficulty?: number;
  count?: number;
  order?: PracticeOrder;
};

export type ObjectiveSubmitResponse = {
  requiresSelfAssessment: false;
  correct: boolean;
  answer: unknown;
  session: PracticeSession;
};

export type ShortAnswerSubmitResponse = {
  requiresSelfAssessment: true;
  session: PracticeSession;
};

export type SubmitPracticeItemResponse = ObjectiveSubmitResponse | ShortAnswerSubmitResponse;

export type SelfGradeResponse = {
  correct: boolean;
  session: PracticeSession;
};

export type MarkItemResponse = {
  markedForReview: boolean;
};

/* -------------------------------------------------------------------------- */
/*                            Subjects & content                              */
/* -------------------------------------------------------------------------- */

export type PracticeSubjectSummary = {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  position: number;
  counts: { chapters: number; knowledgePoints: number; questions: number };
  stats: { answered: number; correct: number; wrongCount: number; accuracy: number | null };
};

export type PracticeChapterNode = {
  id: string;
  name: string;
  parentId: string | null;
  position: number;
  children: PracticeChapterNode[];
  questionCount?: number;
};

export type FlatPracticeChapter = {
  id: string;
  name: string;
  parentId: string | null;
  depth: number;
};

export type PracticeKnowledgePointSummary = {
  id: string;
  subjectId: string;
  chapterId: string | null;
  name: string;
  description: string;
  notes: string;
  mastery: "not_started" | "learning" | "mastered";
  difficulty: number;
  questionCount: number;
  stats: { attempts: number; correct: number; accuracy: number | null };
};

export type PracticeSubjectDetail = {
  subject: { id: string; name: string; description: string; icon: string; color: string; position: number };
  chapters: PracticeChapterNode[];
  knowledgePoints: PracticeKnowledgePointSummary[];
  stats: { questions: number; answered: number; correct: number; wrongCount: number; accuracy: number | null };
};

/* -------------------------------------------------------------------------- */
/*                                Wrong book                                  */
/* -------------------------------------------------------------------------- */

export type WrongBookEntry = {
  questionId: string;
  wrongCount: number;
  consecutiveCorrect: number;
  intervalDays: number;
  masteryStatus: PracticeMasteryStatus;
  firstWrongAt: string;
  lastWrongAt: string;
  lastCorrectAt: string | null;
  nextReviewAt: string;
  due: boolean;
  note: string;
  question: PracticeQuestion;
};

export type WrongBookHistoryItem = {
  kind: "practice" | "exam";
  at: string;
  isCorrect: boolean;
  selectedAnswer: unknown;
  label: string;
};

export type WrongBookQuery = {
  subjectId?: string;
  chapterId?: string;
  knowledgePointId?: string;
  mastery?: PracticeMasteryFilter;
  sort?: PracticeSort;
};

export type WrongBookUpdateInput = {
  note?: string;
  mastered?: boolean;
};

/* -------------------------------------------------------------------------- */
/*                                   API                                      */
/* -------------------------------------------------------------------------- */

export async function listPracticeSubjects(): Promise<PracticeSubjectSummary[]> {
  const data = await apiRequest<{ subjects: PracticeSubjectSummary[] }>("/subjects");
  return data.subjects;
}

export async function getPracticeSubjectDetail(subjectId: string): Promise<PracticeSubjectDetail> {
  return apiRequest<PracticeSubjectDetail>(`/subjects/${encodeURIComponent(subjectId)}`);
}

export function flattenChapterTree(nodes: PracticeChapterNode[]): FlatPracticeChapter[] {
  const result: FlatPracticeChapter[] = [];
  const walk = (list: PracticeChapterNode[], depth: number) => {
    for (const node of list) {
      result.push({ id: node.id, name: node.name, parentId: node.parentId, depth });
      if (node.children.length > 0) walk(node.children, depth + 1);
    }
  };
  walk(nodes, 0);
  return result;
}

export async function createPracticeSession(input: CreatePracticeSessionInput): Promise<PracticeSession> {
  const data = await apiRequest<{ session: PracticeSession }>("/practice/sessions", { method: "POST", body: input });
  return data.session;
}

export async function listPracticeSessions(): Promise<PracticeSessionSummary[]> {
  const data = await apiRequest<{ sessions: PracticeSessionSummary[] }>("/practice/sessions");
  return data.sessions;
}

export async function getPracticeSession(sessionId: string): Promise<PracticeSession> {
  const data = await apiRequest<{ session: PracticeSession }>(`/practice/sessions/${encodeURIComponent(sessionId)}`);
  return data.session;
}

export async function submitPracticeItem(
  sessionId: string,
  itemId: string,
  answer: unknown,
): Promise<SubmitPracticeItemResponse> {
  return apiRequest<SubmitPracticeItemResponse>(
    `/practice/sessions/${encodeURIComponent(sessionId)}/items/${encodeURIComponent(itemId)}/submit`,
    { method: "POST", body: { answer } },
  );
}

export async function selfGradePracticeItem(
  sessionId: string,
  itemId: string,
  correct: boolean,
): Promise<SelfGradeResponse> {
  return apiRequest<SelfGradeResponse>(
    `/practice/sessions/${encodeURIComponent(sessionId)}/items/${encodeURIComponent(itemId)}/self-grade`,
    { method: "POST", body: { correct } },
  );
}

export async function setPracticeItemMarked(
  sessionId: string,
  itemId: string,
  markedForReview: boolean,
): Promise<MarkItemResponse> {
  return apiRequest<MarkItemResponse>(
    `/practice/sessions/${encodeURIComponent(sessionId)}/items/${encodeURIComponent(itemId)}`,
    { method: "PATCH", body: { markedForReview } },
  );
}

export async function listWrongBook(query: WrongBookQuery = {}): Promise<WrongBookEntry[]> {
  const params = new URLSearchParams();
  if (query.subjectId) params.set("subjectId", query.subjectId);
  if (query.chapterId) params.set("chapterId", query.chapterId);
  if (query.knowledgePointId) params.set("knowledgePointId", query.knowledgePointId);
  if (query.mastery && query.mastery !== "all") params.set("mastery", query.mastery);
  if (query.sort) params.set("sort", query.sort);
  const search = params.toString();
  const data = await apiRequest<{ entries: WrongBookEntry[] }>(`/wrong-book${search ? `?${search}` : ""}`);
  return data.entries;
}

export async function updateWrongBookEntry(questionId: string, input: WrongBookUpdateInput): Promise<WrongBookEntry> {
  const data = await apiRequest<{ entry: WrongBookEntry }>(`/wrong-book/${encodeURIComponent(questionId)}`, {
    method: "PATCH",
    body: input,
  });
  return data.entry;
}

export async function getWrongBookHistory(questionId: string): Promise<WrongBookHistoryItem[]> {
  const data = await apiRequest<{ history: WrongBookHistoryItem[] }>(
    `/wrong-book/${encodeURIComponent(questionId)}/history`,
  );
  return data.history;
}
