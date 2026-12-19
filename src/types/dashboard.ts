export type SectionId = "VARC" | "DILR" | "QA";

export interface PracticeSection {
  id: SectionId;
  name: string;
  description: string;
  topics: string[];
  questionCount: number;
}

export interface DashboardStat {
  label: string;
  value: string;
  detail: string;
  icon: "questions" | "accuracy" | "streak" | "time";
}

export interface SectionPerformance {
  section: SectionId;
  name: string;
  accuracy: number;
}

export interface RecentAttempt {
  topic: string;
  section: SectionId;
  difficulty: "Easy" | "Medium" | "Hard";
  result: "Correct" | "Incorrect";
  when: string;
}
