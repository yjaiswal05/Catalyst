"use client";

import { useActionState, useEffect, useRef } from "react";
import { transitionQuestion } from "@/app/admin/questions/actions";
import type { QuestionLifecycleAction } from "@/lib/admin/lifecycle-result";

const initialState = { error: "", success: "", validationErrors: [] as string[] };

const labels: Record<QuestionLifecycleAction, string> = {
  publish: "Publish",
  archive: "Archive",
  restore: "Restore",
};

export function QuestionLifecycleControl({ questionId, action, compact = false }: {
  questionId: string;
  action: QuestionLifecycleAction;
  compact?: boolean;
}) {
  const [state, formAction, pending] = useActionState(transitionQuestion, initialState);
  const inFlight = useRef(false);

  useEffect(() => {
    if (!pending) inFlight.current = false;
  }, [pending]);

  return (
    <div className="space-y-2">
      <form
        action={formAction}
        onSubmit={(event) => {
          if (inFlight.current) {
            event.preventDefault();
            return;
          }
          const confirmation = action === "publish"
            ? "Publish this question? Students will be able to practice it."
            : action === "archive"
              ? "Archive this question? It will no longer be available for new practice. Existing attempts, bookmarks, and history will be preserved."
              : "Restore this question? It will become available to students for practice.";
          if (!window.confirm(confirmation)) {
            event.preventDefault();
            return;
          }
          inFlight.current = true;
        }}
      >
        <input type="hidden" name="question_id" value={questionId} />
        <input type="hidden" name="action" value={action} />
        <button
          type="submit"
          disabled={pending || !!state.success}
          className={`${compact ? "px-2.5 py-1.5 text-xs" : "px-4 py-2 text-sm"} min-h-10 rounded-lg border border-[#dcdbe5] bg-white font-semibold text-[#5146c7] hover:bg-[#f6f5ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60`}
        >
          {pending ? "Working..." : state.success ? `${labels[action]} complete` : labels[action]}
        </button>
      </form>
      {state.error && <p role="alert" className="max-w-sm text-xs leading-5 text-[#ad5147]">{state.error}</p>}
      {state.validationErrors.length > 0 && (
        <ul className="max-w-sm list-inside list-disc space-y-1 text-xs leading-5 text-[#ad5147]">
          {state.validationErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}
        </ul>
      )}
      {state.success && <p role="status" className="text-xs text-[#226b4a]">{state.success}</p>}
    </div>
  );
}
