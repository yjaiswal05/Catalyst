import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { getVerifiedUser } from "@/lib/supabase/verified-user";
import { resolveAdminAccess } from "./access-policy";

export const getAdminAccess = cache(() => resolveAdminAccess(getVerifiedUser));

export async function requireAdmin() {
  const access = await getAdminAccess();
  if (access.status === "unauthenticated") redirect("/login");
  if (access.status === "forbidden") redirect("/dashboard");
  return access.user;
}
