import Link from "next/link";
import { History } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatAttemptTime, type AttemptHistoryItem } from "@/lib/practice/attempt";

export function AttemptHistory({
  attempts, hasPrevious, hasNext, pageHref, firstPageHref, hasCursor,
}: {
  attempts: AttemptHistoryItem[];
  hasPrevious: boolean;
  hasNext: boolean;
  pageHref: (direction: "after" | "before", attempt: AttemptHistoryItem) => string;
  firstPageHref: string;
  hasCursor: boolean;
}) {
  return (
    <Card id="attempt-history" className="mt-5 gap-0 rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6] shadow-[0_3px_14px_rgba(29,31,51,0.025)] sm:p-6">
      <h2 className="flex items-center gap-2 text-base font-semibold text-[#303146]"><History className="size-4 text-[#8f85dc]" aria-hidden="true" /> Your attempts</h2>
      {attempts.length ? (
        <>
          <p className="mt-2 text-xs text-[#858797]">Newest first · positions are per page</p>
          <ol className="mt-2 divide-y divide-[#f1f0f3]">
            {attempts.map((attempt, index) => (
              <li key={attempt.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3 text-sm">
                <div className="min-w-0">
                  <p className="break-words whitespace-pre-wrap text-[#55576a]"><span className="mr-2 font-semibold text-[#858797]">{index + 1}.</span>{attempt.selected_option_label !== null ? `${attempt.selected_option_label}. ${attempt.selected_option_text}` : attempt.submitted_answer}</p>
                  <time dateTime={attempt.submitted_at} className="mt-1 block text-xs text-[#858797]">{formatAttemptTime(attempt.submitted_at)}</time>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${attempt.is_correct ? "bg-[#ecf8f1] text-[#288157]" : "bg-[#fff0ee] text-[#b8584e]"}`}>{attempt.is_correct ? "Correct" : "Incorrect"}</span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <div className="mt-3 text-sm text-[#858797]">
          <p>{hasCursor ? "No attempts on this page." : "No attempts yet. Submit an answer to start your history."}</p>
          {hasCursor && <Link href={`${firstPageHref}#attempt-history`} className="mt-2 inline-block text-xs font-semibold text-[#5146c7] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">View newest attempts</Link>}
        </div>
      )}
      {(hasPrevious || hasNext) && attempts.length > 0 && (
        <nav aria-label="Attempt history pages" className="mt-3 flex flex-wrap gap-5 border-t border-[#f1f0f3] pt-4 text-xs font-semibold text-[#5146c7]">
          {hasPrevious && <Link href={pageHref("before", attempts[0])} className="hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Newer attempts</Link>}
          {hasNext && <Link href={pageHref("after", attempts[attempts.length - 1])} className="hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Older attempts</Link>}
        </nav>
      )}
    </Card>
  );
}
