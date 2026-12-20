import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export type Counts = { attempts: number; correct: number; unique_questions: number };
export type SectionProgress = Counts & { id: string; name: string; slug: string };
export type TopicProgress = Counts & { id: string; name: string; parent_id: string | null; parent_name: string | null; section: string };
export type Progress = {
  total_attempts: number;
  correct_attempts: number;
  unique_questions: number;
  sections_practiced: number;
  sections: SectionProgress[];
  topics: TopicProgress[];
};
export type HistoryItem = {
  attempt_id: string; question_id: string; question_title: string | null; question_visible: boolean;
  section_id: string; section_name: string; topic_id: string; topic_name: string;
  parent_topic_name: string | null; submitted_at: string; is_correct: boolean;
  selected_option_label: string | null; selected_option_text: string | null;
  submitted_answer: string | null; explanation: string | null; solution_steps: unknown;
};
export type BookmarkItem = {
  bookmark_id: string; question_id: string; question_title: string | null; question_visible: boolean;
  section_name: string; topic_name: string; created_at: string;
};
export type Cursor = { timestamp: string; id: string } | null;

function fail(label: string, error: { code?: string }): never {
  console.error(`Could not load ${label} (${error.code || "unknown"}).`);
  throw new Error(`Could not load ${label}. Please try again later.`);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}
function counts(value: unknown): value is Counts {
  return record(value) && typeof value.attempts === "number" && typeof value.correct === "number" && typeof value.unique_questions === "number";
}
function section(value: unknown): value is SectionProgress {
  return record(value) && typeof value.id === "string" && typeof value.name === "string" && typeof value.slug === "string" && counts(value);
}
function topic(value: unknown): value is TopicProgress {
  return record(value) && typeof value.id === "string" && typeof value.name === "string" && nullableString(value.parent_id) && nullableString(value.parent_name) && typeof value.section === "string" && counts(value);
}
function progress(value: unknown): value is Progress {
  return record(value) && typeof value.total_attempts === "number" && typeof value.correct_attempts === "number" && typeof value.unique_questions === "number" && typeof value.sections_practiced === "number" && Array.isArray(value.sections) && value.sections.every(section) && Array.isArray(value.topics) && value.topics.every(topic);
}
function historyItem(value: unknown): value is HistoryItem {
  return record(value) && typeof value.attempt_id === "string" && typeof value.question_id === "string" && nullableString(value.question_title) && typeof value.question_visible === "boolean" && typeof value.section_id === "string" && typeof value.section_name === "string" && typeof value.topic_id === "string" && typeof value.topic_name === "string" && nullableString(value.parent_topic_name) && typeof value.submitted_at === "string" && typeof value.is_correct === "boolean" && nullableString(value.selected_option_label) && nullableString(value.selected_option_text) && nullableString(value.submitted_answer) && nullableString(value.explanation) && "solution_steps" in value;
}
function bookmarkItem(value: unknown): value is BookmarkItem {
  return record(value) && typeof value.bookmark_id === "string" && typeof value.question_id === "string" && nullableString(value.question_title) && typeof value.question_visible === "boolean" && typeof value.section_name === "string" && typeof value.topic_name === "string" && typeof value.created_at === "string";
}

export async function getProgress(supabase: SupabaseClient): Promise<Progress> {
  const { data, error } = await supabase.rpc("get_my_progress");
  if (error) fail("progress", error);
  if (!progress(data)) fail("progress", { code: "invalid_response" });
  return data;
}

export async function getHistory(supabase: SupabaseClient, filters: {
  section: string | null; topic: string | null; correct: boolean | null; cursor: Cursor;
}) {
  const { data, error } = await supabase.rpc("get_my_practice_history", {
    p_section_id: filters.section, p_topic_id: filters.topic, p_correct: filters.correct,
    p_before_time: filters.cursor?.timestamp ?? null, p_before_id: filters.cursor?.id ?? null,
  });
  if (error) fail("practice history", error);
  if (!Array.isArray(data) || !data.every(historyItem)) fail("practice history", { code: "invalid_response" });
  return { items: data.slice(0, 20), hasMore: data.length > 20 };
}

export async function getBookmarks(supabase: SupabaseClient, cursor: Cursor) {
  const { data, error } = await supabase.rpc("get_my_bookmarks", {
    p_before_time: cursor?.timestamp ?? null, p_before_id: cursor?.id ?? null,
  });
  if (error) fail("bookmarks", error);
  if (!Array.isArray(data) || !data.every(bookmarkItem)) fail("bookmarks", { code: "invalid_response" });
  return { items: data.slice(0, 20), hasMore: data.length > 20 };
}

export async function isBookmarked(supabase: SupabaseClient, studentId: string, questionId: string) {
  const { data, error } = await supabase.from("question_bookmarks").select("id")
    .eq("student_id", studentId).eq("question_id", questionId).maybeSingle();
  if (error) fail("bookmark", error);
  return data !== null;
}
