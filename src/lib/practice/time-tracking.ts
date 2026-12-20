import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export interface PracticeSessionSummary {
  session_id: string;
  status: "ACTIVE" | "COMPLETED" | "INTERRUPTED";
  started_at: string;
  ended_at: string | null;
  last_activity_at: string;
}

export async function getOrStartPracticeSession(
  supabase: SupabaseClient,
  sectionId: string,
): Promise<PracticeSessionSummary> {
  const { data, error } = await supabase.rpc("start_or_resume_practice_session", {
    p_section_id: sectionId,
  }).single().overrideTypes<PracticeSessionSummary, { merge: false }>();

  if (error) {
    console.error(`Could not start or resume practice session (${error.code || "unknown"}).`);
    throw new Error("Could not start or resume your practice session.");
  }
  if (
    !data ||
    typeof data.session_id !== "string" ||
    !["ACTIVE", "COMPLETED", "INTERRUPTED"].includes(data.status) ||
    typeof data.started_at !== "string" ||
    (data.ended_at !== null && typeof data.ended_at !== "string") ||
    typeof data.last_activity_at !== "string"
  ) {
    console.error("Practice session RPC returned an invalid response.");
    throw new Error("Could not start or resume your practice session.");
  }
  return data;
}
