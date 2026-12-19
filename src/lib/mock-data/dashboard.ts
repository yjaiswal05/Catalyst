import type {
  DashboardStat,
  PracticeSection,
  RecentAttempt,
  SectionPerformance,
} from "@/types/dashboard";

export const stats: DashboardStat[] = [
  { label: "Questions attempted", value: "128", detail: "A little progress adds up", icon: "questions" },
  { label: "Accuracy", value: "78%", detail: "Across all sections", icon: "accuracy" },
  { label: "Current streak", value: "7 days", detail: "Keep the momentum going", icon: "streak" },
  { label: "Practice time", value: "12.5 hrs", detail: "Time invested in yourself", icon: "time" },
];

export const practiceSections: PracticeSection[] = [
  {
    id: "VARC",
    name: "Verbal Ability & Reading Comprehension",
    description: "Read with purpose and sharpen your verbal reasoning.",
    topics: ["Reading Comprehension", "Para Jumbles", "Odd Sentence"],
    questionCount: 240,
  },
  {
    id: "DILR",
    name: "Data Interpretation & Logical Reasoning",
    description: "Find patterns, connect the dots, and think logically.",
    topics: ["Tables and Charts", "Arrangements", "Games and Tournaments"],
    questionCount: 180,
  },
  {
    id: "QA",
    name: "Quantitative Ability",
    description: "Strengthen your fundamentals, one problem at a time.",
    topics: ["Arithmetic", "Algebra", "Geometry"],
    questionCount: 320,
  },
];

export const performance: SectionPerformance[] = [
  { section: "VARC", name: "Verbal ability", accuracy: 84 },
  { section: "DILR", name: "Logical reasoning", accuracy: 72 },
  { section: "QA", name: "Quantitative ability", accuracy: 78 },
];

export const recentAttempts: RecentAttempt[] = [
  { topic: "Reading Comprehension", section: "VARC", difficulty: "Medium", result: "Correct", when: "Today" },
  { topic: "Arrangements", section: "DILR", difficulty: "Hard", result: "Incorrect", when: "Yesterday" },
  { topic: "Arithmetic", section: "QA", difficulty: "Easy", result: "Correct", when: "Yesterday" },
  { topic: "Para Jumbles", section: "VARC", difficulty: "Medium", result: "Correct", when: "2 days ago" },
];
