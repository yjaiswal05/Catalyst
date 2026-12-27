"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { resumePracticeSession } from "@/app/practice/time-actions";

export function ResumePracticeSessionButton({ sessionId }: { sessionId: string }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  async function resume() {
    if (pending) return;
    setPending(true);
    setMessage("");
    try {
      const result = await resumePracticeSession({ sessionId });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      router.push("/practice");
    } catch {
      console.error("Practice session resume request failed.");
      setMessage("Could not resume the session. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={resume}
        disabled={pending}
        className="min-h-10 rounded-lg border border-[#c7c1f1] bg-white px-3 text-xs font-semibold text-[#5146c7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-50"
      >
        {pending ? "Resuming..." : "Resume"}
      </button>
      {message && <p role="alert" className="mt-1 text-[11px] text-[#ad5147]">{message}</p>}
    </div>
  );
}
