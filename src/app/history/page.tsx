import { Suspense } from "react";
import Link from "next/link";
import { PageShell } from "@/components/progress/page-shell";
import { formatAttemptTime } from "@/lib/practice/attempt";
import { parseCursor } from "@/lib/practice/filters";
import { UUID_PATTERN } from "@/lib/practice/question";
import { getHistory, getProgress } from "@/lib/progress/data";
import { getQuestionPracticeTimes } from "@/lib/progress/time-analytics";
import { formatDuration } from "@/lib/practice/time-format";
import { requireVerifiedUser } from "@/lib/supabase/verified-user";

export const metadata = { title: "Practice history" };

type Search = Record<string, string | string[] | undefined>;
export default function HistoryPage({ searchParams }: { searchParams: Promise<Search> }) {
  return <PageShell title="Practice history" active="history"><Suspense fallback={<p role="status">Loading history...</p>}><HistoryContent searchParams={searchParams} /></Suspense></PageShell>;
}
async function HistoryContent({ searchParams }: { searchParams: Promise<Search> }) {
  const { supabase } = await requireVerifiedUser();
  const search = await searchParams;
  const section = typeof search.section === "string" && UUID_PATTERN.test(search.section) ? search.section : null;
  const topic = typeof search.topic === "string" && UUID_PATTERN.test(search.topic) ? search.topic : null;
  const correct = search.result === "correct" ? true : search.result === "incorrect" ? false : null;
  const cursor = typeof search.after === "string" ? parseCursor(search.after) : null;
  const [history, progress] = await Promise.all([getHistory(supabase, { section, topic, correct, cursor }), getProgress(supabase)]);
  const questionTimes = await getQuestionPracticeTimes(
    supabase,
    [...new Set(history.items.map((item) => item.question_id))],
  );
  const last = history.items[history.items.length - 1];
  const base = new URLSearchParams();
  if (section) base.set("section", section);
  if (topic) base.set("topic", topic);
  if (correct !== null) base.set("result", correct ? "correct" : "incorrect");
  const older = new URLSearchParams(base);
  if (last) older.set("after", `${last.submitted_at}|${last.attempt_id}`);
  const selectClass = "mt-1 block w-full rounded-lg border border-[#e5e4eb] bg-white px-3 py-2 text-sm";
  return <>
    <form className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl bg-white p-4">
      <label className="min-w-40 flex-1 text-xs font-semibold">Section<select name="section" defaultValue={section ?? ""} className={selectClass}><option value="">All sections</option>{progress.sections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="min-w-40 flex-1 text-xs font-semibold">Topic<select name="topic" defaultValue={topic ?? ""} className={selectClass}><option value="">All topics</option>{progress.topics.map((item) => <option key={item.id} value={item.id}>{item.section} · {item.name}</option>)}</select></label>
      <label className="min-w-32 flex-1 text-xs font-semibold">Result<select name="result" defaultValue={correct === null ? "" : correct ? "correct" : "incorrect"} className={selectClass}><option value="">All results</option><option value="correct">Correct</option><option value="incorrect">Incorrect</option></select></label>
      <button className="min-h-10 rounded-lg bg-[#5146c7] px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Apply filters</button>
    </form>
    <p className="mb-4 text-xs text-[#686a7c]">Questions use their current section and topic. Answer and explanation are saved snapshots.</p>
    {history.items.length ? <ol className="space-y-3">{history.items.map((item) => <li key={item.attempt_id} className="rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6]">
      <div className="flex flex-wrap justify-between gap-3"><div className="min-w-0"><p className="text-xs text-[#686a7c]">{item.section_name} · {item.parent_topic_name ? `${item.parent_topic_name} / ` : ""}{item.topic_name}</p>{item.question_visible ? <Link href={`/practice/${item.question_id}`} className="mt-1 inline-block font-semibold break-words text-[#5146c7] hover:underline">{item.question_title || "Untitled question"}</Link> : <p className="mt-1 font-semibold">Question unavailable</p>}<time dateTime={item.submitted_at} className="mt-1 block text-xs text-[#686a7c]">{formatAttemptTime(item.submitted_at)}</time></div><span className={`self-start rounded-full px-2.5 py-1 text-xs font-semibold ${item.is_correct ? "bg-[#ecf8f1] text-[#226b4a]" : "bg-[#fff0ee] text-[#a24e45]"}`}>{item.is_correct ? "Correct" : "Incorrect"}</span></div>
      <p className="mt-3 text-sm break-words whitespace-pre-wrap"><span className="font-semibold">Your answer: </span>{item.selected_option_label !== null ? `${item.selected_option_label}. ${item.selected_option_text}` : item.submitted_answer}</p>
      <p className="mt-2 text-xs text-[#686a7c]">
        Total active time on this question: {formatDuration(questionTimes.get(item.question_id)?.active_milliseconds ?? null) ?? "Not recorded"}
      </p>
      <details className="mt-3 text-sm"><summary className="inline-flex min-h-10 cursor-pointer items-center font-semibold text-[#5146c7]">Explanation and solution</summary><p className="mt-3 leading-6 break-words whitespace-pre-wrap text-[#686a7c]">{item.explanation?.trim() || "No explanation was saved for this attempt."}</p>{item.solution_steps !== null && <pre className="mt-3 overflow-x-auto rounded-lg bg-[#f8f7fd] p-3 text-xs leading-6 break-all whitespace-pre-wrap">{JSON.stringify(item.solution_steps, null, 2)}</pre>}</details>
    </li>)}</ol> : <p className="rounded-2xl bg-white p-5 text-sm text-[#686a7c]">No attempts found. Try changing the filters or submit an answer in practice.</p>}
    {(cursor || history.hasMore) && <nav aria-label="History pages" className="mt-5 flex flex-wrap gap-5 text-sm font-semibold text-[#5146c7]">{cursor && <Link className="inline-flex min-h-10 items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" href={`/history?${base}`}>Newest attempts</Link>}{history.hasMore && last && <Link className="inline-flex min-h-10 items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" href={`/history?${older}`}>Older attempts</Link>}</nav>}
  </>;
}
