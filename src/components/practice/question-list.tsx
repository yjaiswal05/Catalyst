import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, Clock3 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { filterParams } from "@/lib/practice/filters";
import { formatTime, questionTitle } from "@/lib/practice/question";
import type { ExplorerFilters, ExplorerQuestion, Section } from "@/types/practice";

const difficultyClasses = {
  EASY: "bg-[#ecf8f1] text-[#226b4a]",
  MEDIUM: "bg-[#fff6e8] text-[#945a17]",
  HARD: "bg-[#fff0ee] text-[#a24e45]",
};

function pageHref(filters: ExplorerFilters, direction: "before" | "after", question: ExplorerQuestion) {
  const params = filterParams(filters);
  params.set(direction, `${question.created_at}|${question.id}`);
  return `/practice?${params.toString()}`;
}

export function QuestionList({ questions, section, filters, hasPrevious, hasNext, hasCursor, returnQuery }: {
  questions: ExplorerQuestion[];
  section: Section;
  filters: ExplorerFilters;
  hasPrevious: boolean;
  hasNext: boolean;
  hasCursor: boolean;
  returnQuery: string;
}) {
  return (
    <section aria-labelledby="questions-heading" className="mt-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><p className="mb-1.5 text-[10px] font-bold tracking-[0.15em] text-[#686a7c] uppercase">Your question bank</p><h2 id="questions-heading" className="text-xl font-semibold tracking-[-0.035em] text-[#24263a]">Explore questions</h2></div>
        <p className="text-xs text-[#686a7c]">{questions.length} {questions.length === 1 ? "question" : "questions"} on this page</p>
      </div>
      <Card className="gap-0 rounded-2xl bg-white py-0 ring-1 ring-[#eae9e6] shadow-[0_3px_14px_rgba(29,31,51,0.025)]">
        {questions.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="flex size-11 items-center justify-center rounded-xl bg-[#f1efff] text-[#6558c8]"><BookOpen className="size-5" aria-hidden="true" /></span>
            <h3 className="mt-4 text-sm font-semibold text-[#34364a]">No questions found</h3>
            <p className="mt-1.5 max-w-sm text-xs leading-5 text-[#686a7c]">There are no published questions matching these filters. Try another section or adjust your filters.</p>
            {hasCursor && <Link href={`/practice?${filterParams(filters)}`} className="mt-4 text-xs font-semibold text-[#5146c7] hover:underline">Return to first page</Link>}
          </div>
        ) : (
          <ul className="divide-y divide-[#f1f0f2]">
            {questions.map((question) => (
              <li key={question.id}>
                <Link href={`/practice/${question.id}?${returnQuery}`} prefetch={false} className="group flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-[#faf9ff] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-indigo-600 sm:px-6">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#35374a] group-hover:text-[#5146c7]">{questionTitle(question.title, question.topics.name, question.id)}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#686a7c]">
                      <span>{section.name}</span><span aria-hidden="true">·</span><span>{question.topics.name}</span>
                      <Badge className={difficultyClasses[question.difficulty]}>{question.difficulty.charAt(0) + question.difficulty.slice(1).toLowerCase()}</Badge>
                      <span className="font-medium">{question.question_type}</span>
                      {question.estimated_time_seconds && <span className="inline-flex items-center gap-1"><Clock3 className="size-3.5" aria-hidden="true" />{formatTime(question.estimated_time_seconds)}</span>}
                    </div>
                  </div>
                  <ArrowRight className="size-4 shrink-0 text-[#686a7c] group-hover:text-[#6558d6]" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {questions.length > 0 && (
          <nav aria-label="Question pages" className="flex items-center justify-between gap-3 border-t border-[#f1f0f2] px-5 py-4">
            {hasPrevious ? <Link href={pageHref(filters, "before", questions[0])} prefetch={false} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-xs font-semibold text-[#5146c7] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"><ArrowLeft className="size-3.5" aria-hidden="true" /> Previous</Link> : <span className="inline-flex min-h-10 items-center px-2 text-xs text-[#686a7c]">Previous</span>}
            {hasNext ? <Link href={pageHref(filters, "after", questions[questions.length - 1])} prefetch={false} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-xs font-semibold text-[#5146c7] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Next <ArrowRight className="size-3.5" aria-hidden="true" /></Link> : <span className="inline-flex min-h-10 items-center px-2 text-xs text-[#686a7c]">Next</span>}
          </nav>
        )}
      </Card>
    </section>
  );
}
