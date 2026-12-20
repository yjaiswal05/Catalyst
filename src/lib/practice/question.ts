import type { Difficulty, QuestionType } from "@/types/practice";

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface QuestionDetail {
  id: string;
  title: string | null;
  question_text: string;
  question_type: QuestionType;
  difficulty: Difficulty;
  estimated_time_seconds: number | null;
  question_set_id: string | null;
  display_order: number;
  created_at: string;
  sections: { id: string; name: string; slug: string; is_active: boolean };
  topics: { id: string; name: string; parent_id: string | null; is_active: boolean };
}

export interface QuestionOption {
  id: string;
  option_label: string;
  option_text: string;
}

export interface SharedQuestionSet {
  title: string;
  instructions: string | null;
  passage_content: string | null;
  dataset: unknown;
}

export function questionTitle(title: string | null, topic: string, id: string) {
  return title?.trim() || `${topic} question · ${id.slice(0, 8)}`;
}

export function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return [minutes ? `${minutes} min` : "", remainder ? `${remainder} sec` : ""].filter(Boolean).join(" ");
}
