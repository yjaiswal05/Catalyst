export type Difficulty = "EASY" | "MEDIUM" | "HARD";
export type QuestionType = "MCQ" | "TITA";

export interface Section {
  id: string;
  name: string;
  slug: string;
}

export interface Topic {
  id: string;
  parent_id: string | null;
  name: string;
}

export interface ExplorerFilters {
  section: string;
  topic: string;
  difficulty: string;
  type: string;
  search: string;
}

export interface ExplorerQuestion {
  id: string;
  title: string | null;
  topic_id: string;
  difficulty: Difficulty;
  question_type: QuestionType;
  estimated_time_seconds: number | null;
  created_at: string;
  topics: { name: string; is_active: boolean };
}
