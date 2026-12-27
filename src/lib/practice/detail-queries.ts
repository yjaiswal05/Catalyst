import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { QuestionDetail, QuestionOption, SharedQuestionSet } from "./question";
import { getTopics } from "./queries";

function fail(label: string, error: { code?: string; message: string }): never {
  console.error(`Could not load ${label} (${error.code || "unknown"}): ${error.message}`);
  throw new Error(`Could not load ${label}.`);
}

export async function getQuestionDetail(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase.from("questions")
    .select("id, title, question_text, question_type, difficulty, estimated_time_seconds, question_set_id, display_order, created_at, sections!inner(id, name, slug, is_active), topics!inner(id, name, parent_id, is_active)")
    .eq("id", id).eq("status", "PUBLISHED")
    .eq("sections.is_active", true).eq("topics.is_active", true)
    .maybeSingle().overrideTypes<QuestionDetail, { merge: false }>();
  if (error) fail("question", error);
  if (!data) return null;
  const topics = await getTopics(supabase, data.sections.id);
  if (!topics.some((topic) => topic.id === data.topics.id)) return null;
  return { question: data, topics };
}

export async function getQuestionOptions(supabase: SupabaseClient, id: string): Promise<QuestionOption[]> {
  const { data, error } = await supabase.from("question_options")
    .select("id, option_label, option_text, questions!inner(status, topics!inner(is_active), sections!inner(is_active))")
    .eq("question_id", id).eq("questions.status", "PUBLISHED")
    .eq("questions.topics.is_active", true).eq("questions.sections.is_active", true)
    .order("display_order").order("id")
    .overrideTypes<QuestionOption[], { merge: false }>();
  if (error) fail("question options", error);
  return data;
}

export async function getSharedSet(supabase: SupabaseClient, id: string, sectionId: string, questionId: string): Promise<SharedQuestionSet | null> {
  const { data, error } = await supabase.from("question_sets")
    .select("title, instructions, passage_content, dataset, questions!inner(id, status, topics!inner(is_active), sections!inner(is_active))")
    .eq("id", id).eq("section_id", sectionId).eq("questions.id", questionId)
    .eq("questions.status", "PUBLISHED")
    .eq("questions.topics.is_active", true).eq("questions.sections.is_active", true).maybeSingle()
    .overrideTypes<SharedQuestionSet, { merge: false }>();
  if (error) fail("question set", error);
  return data;
}

export async function getAdjacentQuestion(supabase: SupabaseClient, question: QuestionDetail, direction: "previous" | "next") {
  const inSet = !!question.question_set_id;
  const ascending = inSet ? direction === "next" : direction === "previous";
  const field = inSet ? "display_order" : "created_at";
  const value = inSet ? question.display_order : question.created_at;
  const op = ascending ? "gt" : "lt";
  let query = supabase.from("questions")
    .select("id, topics!inner(is_active), sections!inner(is_active)")
    .eq("section_id", question.sections.id).eq("status", "PUBLISHED")
    .eq("topics.is_active", true).eq("sections.is_active", true)
    .or(`${field}.${op}.${value},and(${field}.eq.${value},id.${op}.${question.id})`)
    .order(field, { ascending }).order("id", { ascending }).limit(1);
  if (question.question_set_id) query = query.eq("question_set_id", question.question_set_id);
  const { data, error } = await query;
  if (error) fail("question navigation", error);
  return data[0]?.id ?? null;
}
