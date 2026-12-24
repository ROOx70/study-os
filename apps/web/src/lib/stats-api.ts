import { apiRequest } from "./api";

/**
 * Typed client for the Phase 5 learning statistics module (`/api/v1/stats`).
 * Shapes mirror `apps/api/src/modules/planning/stats.ts`.
 */

export const STATS_PERIODS = [7, 14, 30, 90] as const;
export type StatsPeriod = (typeof STATS_PERIODS)[number];

export type StatsSummary = {
  totalStudySeconds: number;
  todayStudySeconds: number;
  weekStudySeconds: number;
  practiceTotal: number;
  practiceCorrect: number;
  accuracy: number | null;
  todayPracticeCount: number;
  todayAccuracy: number | null;
  examSubmitted: number;
  gradedExamCount: number;
  averageExamPercent: number | null;
  dailyGoalMinutes: number;
  wrongCount: number;
  dueWrongCount: number;
  masteredWrongCount: number;
  streakDays: number;
};

export type StatsDailyPoint = {
  date: string;
  studySeconds: number;
  practiceCount: number;
  examCount: number;
};

export type StatsSubjectRow = {
  id: string;
  name: string;
  color: string;
  questionCount: number;
  studySeconds: number;
  practiceCount: number;
  correctCount: number;
  accuracy: number | null;
  wrongCount: number;
};

export type StatsQuestionTypeRow = {
  type: string;
  total: number;
  correct: number;
  accuracy: number | null;
};

export type StatsOverview = {
  generatedAt: string;
  timezone: string;
  days: number;
  summary: StatsSummary;
  daily: StatsDailyPoint[];
  subjects: StatsSubjectRow[];
  questionTypes: StatsQuestionTypeRow[];
};

export const REVIEW_SUGGESTION_KINDS = ["wrong", "knowledge_point", "goal"] as const;
export type ReviewSuggestionKind = (typeof REVIEW_SUGGESTION_KINDS)[number];

export type ReviewSuggestion = {
  id: string;
  kind: ReviewSuggestionKind;
  title: string;
  reason: string;
  actionPath: string;
  priority: number;
  subjectName?: string;
};

export type ReviewSuggestionsResponse = {
  generatedAt: string;
  suggestions: ReviewSuggestion[];
};

export function getStatsOverview(days: StatsPeriod): Promise<StatsOverview> {
  return apiRequest<StatsOverview>(`/stats/overview?days=${days}`);
}

export function getReviewSuggestions(): Promise<ReviewSuggestionsResponse> {
  return apiRequest<ReviewSuggestionsResponse>("/stats/review-suggestions");
}
