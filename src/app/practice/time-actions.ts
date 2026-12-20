"use server";

import { getVerifiedUser } from "@/lib/supabase/verified-user";
import { UUID_PATTERN } from "@/lib/practice/question";
import type { PauseResult } from "@/lib/practice/timer-controller";

type ActionResult<T> = { ok: true; value: T } | { ok: false; message: string };
type HeartbeatRow = { accepted: boolean; active_milliseconds: number };
type CompletionRow = { status: string; ended_at: string; active_milliseconds: number };
type ResumedSession = {
  session_id: string;
  status: string;
  started_at: string;
  ended_at: string | null;
  last_activity_at: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validMilliseconds(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function validSequence(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

async function authenticatedClient() {
  const user = await getVerifiedUser();
  return user?.supabase ?? null;
}

export async function activatePracticeQuestion(input: unknown): Promise<ActionResult<number>> {
  if (!isRecord(input) ||
    typeof input.sessionId !== "string" || !UUID_PATTERN.test(input.sessionId) ||
    typeof input.questionId !== "string" || !UUID_PATTERN.test(input.questionId) ||
    typeof input.viewToken !== "string" || !UUID_PATTERN.test(input.viewToken)) {
    return { ok: false, message: "This practice timer request is invalid." };
  }
  const supabase = await authenticatedClient();
  if (!supabase) return { ok: false, message: "Your session has ended. Please sign in again." };

  const { data, error } = await supabase.rpc("activate_practice_question", {
    p_session_id: input.sessionId,
    p_question_id: input.questionId,
    p_view_token: input.viewToken,
  });
  if (error) {
    console.error(`Could not activate practice timer (${error.code || "unknown"}).`);
    return { ok: false, message: error.code === "P0002"
      ? "This question is no longer available for practice."
      : "Could not start the practice timer. Please try again." };
  }
  if (!validMilliseconds(data)) {
    console.error("Practice timer activation returned an invalid duration.");
    return { ok: false, message: "Could not start the practice timer. Please try again." };
  }
  return { ok: true, value: data };
}

export async function heartbeatPracticeQuestion(input: unknown): Promise<ActionResult<HeartbeatRow>> {
  if (!isRecord(input) ||
    typeof input.sessionId !== "string" || !UUID_PATTERN.test(input.sessionId) ||
    typeof input.viewToken !== "string" || !UUID_PATTERN.test(input.viewToken) ||
    !validSequence(input.sequence)) {
    return { ok: false, message: "This practice timer update is invalid." };
  }
  const supabase = await authenticatedClient();
  if (!supabase) return { ok: false, message: "Your session has ended. Please sign in again." };

  const { data, error } = await supabase.rpc("heartbeat_practice_question", {
    p_session_id: input.sessionId,
    p_view_token: input.viewToken,
    p_heartbeat_sequence: input.sequence,
  }).single().overrideTypes<HeartbeatRow, { merge: false }>();
  if (error) {
    console.error(`Could not persist practice timer (${error.code || "unknown"}).`);
    return { ok: false, message: "Timer sync failed. Your saved time is safe; it will retry." };
  }
  if (!data || typeof data.accepted !== "boolean" || !validMilliseconds(data.active_milliseconds)) {
    console.error("Practice heartbeat returned an invalid response.");
    return { ok: false, message: "Timer sync failed. Your saved time is safe; it will retry." };
  }
  return { ok: true, value: data };
}

export async function pausePracticeQuestion(input: unknown): Promise<ActionResult<PauseResult>> {
  if (!isRecord(input) ||
    typeof input.sessionId !== "string" || !UUID_PATTERN.test(input.sessionId) ||
    typeof input.viewToken !== "string" || !UUID_PATTERN.test(input.viewToken) ||
    !validSequence(input.sequence)) {
    return { ok: false, message: "This practice timer pause is invalid." };
  }
  const supabase = await authenticatedClient();
  if (!supabase) return { ok: false, message: "Your session has ended. Please sign in again." };

  const { data, error } = await supabase.rpc("pause_practice_question", {
    p_session_id: input.sessionId,
    p_view_token: input.viewToken,
    p_heartbeat_sequence: input.sequence,
  }).single().overrideTypes<PauseResult, { merge: false }>();
  if (error) {
    console.error(`Could not pause practice timer (${error.code || "unknown"}).`);
    return { ok: false, message: "Timer sync failed. Your saved time is safe." };
  }
  const valid = data && (
    (data.status === "PAUSED" && validMilliseconds(data.active_milliseconds) && data.server_heartbeat_sequence === null) ||
    (data.status === "STALE_SEQUENCE" && data.active_milliseconds === null &&
      typeof data.server_heartbeat_sequence === "number" &&
      Number.isSafeInteger(data.server_heartbeat_sequence) && data.server_heartbeat_sequence >= 0) ||
    ((data.status === "TOKEN_MISMATCH" || data.status === "SESSION_INACTIVE" || data.status === "NO_ACTIVE_QUESTION") &&
      data.active_milliseconds === null && data.server_heartbeat_sequence === null)
  );
  if (!data || !valid) {
    console.error("Practice pause returned an invalid response.");
    return { ok: false, message: "Timer sync failed. Your saved time is safe." };
  }
  return { ok: true, value: data };
}

export async function completePracticeSession(input: unknown): Promise<ActionResult<CompletionRow>> {
  if (!isRecord(input) ||
    typeof input.sessionId !== "string" || !UUID_PATTERN.test(input.sessionId)) {
    return { ok: false, message: "This practice session request is invalid." };
  }
  const supabase = await authenticatedClient();
  if (!supabase) return { ok: false, message: "Your session has ended. Please sign in again." };

  const { data, error } = await supabase.rpc("complete_practice_session", {
    p_session_id: input.sessionId,
  }).single().overrideTypes<CompletionRow, { merge: false }>();
  if (error) {
    console.error(`Could not complete practice session (${error.code || "unknown"}).`);
    return { ok: false, message: "Could not end the practice session. Please try again." };
  }
  if (
    !data ||
    data.status !== "COMPLETED" ||
    typeof data.ended_at !== "string" ||
    !validMilliseconds(data.active_milliseconds)
  ) {
    console.error("Practice session completion returned an invalid response.");
    return { ok: false, message: "Could not end the practice session. Please try again." };
  }
  return { ok: true, value: data };
}

export async function resumePracticeSession(input: unknown): Promise<ActionResult<ResumedSession>> {
  if (!isRecord(input) ||
    typeof input.sessionId !== "string" || !UUID_PATTERN.test(input.sessionId)) {
    return { ok: false, message: "This practice session request is invalid." };
  }
  const supabase = await authenticatedClient();
  if (!supabase) return { ok: false, message: "Your session has ended. Please sign in again." };

  const { data, error } = await supabase.rpc("resume_practice_session", {
    p_session_id: input.sessionId,
  }).single().overrideTypes<ResumedSession, { merge: false }>();
  if (error) {
    console.error(`Could not resume practice session (${error.code || "unknown"}).`);
    return {
      ok: false,
      message: error.code === "22023"
        ? "This session is no longer recoverable or another session is active."
        : "Could not resume the practice session. Please try again.",
    };
  }
  if (
    !data ||
    data.session_id !== input.sessionId ||
    data.status !== "ACTIVE" ||
    typeof data.started_at !== "string" ||
    typeof data.last_activity_at !== "string" ||
    data.ended_at !== null
  ) {
    console.error("Practice session resume returned an invalid response.");
    return { ok: false, message: "Could not resume the practice session. Please try again." };
  }
  return { ok: true, value: data };
}
