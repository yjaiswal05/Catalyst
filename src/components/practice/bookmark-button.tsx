"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark } from "lucide-react";
import { setBookmark } from "@/app/bookmarks/actions";

export function BookmarkButton({ questionId, initialSaved }: { questionId: string; initialSaved: boolean }) {
  const [saved, setSaved] = useState(initialSaved);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  async function toggle() {
    if (pending) return;
    setPending(true);
    setMessage("");
    try {
      const result = await setBookmark(questionId, !saved);
      setMessage(result.message);
      if (result.ok) {
        setSaved(!saved);
        router.refresh();
      }
    } catch {
      console.error("Bookmark request failed.");
      setMessage("Could not update this bookmark. Please try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div>
      <button type="button" aria-pressed={saved} disabled={pending} onClick={toggle} className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-50 ${saved ? "border-[#c7c1f1] bg-[#f1efff] text-[#5146c7]" : "border-[#e5e4eb] bg-white text-[#686a7c]"}`}>
        <Bookmark className={`size-4 ${saved ? "fill-current" : ""}`} aria-hidden="true" /> {pending ? "Saving..." : saved ? "Remove bookmark" : "Bookmark"}
      </button>
      <p role="status" className="mt-1 text-xs text-[#686a7c]">{message}</p>
    </div>
  );
}
