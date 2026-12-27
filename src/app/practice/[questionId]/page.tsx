import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpen, Clock3, Layers3 } from "lucide-react";
import { Sidebar } from "@/components/dashboard/sidebar";
import { SignOut } from "@/components/dashboard/sign-out";
import { AnswerInput } from "@/components/practice/answer-input";
import { BookmarkButton } from "@/components/practice/bookmark-button";
import { AttemptHistory } from "@/components/practice/attempt-history";
import { PracticeTimer } from "@/components/practice/practice-timer";
import { DatasetRenderer } from "@/components/practice/dataset-renderer";
import { QuestionStem } from "@/components/practice/question-display";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getAdjacentQuestion, getQuestionDetail, getQuestionOptions, getSharedSet } from "@/lib/practice/detail-queries";
import { getAttemptHistory } from "@/lib/practice/attempt-queries";
import { parseCursor } from "@/lib/practice/filters";
import { formatTime, questionTitle, UUID_PATTERN } from "@/lib/practice/question";
import { requireVerifiedUser } from "@/lib/supabase/verified-user";
import { isBookmarked } from "@/lib/progress/data";
import { getOrStartPracticeSession } from "@/lib/practice/time-tracking";
import type { Difficulty, Topic } from "@/types/practice";

export const metadata = { title: "Question practice" };

type SearchParams = Record<string, string | string[] | undefined>;

const difficultyClasses: Record<Difficulty, string> = {
  EASY: "bg-[#ecf8f1] text-[#226b4a]",
  MEDIUM: "bg-[#fff6e8] text-[#945a17]",
  HARD: "bg-[#fff0ee] text-[#a24e45]",
};

const cardClass = "min-w-0 gap-0 rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6] shadow-[0_3px_14px_rgba(29,31,51,0.025)] sm:p-6";

function explorerQuery(params: SearchParams, section: string) {
  const result = new URLSearchParams();
  for (const key of ["section", "topic", "difficulty", "type", "q", "after", "before"]) {
    const value = params[key];
    if (typeof value === "string" && value.length <= 500 && value) result.set(key, value);
  }
  if (!result.has("section")) result.set("section", section);
  return result.toString();
}

function topicPath(topics: Topic[], currentId: string) {
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  const visited = new Set<string>();
  const names: string[] = [];
  let id: string | null = currentId;
  while (id && !visited.has(id)) {
    visited.add(id);
    const topic = byId.get(id);
    if (!topic) break;
    names.unshift(topic.name);
    id = topic.parent_id;
  }
  return names;
}

export default function QuestionPage({ params, searchParams }: {
  params: Promise<{ questionId: string }>;
  searchParams: Promise<SearchParams>;
}) {
  return (
    <div className="min-h-screen bg-[#f8f8f6] text-[#292b3e] lg:flex">
      <a href="#main-content" className="sr-only z-50 rounded-md bg-white px-4 py-2 text-sm text-indigo-700 focus:not-sr-only focus:absolute focus:top-2 focus:left-2">Skip to content</a>
      <Sidebar active="practice" />
      <div className="min-w-0 flex-1">
        <header className="flex min-h-[82px] items-center justify-between gap-4 border-b border-[#eae9e6] bg-white/70 px-5 py-4 sm:px-8 lg:px-10">
          <div><p className="text-[11px] font-medium text-[#686a7c]">Workspace / Practice / <span className="text-[#686a7c]">Question</span></p><p className="mt-1 text-base font-semibold tracking-[-0.025em] text-[#303146]">Question practice</p></div>
          <SignOut />
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1440px] px-5 py-7 outline-none sm:px-8 lg:px-10 lg:py-9">
          <Suspense fallback={<p role="status" className="rounded-2xl border border-[#eae9e6] bg-white p-6 text-sm text-[#686a7c]">Loading question...</p>}>
            <QuestionContent params={params} searchParams={searchParams} />
          </Suspense>
        </main>
      </div>
    </div>
  );
}

async function QuestionContent({ params, searchParams }: {
  params: Promise<{ questionId: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { supabase, claims } = await requireVerifiedUser();
  const { questionId } = await params;
  if (!UUID_PATTERN.test(questionId)) notFound();
  const detail = await getQuestionDetail(supabase, questionId);
  if (!detail) notFound();
  const { question, topics } = detail;

  const search = await searchParams;
  const after = typeof search.attemptAfter === "string" ? parseCursor(search.attemptAfter) : null;
  const before = typeof search.attemptBefore === "string" ? parseCursor(search.attemptBefore) : null;
  const cursor = after ? { ...after, direction: "after" as const } : before ? { ...before, direction: "before" as const } : null;
  const [options, sharedSet, previous, next, history, bookmarked, practiceSession] = await Promise.all([
    question.question_type === "MCQ" ? getQuestionOptions(supabase, question.id) : Promise.resolve([]),
    question.question_set_id ? getSharedSet(supabase, question.question_set_id, question.sections.id, question.id) : Promise.resolve(null),
    getAdjacentQuestion(supabase, question, "previous"),
    getAdjacentQuestion(supabase, question, "next"),
    getAttemptHistory(supabase, claims.sub, question.id, cursor),
    isBookmarked(supabase, claims.sub, question.id),
    getOrStartPracticeSession(supabase, question.sections.id),
  ]);
  const context = explorerQuery(search, question.sections.slug);
  const topicNames = topicPath(topics, question.topics.id);
  const navHref = (id: string) => `/practice/${id}?${context}`;
  const title = questionTitle(question.title, question.topics.name, question.id);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <Link href={`/practice?${context}`} className="inline-flex min-h-10 items-center gap-2 px-2 text-xs font-semibold text-[#696b80] hover:text-[#5146c7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"><ArrowLeft className="size-4" aria-hidden="true" /> Back to explorer</Link>
        <BookmarkButton key={question.id} questionId={question.id} initialSaved={bookmarked} />
      </div>
      <div className="mb-6">
        <p className="text-[10px] font-bold tracking-[0.15em] text-[#686a7c] uppercase">{question.sections.name} <span aria-hidden="true">/</span> {topicNames.join(" / ") || question.topics.name}</p>
        <h1 className="mt-2 text-2xl leading-tight font-semibold tracking-[-0.04em] break-words text-[#24263a] sm:text-[30px]">{title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#686a7c]">
          <Badge className={difficultyClasses[question.difficulty]}>{question.difficulty.charAt(0) + question.difficulty.slice(1).toLowerCase()}</Badge>
          <span className="font-semibold">{question.question_type}</span>
          {question.estimated_time_seconds && <span className="inline-flex items-center gap-1"><Clock3 className="size-3.5" aria-hidden="true" /> Estimated {formatTime(question.estimated_time_seconds)}</span>}
        </div>
      </div>
      <div className={`grid items-start gap-5 ${question.question_set_id ? "xl:grid-cols-2" : ""}`}>
        {question.question_set_id && (
          <Card className={cardClass}>
            {sharedSet ? (
              <>
                <div className="flex items-start gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#f0edff] text-[#6758d6]"><BookOpen className="size-4" aria-hidden="true" /></span><div className="min-w-0"><p className="text-[10px] font-bold tracking-[0.13em] text-[#686a7c] uppercase">Shared question set</p><h2 className="mt-1 text-base font-semibold break-words text-[#303146]">{sharedSet.title}</h2></div></div>
                {sharedSet.instructions && <div className="mt-5"><h3 className="text-xs font-semibold text-[#55576a]">Instructions</h3><p className="mt-2 text-sm leading-7 break-words whitespace-pre-wrap text-[#686a7c]">{sharedSet.instructions}</p></div>}
                {sharedSet.passage_content?.trim() && <div className="mt-5 border-t border-[#f1f0f3] pt-5"><h3 className="text-xs font-semibold text-[#55576a]">Passage</h3><p className="mt-2 text-sm leading-7 break-words whitespace-pre-wrap text-[#55576a]">{sharedSet.passage_content}</p></div>}
                {sharedSet.dataset !== null && <div className="mt-5 min-w-0 border-t border-[#f1f0f3] pt-5"><h3 className="mb-3 text-xs font-semibold text-[#55576a]">Dataset</h3><DatasetRenderer dataset={sharedSet.dataset} /></div>}
                {!sharedSet.passage_content?.trim() && sharedSet.dataset === null && <p className="mt-5 rounded-xl bg-[#f8f7fd] p-4 text-sm text-[#686a7c]">No passage or dataset is available for this set.</p>}
              </>
            ) : <p role="status" className="text-sm leading-6 text-[#986832]">The shared question set is currently unavailable.</p>}
          </Card>
        )}
        <Card className={cardClass}>
          <p className="text-[10px] font-bold tracking-[0.13em] text-[#686a7c] uppercase">Question</p>
          <div className="mt-4">
            <PracticeTimer
              key={question.id}
              sessionId={practiceSession.session_id}
              questionId={question.id}
            />
          </div>
          <div className="mt-3"><QuestionStem text={question.question_text} /></div>
          <div className="mt-6 border-t border-[#f1f0f3] pt-6"><AnswerInput key={question.id} questionId={question.id} type={question.question_type} options={options} firstPageHref={navHref(question.id)} historyPaginated={!!cursor} /></div>
        </Card>
      </div>
      <AttemptHistory {...history} hasCursor={!!cursor} firstPageHref={navHref(question.id)} pageHref={(direction, attempt) => {
        const query = new URLSearchParams(context);
        query.set(direction === "after" ? "attemptAfter" : "attemptBefore", `${attempt.submitted_at}|${attempt.id}`);
        return `/practice/${question.id}?${query}#attempt-history`;
      }} />
      <nav aria-label={question.question_set_id ? "Question set navigation" : "Question navigation"} className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eae9e6] bg-white px-5 py-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#686a7c]"><Layers3 className="size-4 text-[#6558c8]" aria-hidden="true" />{question.question_set_id ? "Questions in this set" : `${question.sections.name} questions`}</div>
        <div className="flex items-center gap-4">
          {previous ? <Link href={navHref(previous)} prefetch={false} className="inline-flex min-h-10 items-center gap-1 px-2 text-xs font-semibold text-[#5146c7] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"><ArrowLeft className="size-3.5" aria-hidden="true" /> Previous</Link> : <span className="inline-flex min-h-10 items-center px-2 text-xs text-[#686a7c]">Previous</span>}
          {next ? <Link href={navHref(next)} prefetch={false} className="inline-flex min-h-10 items-center gap-1 px-2 text-xs font-semibold text-[#5146c7] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Next <ArrowRight className="size-3.5" aria-hidden="true" /></Link> : <span className="inline-flex min-h-10 items-center px-2 text-xs text-[#686a7c]">Next</span>}
        </div>
      </nav>
    </>
  );
}
