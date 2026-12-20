import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export interface SectionTime {
  section_id: string;
  section_name: string;
  section_slug: string;
  active_milliseconds: number;
}

export interface SessionTime {
  session_id: string;
  status: "ACTIVE" | "COMPLETED" | "INTERRUPTED";
  section_id: string | null;
  section_name: string | null;
  started_at: string;
  ended_at: string | null;
  recoverable: boolean;
  wall_milliseconds: number;
  active_milliseconds: number | null;
}

export interface PracticeTimeAnalytics {
  total_active_milliseconds: number | null;
  average_active_milliseconds_per_attempted_question: number | null;
  section_times: SectionTime[];
  recent_sessions: SessionTime[];
}

export interface QuestionPracticeTime {
  question_id: string;
  active_milliseconds: number;
  session_count: number;
  last_active_at: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function milliseconds(value: unknown): value is number {
  return value === null ||
    (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}

function validSectionTime(value: unknown): value is SectionTime {
  return isRecord(value) &&
    typeof value.section_id === "string" &&
    typeof value.section_name === "string" &&
    typeof value.section_slug === "string" &&
    milliseconds(value.active_milliseconds) &&
    value.active_milliseconds !== null;
}

function validSessionTime(value: unknown): value is SessionTime {
  return isRecord(value) &&
    typeof value.session_id === "string" &&
    ["ACTIVE", "COMPLETED", "INTERRUPTED"].includes(String(value.status)) &&
    (value.section_id === null || typeof value.section_id === "string") &&
    (value.section_name === null || typeof value.section_name === "string") &&
    typeof value.started_at === "string" &&
    (value.ended_at === null || typeof value.ended_at === "string") &&
    typeof value.recoverable === "boolean" &&
    milliseconds(value.wall_milliseconds) &&
    value.wall_milliseconds !== null &&
    milliseconds(value.active_milliseconds);
}

function validAnalytics(value: unknown): value is PracticeTimeAnalytics {
  return isRecord(value) &&
    milliseconds(value.total_active_milliseconds) &&
    milliseconds(value.average_active_milliseconds_per_attempted_question) &&
    Array.isArray(value.section_times) &&
    value.section_times.every(validSectionTime) &&
    Array.isArray(value.recent_sessions) &&
    value.recent_sessions.every(validSessionTime);
}

export async function getPracticeTimeAnalytics(
  supabase: SupabaseClient,
): Promise<PracticeTimeAnalytics> {
  const { data, error } = await supabase.rpc("get_my_practice_time_analytics");
  if (error) {
    console.error(`Could not load practice time analytics (${error.code || "unknown"}).`);
    throw new Error("Could not load practice time analytics.");
  }
  if (!validAnalytics(data)) {
    console.error("Practice time analytics returned an invalid response.");
    throw new Error("Could not load practice time analytics.");
  }
  return data;
}

export async function getQuestionPracticeTimes(
  supabase: SupabaseClient,
  questionIds: string[],
): Promise<Map<string, QuestionPracticeTime>> {
  if (questionIds.length === 0) return new Map();
  if (questionIds.length > 20) throw new Error("Too many question IDs for a practice-time page.");

  const { data, error } = await supabase.rpc("get_my_question_practice_times", {
    p_question_ids: questionIds,
  }).overrideTypes<QuestionPracticeTime[], { merge: false }>();
  if (error) {
    console.error(`Could not load per-question practice time (${error.code || "unknown"}).`);
    throw new Error("Could not load per-question practice time.");
  }
  if (!Array.isArray(data) || !data.every((item) =>
    isRecord(item) &&
    typeof item.question_id === "string" &&
    milliseconds(item.active_milliseconds) &&
    item.active_milliseconds !== null &&
    typeof item.session_count === "number" &&
    Number.isSafeInteger(item.session_count) &&
    item.session_count >= 0 &&
    typeof item.last_active_at === "string"
  )) {
    console.error("Per-question practice time returned an invalid response.");
    throw new Error("Could not load per-question practice time.");
  }
  return new Map(data.map((item) => [item.question_id, item]));
}
