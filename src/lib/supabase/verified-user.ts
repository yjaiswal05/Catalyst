import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isMissingSession } from "./claims";
import { createClient } from "./server";

export async function getVerifiedUser() {
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error && !isMissingSession(error)) {
    console.error("Could not verify the Supabase session:", error);
    throw new Error("Unable to verify your session. Please try again later.");
  }

  if (!data?.claims?.sub) return null;
  return { supabase, claims: data.claims };
}

export async function requireVerifiedUser() {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  return user;
}
