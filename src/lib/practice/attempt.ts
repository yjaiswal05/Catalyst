import { UUID_PATTERN } from "./question";

export const MAX_ANSWER_LENGTH = 128;
export const NUMERIC_ANSWER_PATTERN = /^[+-]?([0-9]+([.][0-9]+)?|[.][0-9]+)$/;

export interface AttemptSubmission {
  questionId: string;
  requestId: string;
  selectedOptionId: string | null;
  submittedAnswer: string | null;
}

export interface AttemptResult {
  attempt_id: string;
  question_id: string;
  is_correct: boolean;
  submitted_at: string;
  selected_option_label: string | null;
  selected_option_text: string | null;
  submitted_answer: string | null;
  explanation: string | null;
  solution_steps: unknown;
}

export interface AttemptHistoryItem {
  id: string;
  selected_option_label: string | null;
  selected_option_text: string | null;
  submitted_answer: string | null;
  is_correct: boolean;
  submitted_at: string;
}

export type SubmissionResponse =
  | { ok: true; result: AttemptResult }
  | { ok: false; message: string };

export function validNumericAnswer(value: string) {
  return value.length <= MAX_ANSWER_LENGTH && NUMERIC_ANSWER_PATTERN.test(value.trim());
}

export function validSubmission(value: unknown): value is AttemptSubmission {
  if (!value || typeof value !== "object") return false;
  const input = value as Record<string, unknown>;
  if (typeof input.questionId !== "string" || !UUID_PATTERN.test(input.questionId) ||
      typeof input.requestId !== "string" || !UUID_PATTERN.test(input.requestId)) return false;
  return (
    typeof input.selectedOptionId === "string" && UUID_PATTERN.test(input.selectedOptionId) && input.submittedAnswer === null
  ) || (
    input.selectedOptionId === null && typeof input.submittedAnswer === "string" && validNumericAnswer(input.submittedAnswer)
  );
}

export function formatAttemptTime(timestamp: string) {
  return `${new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(timestamp))} UTC`;
}
