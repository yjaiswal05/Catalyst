import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { activeTopicTree, descendantIds, PAGE_SIZE, searchPattern } from "./filters";
import type { ExplorerFilters, ExplorerQuestion, Section, Topic } from "@/types/practice";

function queryError(label: string, error: { code?: string; message: string }): never {
  console.error(`Could not load ${label} (${error.code || "unknown"}): ${error.message}`);
  throw new Error(`Could not load ${label}.`);
}

export async function getSections(supabase: SupabaseClient): Promise<Section[]> {
  const { data, error } = await supabase.from("sections")
    .select("id, name, slug").eq("is_active", true)
    .order("display_order").order("id");
  if (error) queryError("sections", error);
  return data;
}

export async function getTopics(supabase: SupabaseClient, sectionId: string): Promise<Topic[]> {
  const { data, error } = await supabase.from("topics")
    .select("id, parent_id, name").eq("section_id", sectionId).eq("is_active", true)
    .order("display_order").order("name").order("id");
  if (error) queryError("topics", error);
  return activeTopicTree(data);
}

export async function getQuestions(
  supabase: SupabaseClient,
  sectionId: string,
  topics: Topic[],
  filters: ExplorerFilters,
  cursor: { timestamp: string; id: string; direction: "after" | "before" } | null,
) {
  const backwards = cursor?.direction === "before";
  let query = supabase.from("questions")
    .select("id, title, topic_id, difficulty, question_type, estimated_time_seconds, created_at, topics!inner(name, is_active)")
    .eq("section_id", sectionId).eq("status", "PUBLISHED").eq("topics.is_active", true)
    .order("created_at", { ascending: backwards }).order("id", { ascending: backwards })
    .limit(PAGE_SIZE + 1);

  if (filters.topic) query = query.in("topic_id", descendantIds(topics, filters.topic));
  if (filters.difficulty) query = query.eq("difficulty", filters.difficulty);
  if (filters.type) query = query.eq("question_type", filters.type);
  if (filters.search) {
    const pattern = searchPattern(filters.search);
    query = query.or(`title.ilike.${pattern},question_text.ilike.${pattern}`);
  }
  if (cursor) {
    const op = backwards ? "gt" : "lt";
    query = query.or(`created_at.${op}.${cursor.timestamp},and(created_at.eq.${cursor.timestamp},id.${op}.${cursor.id})`);
  }

  const { data, error } = await query.overrideTypes<ExplorerQuestion[], { merge: false }>();
  if (error) queryError("questions", error);
  const hasExtra = data.length > PAGE_SIZE;
  const questions = data.slice(0, PAGE_SIZE);
  if (backwards) questions.reverse();
  return {
    questions,
    hasPrevious: backwards ? hasExtra : !!cursor,
    hasNext: backwards ? true : hasExtra,
  };
}
