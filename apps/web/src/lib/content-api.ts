import { ApiError, apiRequest, requireGuestLogin } from "./api";
import { isGuest } from "./guest";

/* -------------------------------------------------------------------------- */
/* Shared vocabularies                                                        */
/* -------------------------------------------------------------------------- */

export const QUESTION_TYPES = [
  "single_choice",
  "multiple_choice",
  "true_false",
  "fill_blank",
  "short_answer",
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export const MASTERY_VALUES = ["not_started", "learning", "mastered"] as const;
export type Mastery = (typeof MASTERY_VALUES)[number];

export const EXPORT_FORMATS = ["xlsx", "csv", "json"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export function isQuestionType(value: unknown): value is QuestionType {
  return typeof value === "string" && (QUESTION_TYPES as readonly string[]).includes(value);
}

export function isMastery(value: unknown): value is Mastery {
  return typeof value === "string" && (MASTERY_VALUES as readonly string[]).includes(value);
}

export function getErrorMessage(error: unknown, fallback = "操作失败，请稍后再试。"): string {
  if (error instanceof ApiError || error instanceof Error) return error.message || fallback;
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}

/* -------------------------------------------------------------------------- */
/* Subjects, chapters and knowledge points                                    */
/* -------------------------------------------------------------------------- */

export type SubjectCounts = {
  chapters: number;
  knowledgePoints: number;
  questions: number;
};

export type SubjectStats = {
  answered: number;
  correct: number;
  wrongCount: number;
  accuracy: number | null;
};

export type Subject = {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  position: number;
  createdAt?: string;
  updatedAt?: string;
};

export type SubjectListItem = Subject & {
  counts: SubjectCounts;
  stats: SubjectStats;
};

export type SubjectInput = {
  name: string;
  description?: string;
  icon?: string;
  color?: string;
};

/** Raw chapter node as returned by GET /subjects/:id. Nested children may omit questionCount. */
export type ChapterTreeNode = {
  id: string;
  name: string;
  parentId: string | null;
  position: number;
  questionCount?: number;
  children?: ChapterTreeNode[];
};

/** Normalised chapter node where every node carries a numeric questionCount. */
export type ChapterNode = {
  id: string;
  name: string;
  parentId: string | null;
  position: number;
  questionCount: number;
  children: ChapterNode[];
};

export type ChapterInput = {
  name: string;
  parentId?: string | null;
  position?: number;
};

export type KnowledgePoint = {
  id: string;
  subjectId: string;
  chapterId: string | null;
  name: string;
  description: string;
  notes: string;
  mastery: Mastery;
  difficulty: number;
  questionCount: number;
  stats: {
    attempts: number;
    correct: number;
    accuracy: number | null;
  };
};

export type KnowledgePointCreateInput = {
  subjectId: string;
  chapterId: string | null;
  name: string;
  description: string;
  notes: string;
  mastery: Mastery;
  difficulty: number;
};

export type KnowledgePointUpdateInput = Omit<KnowledgePointCreateInput, "subjectId">;

export type SubjectDetailStats = {
  questions: number;
  answered: number;
  correct: number;
  wrongCount: number;
  accuracy: number | null;
};

export type SubjectDetail = {
  subject: Subject;
  chapters: ChapterNode[];
  knowledgePoints: KnowledgePoint[];
  stats: SubjectDetailStats;
};

export function normalizeChapterTree(nodes: ChapterTreeNode[]): ChapterNode[] {
  return (Array.isArray(nodes) ? nodes : []).map((node) => ({
    id: node.id,
    name: node.name,
    parentId: node.parentId ?? null,
    position: typeof node.position === "number" ? node.position : 0,
    questionCount: typeof node.questionCount === "number" ? node.questionCount : 0,
    children: normalizeChapterTree(node.children ?? []),
  }));
}

export type FlatChapter = {
  id: string;
  name: string;
  parentId: string | null;
  depth: number;
  questionCount: number;
  path: string;
};

export function flattenChapters(nodes: ChapterNode[]): FlatChapter[] {
  const result: FlatChapter[] = [];
  const walk = (list: ChapterNode[], depth: number, prefix: string[]) => {
    for (const node of list) {
      const path = [...prefix, node.name];
      result.push({
        id: node.id,
        name: node.name,
        parentId: node.parentId,
        depth,
        questionCount: node.questionCount,
        path: path.join(" / "),
      });
      walk(node.children, depth + 1, path);
    }
  };
  walk(nodes, 0, []);
  return result;
}

/** Returns the ids of a chapter and all of its descendants. */
export function chapterSubtreeIds(nodes: ChapterNode[], rootId: string): Set<string> {
  const ids = new Set<string>();
  const visit = (node: ChapterNode, inside: boolean) => {
    const active = inside || node.id === rootId;
    if (active) ids.add(node.id);
    for (const child of node.children) visit(child, active);
  };
  for (const node of nodes) visit(node, false);
  return ids;
}

export function countChapters(nodes: ChapterNode[]): number {
  return nodes.reduce((total, node) => total + 1 + countChapters(node.children), 0);
}

export async function listSubjects(): Promise<SubjectListItem[]> {
  const data = await apiRequest<{ subjects?: SubjectListItem[] }>("/subjects");
  return Array.isArray(data.subjects) ? data.subjects : [];
}

export async function getSubjectDetail(subjectId: string): Promise<SubjectDetail> {
  const data = await apiRequest<Omit<SubjectDetail, "chapters"> & { chapters?: ChapterTreeNode[] }>(
    `/subjects/${encodeURIComponent(subjectId)}`,
  );
  return {
    subject: data.subject,
    chapters: normalizeChapterTree(data.chapters ?? []),
    knowledgePoints: Array.isArray(data.knowledgePoints) ? data.knowledgePoints : [],
    stats: data.stats,
  };
}

export async function createSubject(input: SubjectInput): Promise<Subject> {
  const data = await apiRequest<{ subject: Subject }>("/subjects", { method: "POST", body: input });
  return data.subject;
}

export async function updateSubject(subjectId: string, input: SubjectInput): Promise<Subject> {
  const data = await apiRequest<{ subject: Subject }>(`/subjects/${encodeURIComponent(subjectId)}`, {
    method: "PATCH",
    body: input,
  });
  return data.subject;
}

export async function deleteSubject(subjectId: string): Promise<void> {
  await apiRequest<void>(`/subjects/${encodeURIComponent(subjectId)}`, { method: "DELETE" });
}

export async function createChapter(subjectId: string, input: ChapterInput): Promise<void> {
  await apiRequest(`/subjects/${encodeURIComponent(subjectId)}/chapters`, { method: "POST", body: input });
}

export async function updateChapter(chapterId: string, input: ChapterInput): Promise<void> {
  await apiRequest(`/chapters/${encodeURIComponent(chapterId)}`, { method: "PATCH", body: input });
}

export async function deleteChapter(chapterId: string): Promise<void> {
  await apiRequest<void>(`/chapters/${encodeURIComponent(chapterId)}`, { method: "DELETE" });
}

export async function createKnowledgePoint(input: KnowledgePointCreateInput): Promise<KnowledgePoint> {
  const data = await apiRequest<{ knowledgePoint: KnowledgePoint }>("/knowledge-points", {
    method: "POST",
    body: input,
  });
  return data.knowledgePoint;
}

export async function updateKnowledgePoint(
  pointId: string,
  input: KnowledgePointUpdateInput,
): Promise<KnowledgePoint> {
  const data = await apiRequest<{ knowledgePoint: KnowledgePoint }>(
    `/knowledge-points/${encodeURIComponent(pointId)}`,
    { method: "PATCH", body: input },
  );
  return data.knowledgePoint;
}

export async function deleteKnowledgePoint(pointId: string): Promise<void> {
  await apiRequest<void>(`/knowledge-points/${encodeURIComponent(pointId)}`, { method: "DELETE" });
}

/* -------------------------------------------------------------------------- */
/* Questions                                                                  */
/* -------------------------------------------------------------------------- */

export type QuestionSubject = {
  id: string;
  name: string;
  color: string;
  icon: string;
};

export type Question = {
  id: string;
  type: QuestionType;
  stem: string;
  explanation: string;
  difficulty: number;
  source: string;
  status: string;
  subject: QuestionSubject;
  chapter: { id: string; name: string } | null;
  knowledgePoints: { id: string; name: string }[];
  tags: { id: string; name: string }[];
  options: { id?: string; key: string; content: string }[];
  correctKeys: string[];
  acceptedAnswers: string[];
  referenceAnswer: string;
  rubric: string;
  createdAt: string;
  updatedAt: string;
};

export type QuestionListResponse = {
  total: number;
  page: number;
  pageSize: number;
  questions: Question[];
};

export type QuestionQuery = {
  search?: string;
  subjectId?: string;
  chapterId?: string;
  type?: QuestionType | "";
  difficulty?: number | "" | null;
  page?: number;
  pageSize?: number;
};

export type QuestionInput = {
  type: QuestionType;
  stem: string;
  explanation: string;
  difficulty: number;
  source: string;
  subjectId: string;
  chapterId: string | null;
  knowledgePointIds: string[];
  tags: string[];
  options: { key: string; content: string }[];
  correctKeys: string[];
  acceptedAnswers: string[];
  referenceAnswer: string;
  rubric: string;
};

function buildFilterParams(query: QuestionQuery): URLSearchParams {
  const params = new URLSearchParams();
  const search = query.search?.trim();
  if (search) params.set("search", search);
  if (query.subjectId) params.set("subjectId", query.subjectId);
  if (query.chapterId) params.set("chapterId", query.chapterId);
  if (query.type) params.set("type", query.type);
  if (query.difficulty !== undefined && query.difficulty !== null && query.difficulty !== "") {
    params.set("difficulty", String(query.difficulty));
  }
  return params;
}

export function questionsQueryString(query: QuestionQuery): string {
  const params = buildFilterParams(query);
  if (query.page !== undefined) params.set("page", String(query.page));
  if (query.pageSize !== undefined) params.set("pageSize", String(query.pageSize));
  const text = params.toString();
  return text ? `?${text}` : "";
}

export async function listQuestions(query: QuestionQuery = {}): Promise<QuestionListResponse> {
  return apiRequest<QuestionListResponse>(`/questions${questionsQueryString(query)}`);
}

export async function getQuestion(questionId: string): Promise<Question> {
  const data = await apiRequest<{ question: Question }>(`/questions/${encodeURIComponent(questionId)}`);
  return data.question;
}

export async function createQuestion(input: QuestionInput): Promise<Question> {
  const data = await apiRequest<{ question: Question }>("/questions", { method: "POST", body: input });
  return data.question;
}

export async function updateQuestion(questionId: string, input: QuestionInput): Promise<Question> {
  const data = await apiRequest<{ question: Question }>(`/questions/${encodeURIComponent(questionId)}`, {
    method: "PATCH",
    body: input,
  });
  return data.question;
}

export async function deleteQuestion(questionId: string): Promise<{ archived: boolean }> {
  return apiRequest<{ archived: boolean }>(`/questions/${encodeURIComponent(questionId)}`, { method: "DELETE" });
}

export async function bulkDeleteQuestions(ids: string[]): Promise<{ deleted: number; archived: number }> {
  return apiRequest<{ deleted: number; archived: number }>("/questions/bulk-delete", {
    method: "POST",
    body: { ids },
  });
}

export type BulkMoveInput = {
  ids: string[];
  subjectId: string;
  chapterId: string | null;
};

export async function bulkMoveQuestions(input: BulkMoveInput): Promise<{ moved: number }> {
  return apiRequest<{ moved: number }>("/questions/bulk-move", { method: "POST", body: input });
}

/* -------------------------------------------------------------------------- */
/* Authenticated downloads (blob + anchor)                                    */
/* -------------------------------------------------------------------------- */

type ParsedErrorPayload = {
  code?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
  requestId?: string;
};

async function readErrorPayload(response: Response): Promise<ParsedErrorPayload> {
  let text = "";
  try {
    text = await response.text();
  } catch {
    return {};
  }
  if (!text) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      const nested = record.error;
      if (nested && typeof nested === "object") {
        const error = nested as Record<string, unknown>;
        return {
          code: typeof error.code === "string" ? error.code : undefined,
          message: typeof error.message === "string" ? error.message : undefined,
          fieldErrors:
            error.fieldErrors && typeof error.fieldErrors === "object"
              ? (error.fieldErrors as Record<string, string>)
              : undefined,
          requestId: typeof error.requestId === "string" ? error.requestId : undefined,
        };
      }
      if (typeof record.message === "string") return { message: record.message };
    }
  } catch {
    const trimmed = text.trim();
    if (trimmed && trimmed.length <= 300 && !trimmed.startsWith("<")) return { message: trimmed };
  }
  return {};
}

function filenameFromDisposition(value: string | null): string | null {
  if (!value) return null;
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(value);
  if (encoded?.[1]) {
    try {
      const decoded = decodeURIComponent(encoded[1].trim().replace(/^"|"$/g, ""));
      if (decoded) return decoded;
    } catch {
      // Fall through to the plain filename parameter.
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(value);
  return plain?.[1]?.trim() || null;
}

/**
 * Downloads a GET endpoint that requires the session cookie, then triggers a browser download.
 * GET requests need no CSRF header; errors are parsed defensively from JSON or plain text.
 */
export async function downloadContent(pathname: string, fallbackFilename: string): Promise<string> {
  if (isGuest()) requireGuestLogin("登录或注册后可下载题库文件。");
  let response: Response;
  try {
    response = await fetch(`/api/v1${pathname}`, {
      method: "GET",
      credentials: "include",
      headers: { Accept: "*/*" },
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "无法连接服务，请检查网络后重试。");
  }

  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event("study-os:unauthorized"));
    const payload = await readErrorPayload(response);
    if (response.status === 403 && payload.code === "CSRF_FAILED") {
      throw new ApiError(
        response.status,
        payload.code,
        payload.message ?? "下载请求未通过安全校验，请刷新页面后重试。",
        payload.fieldErrors,
        payload.requestId,
      );
    }
    throw new ApiError(
      response.status,
      payload.code ?? "DOWNLOAD_FAILED",
      payload.message ?? "下载失败，请稍后再试。",
      payload.fieldErrors,
      payload.requestId,
    );
  }

  const blob = await response.blob();
  const filename = filenameFromDisposition(response.headers.get("Content-Disposition")) ?? fallbackFilename;
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  return filename;
}

export async function exportQuestions(format: ExportFormat, filters: QuestionQuery = {}): Promise<string> {
  const params = buildFilterParams(filters);
  params.set("format", format);
  return downloadContent(`/questions/export?${params.toString()}`, `study-os-questions.${format}`);
}

export async function downloadQuestionTemplate(format: ExportFormat): Promise<string> {
  return downloadContent(
    `/questions/import/template?format=${encodeURIComponent(format)}`,
    `study-os-question-template.${format}`,
  );
}

/* -------------------------------------------------------------------------- */
/* Question import                                                            */
/* -------------------------------------------------------------------------- */

export type ImportQuestion = {
  type: string;
  stem: string;
  explanation?: string;
  difficulty?: number;
  source?: string;
  subjectId: string;
  chapterName?: string;
  knowledgePointNames?: string[];
  tags?: string[];
  options?: { key: string; content: string }[];
  correctKeys?: string[];
  acceptedAnswers?: string[];
  referenceAnswer?: string;
  rubric?: string;
  contentHash?: string;
};

export type ImportRowStatus = "valid" | "duplicate" | "error";

export type ImportRow = {
  rowNumber: number;
  status: ImportRowStatus;
  errors: string[];
  question: ImportQuestion | null;
  subjectName?: string;
};

export type ImportPreview = {
  filename: string;
  summary: {
    total: number;
    valid: number;
    duplicates: number;
    errors: number;
  };
  rows: ImportRow[];
};

export type ImportCommitQuestion = {
  type: QuestionType;
  stem: string;
  explanation: string;
  difficulty: number;
  source: string;
  subjectId: string;
  chapterName: string;
  knowledgePointNames: string[];
  tags: string[];
  options: { key: string; content: string }[];
  correctKeys: string[];
  acceptedAnswers: string[];
  referenceAnswer: string;
  rubric: string;
};

export type ImportCommitRow = {
  rowNumber: number;
  question: ImportCommitQuestion;
};

export type ImportCommitResult = {
  created: number;
  skippedDuplicates: number;
  errors: { rowNumber: number; message: string }[];
  createdQuestionIds: string[];
};

/**
 * Chooses which preview rows are submitted to /questions/import/commit.
 * Only rows with a parsed question are eligible: valid rows always, duplicates only when allowed.
 * The payload is restricted to the fields accepted by the commit schema (contentHash is dropped).
 */
export function buildImportCommitRows(rows: ImportRow[], includeDuplicates: boolean): ImportCommitRow[] {
  const result: ImportCommitRow[] = [];
  for (const row of rows) {
    const question = row.question;
    if (!question) continue;
    if (row.status === "error") continue;
    if (row.status === "duplicate" && !includeDuplicates) continue;
    if (row.status !== "valid" && row.status !== "duplicate") continue;
    if (!isQuestionType(question.type)) continue;
    result.push({
      rowNumber: row.rowNumber,
      question: {
        type: question.type,
        stem: question.stem ?? "",
        explanation: question.explanation ?? "",
        difficulty: typeof question.difficulty === "number" ? question.difficulty : 3,
        source: question.source ?? "",
        subjectId: question.subjectId,
        chapterName: question.chapterName ?? "",
        knowledgePointNames: Array.isArray(question.knowledgePointNames) ? question.knowledgePointNames : [],
        tags: Array.isArray(question.tags) ? question.tags : [],
        options: (question.options ?? []).map((option) => ({ key: option.key, content: option.content })),
        correctKeys: Array.isArray(question.correctKeys) ? question.correctKeys : [],
        acceptedAnswers: Array.isArray(question.acceptedAnswers) ? question.acceptedAnswers : [],
        referenceAnswer: question.referenceAnswer ?? "",
        rubric: question.rubric ?? "",
      },
    });
  }
  return result;
}

export async function previewQuestionImport(file: File): Promise<ImportPreview> {
  const formData = new FormData();
  formData.append("file", file);
  return apiRequest<ImportPreview>("/questions/import/preview", { method: "POST", formData });
}

export async function commitQuestionImport(payload: {
  rows: ImportCommitRow[];
  includeDuplicates: boolean;
}): Promise<ImportCommitResult> {
  return apiRequest<ImportCommitResult>("/questions/import/commit", { method: "POST", body: payload });
}
