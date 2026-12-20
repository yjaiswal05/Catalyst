import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AttemptHistoryItem } from "./attempt";

const PAGE_SIZE = 20;

export async function getAttemptHistory(
  supabase: SupabaseClient,
  studentId: string,
  questionId: string,
  cursor: { timestamp: string; id: string; direction: "after" | "before" } | null,
) {
  const backwards = cursor?.direction === "before";
  let query = supabase.from("question_attempts")
    .select("id, selected_option_label, selected_option_text, submitted_answer, is_correct, submitted_at")
    .eq("student_id", studentId).eq("question_id", questionId)
    .order("submitted_at", { ascending: backwards }).order("id", { ascending: backwards })
    .limit(PAGE_SIZE + 1);
  if (cursor) {
    const op = backwards ? "gt" : "lt";
    query = query.or(`submitted_at.${op}.${cursor.timestamp},and(submitted_at.eq.${cursor.timestamp},id.${op}.${cursor.id})`);
  }
  const { data, error } = await query.overrideTypes<AttemptHistoryItem[], { merge: false }>();
  if (error) {
    console.error(`Could not load attempt history (${error.code || "unknown"}).`);
    throw new Error("Could not load attempt history.");
  }
  const hasExtra = data.length > PAGE_SIZE;
  const attempts = data.slice(0, PAGE_SIZE);
  if (backwards) attempts.reverse();
  return {
    attempts,
    hasPrevious: backwards ? hasExtra : !!cursor,
    hasNext: backwards ? true : hasExtra,
  };
}
