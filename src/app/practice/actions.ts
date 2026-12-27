"use server";

import { getVerifiedUser } from "@/lib/supabase/verified-user";
import { validSubmission, type AttemptResult, type SubmissionResponse } from "@/lib/practice/attempt";

export async function submitAnswer(input: unknown): Promise<SubmissionResponse> {
  if (!validSubmission(input)) return { ok: false, message: "Please enter a valid answer and try again." };

  const user = await getVerifiedUser();
  if (!user) return { ok: false, message: "Your session has ended. Please sign in and try again." };

  const { data, error } = await user.supabase.rpc("submit_question_attempt", {
    p_question_id: input.questionId,
    p_request_id: input.requestId,
    p_selected_option_id: input.selectedOptionId,
    p_submitted_answer: input.submittedAnswer?.trim() ?? null,
  }).single().overrideTypes<AttemptResult, { merge: false }>();

  if (error) {
    console.error(`Attempt submission failed (${error.code || "unknown"}).`);
    if (error.code === "22023") return { ok: false, message: "Please enter a valid answer and try again." };
    if (error.code === "P0002") return { ok: false, message: "This question is no longer available for practice." };
    if (error.code === "P0001") return { ok: false, message: "You've submitted answers too quickly. Please wait a moment before trying again." };
    if (error.code === "28000" || error.code === "42501" || error.code === "PGRST301") {
      return { ok: false, message: "Your session has ended. Please sign in and try again." };
    }
    return { ok: false, message: "We couldn't submit your answer. Please try again." };
  }
  if (!data) {
    console.error("Attempt submission returned no result.");
    return { ok: false, message: "We couldn't submit your answer. Please try again." };
  }
  return { ok: true, result: data };
}
