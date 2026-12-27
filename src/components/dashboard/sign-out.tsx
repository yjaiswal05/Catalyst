"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function SignOut() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    setPending(true);
    setError("");
    try {
      const { error: signOutError } = await createClient().auth.signOut();
      if (signOutError) {
        setError("Could not sign out. Please try again.");
        console.error("Sign out failed:", signOutError);
        return;
      }
      router.replace("/login");
      router.refresh();
    } catch (caught) {
      console.error("Sign out failed:", caught);
      setError("Could not sign out. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button type="button" onClick={signOut} disabled={pending} className="inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-[#6d6f80] hover:bg-[#f1f0fa] hover:text-[#5146c9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60">
        <LogOut className="size-4" aria-hidden="true" /> {pending ? "Signing out..." : "Sign out"}
      </button>
      {error && <p role="alert" className="mt-1 max-w-48 text-xs text-[#994837]">{error}</p>}
    </div>
  );
}
