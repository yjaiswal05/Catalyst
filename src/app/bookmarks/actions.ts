"use server";

import { revalidatePath } from "next/cache";
import { UUID_PATTERN } from "@/lib/practice/question";
import { getVerifiedUser } from "@/lib/supabase/verified-user";

export async function setBookmark(questionId: string, saved: boolean) {
  if (typeof questionId !== "string" || !UUID_PATTERN.test(questionId) || typeof saved !== "boolean") {
    return { ok: false, message: "Invalid bookmark request." };
  }
  const user = await getVerifiedUser();
  if (!user) return { ok: false, message: "Your session has ended. Please sign in again." };
  const { error } = saved
    ? await user.supabase.from("question_bookmarks").insert({ student_id: user.claims.sub, question_id: questionId })
    : await user.supabase.from("question_bookmarks").delete().eq("student_id", user.claims.sub).eq("question_id", questionId);
  if (error && !(saved && error.code === "23505")) {
    console.error(`Bookmark request failed (${error.code || "unknown"}).`);
    return { ok: false, message: "Could not update this bookmark. It may no longer be available." };
  }
  revalidatePath("/bookmarks");
  revalidatePath(`/practice/${questionId}`);
  return { ok: true, message: saved ? "Bookmark saved." : "Bookmark removed." };
}
