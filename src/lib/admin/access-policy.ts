import type { SupabaseClient } from "@supabase/supabase-js";

type VerifiedUser = {
  supabase: SupabaseClient;
  claims: { sub: string };
};

export async function resolveAdminAccess<T extends VerifiedUser>(
  getUser: () => Promise<T | null>,
): Promise<{ status: "unauthenticated" } | { status: "forbidden" } | { status: "admin"; user: T }> {
  const user = await getUser();
  if (!user) return { status: "unauthenticated" };

  const { data, error } = await user.supabase.from("profiles")
    .select("role").eq("id", user.claims.sub).maybeSingle();
  if (error) {
    console.error(`Could not verify profile role (${error.code || "unknown"}).`);
    throw new Error("Unable to verify your access. Please try again later.");
  }
  if (!data || (data.role !== "ADMIN" && data.role !== "STUDENT")) {
    console.error("Could not verify profile role: profile missing or invalid.");
    throw new Error("Unable to verify your access. Please try again later.");
  }
  return data.role === "ADMIN" ? { status: "admin", user } : { status: "forbidden" };
}
