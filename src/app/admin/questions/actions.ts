"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminAccess } from "@/lib/admin/authorization";
import { parseQuestion, parseQuestionSet } from "@/lib/admin/editor-validation";
import { parseQuestionLifecycleResult, type QuestionLifecycleAction } from "@/lib/admin/lifecycle-result";
import { UUID_PATTERN } from "@/lib/practice/question";

export type EditorState = { error: string };
export type LifecycleState = { error: string; success: string; validationErrors: string[] };

export async function saveQuestion(_state: EditorState, form: FormData): Promise<EditorState> {
  const access = await getAdminAccess();
  if (access.status !== "admin") return { error: "Admin authorization required." };
  const parsed = parseQuestion(form);
  if (!parsed.ok) return { error: parsed.message };
  const { error } = await access.user.supabase.rpc("save_admin_question", { p_data: parsed.data });
  if (error) {
    console.error(`Could not save draft question (${error.code || "unknown"}).`);
    return { error: "Could not save this draft. Check that the topic and set match the section, the question is still a draft, and it has no attempts." };
  }
  revalidatePath("/admin/questions");
  revalidatePath("/admin");
  redirect("/admin/questions?saved=question");
}

export async function saveQuestionSet(_state: EditorState, form: FormData): Promise<EditorState> {
  const access = await getAdminAccess();
  if (access.status !== "admin") return { error: "Admin authorization required." };
  const parsed = parseQuestionSet(form);
  if (!parsed.ok) return { error: parsed.message };
  const { error } = await access.user.supabase.rpc("save_admin_question_set", { p_data: parsed.data });
  if (error) {
    console.error(`Could not save draft question set (${error.code || "unknown"}).`);
    return { error: "Could not save this set. Check the section and confirm that it has no published or archived questions." };
  }
  revalidatePath("/admin/questions/sets");
  redirect("/admin/questions/sets?saved=1");
}

export async function transitionQuestion(_state: LifecycleState, form: FormData): Promise<LifecycleState> {
  const access = await getAdminAccess();
  if (access.status !== "admin") {
    return { error: "Admin authorization required.", success: "", validationErrors: [] };
  }

  const questionId = form.get("question_id");
  const action = form.get("action");
  if (typeof questionId !== "string" || !UUID_PATTERN.test(questionId) ||
      (action !== "publish" && action !== "archive" && action !== "restore")) {
    return { error: "Invalid question lifecycle request.", success: "", validationErrors: [] };
  }

  const lifecycleAction: QuestionLifecycleAction = action;
  const { data, error } = await access.user.supabase.rpc("admin_question_lifecycle", {
    p_question_id: questionId,
    p_action: lifecycleAction,
  });
  if (error) {
    console.error(`Could not ${lifecycleAction} question (${error.code || "unknown"}).`);
    return { error: "The question could not be changed. Refresh the review and verify its current status.", success: "", validationErrors: [] };
  }

  const result = parseQuestionLifecycleResult(data);
  if (!result) {
    console.error("Question lifecycle RPC returned an invalid response.");
    return { error: "The question could not be changed. Please refresh and try again.", success: "", validationErrors: [] };
  }
  if (result.errors.length > 0) {
    return {
      error: "The question was not changed. Resolve these validation issues and review it again.",
      success: "",
      validationErrors: result.errors,
    };
  }

  const expectedStatus = lifecycleAction === "archive" ? "ARCHIVED" : "PUBLISHED";
  if (result.status !== expectedStatus) {
    return { error: "The question status changed unexpectedly. Refresh before continuing.", success: "", validationErrors: [] };
  }

  revalidatePath("/admin/questions");
  revalidatePath(`/admin/questions/review/${questionId}`);
  revalidatePath("/admin");
  revalidatePath("/practice");
  return {
    error: "",
    success: lifecycleAction === "publish" ? "Question published." : lifecycleAction === "archive" ? "Question archived. Existing attempts, bookmarks, and history were preserved." : "Question restored to practice.",
    validationErrors: [],
  };
}
