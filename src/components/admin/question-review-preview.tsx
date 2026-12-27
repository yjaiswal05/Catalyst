import Link from "next/link";
import { DatasetRenderer } from "@/components/practice/dataset-renderer";
import { QuestionOptionContent, QuestionStem } from "@/components/practice/question-display";
import { QuestionLifecycleControl } from "./question-lifecycle-control";
import type { QuestionStatus } from "@/lib/admin/lifecycle-result";
import { formatTime, questionTitle } from "@/lib/practice/question";
import { Badge } from "@/components/ui/badge";
import { Clock3 } from "lucide-react";

type Option = { id: string; option_label: string; option_text: string };
type Answer = { correct_option_id: string | null; correct_answer: string | null; explanation: string | null; solution_steps: unknown };

export type ReviewQuestion = {
  id: string;
  title: string | null;
  question_text: string;
  question_type: "MCQ" | "TITA";
  difficulty: string;
  estimated_time_seconds: number | null;
  status: QuestionStatus;
  section: string;
  topic: string;
  topicName: string;
  options: Option[];
  answer: Answer | null;
  validationErrors: string[];
};

const card = "min-w-0 rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6] sm:p-7";
const statusClass: Record<QuestionStatus, string> = {
  DRAFT: "bg-[#fff6e8] text-[#986832]",
  PUBLISHED: "bg-[#ecf8f1] text-[#226b4a]",
  ARCHIVED: "bg-[#f1f0f3] text-[#686a7c]",
};
const difficultyClass: Record<string, string> = {
  EASY: "bg-[#ecf8f1] text-[#226b4a]",
  MEDIUM: "bg-[#fff6e8] text-[#945a17]",
  HARD: "bg-[#fff0ee] text-[#a24e45]",
};

function SolutionSteps({ value }: { value: unknown }) {
  if (value == null) return <p className="mt-2 text-sm text-[#686a7c]">No solution steps provided.</p>;
  if (Array.isArray(value) && value.every((step) => typeof step === "string")) {
    return <ol className="mt-2 list-inside list-decimal space-y-1 text-sm leading-6 break-words text-[#686a7c]">{value.map((step, index) => <li key={index}>{step}</li>)}</ol>;
  }
  return <pre className="mt-2 max-w-full overflow-x-auto rounded-lg bg-[#f8f7fd] p-3 text-xs leading-6 break-all whitespace-pre-wrap text-[#55536b]">{JSON.stringify(value, null, 2)}</pre>;
}

function ReviewQuestionCard({ question }: { question: ReviewQuestion }) {
  const correctOption = question.options.find((option) => option.id === question.answer?.correct_option_id);
  return (
    <article id={`question-${question.id}`} className={card}>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <p className="font-mono text-[11px] text-[#686a7c]">{question.id}</p>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass[question.status]}`}>{question.status}</span>
      </header>

      <section aria-label="Student preview" className="mt-6 rounded-xl border border-[#eae9ef] bg-[#fcfcfd] p-4 sm:p-5">
        <div className="mb-6">
          <p className="text-[10px] font-bold tracking-[0.15em] text-[#686a7c] uppercase">{question.section} <span aria-hidden="true">/</span> {question.topic}</p>
          <h3 className="mt-2 text-2xl leading-tight font-semibold tracking-[-0.04em] break-words text-[#24263a] sm:text-[30px]">{questionTitle(question.title, question.topicName, question.id)}</h3>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#686a7c]">
            <Badge className={difficultyClass[question.difficulty] ?? "bg-[#f1f0f3] text-[#686a7c]"}>{question.difficulty.charAt(0) + question.difficulty.slice(1).toLowerCase()}</Badge>
            <span className="font-semibold">{question.question_type}</span>
            {question.estimated_time_seconds && <span className="inline-flex items-center gap-1"><Clock3 className="size-3.5" aria-hidden="true" /> Estimated {formatTime(question.estimated_time_seconds)}</span>}
          </div>
        </div>
        <p className="text-[10px] font-bold tracking-[0.13em] text-[#686a7c] uppercase">Question</p>
        <div className="mt-3"><QuestionStem text={question.question_text} /></div>
        {question.question_type === "MCQ" ? (
          question.options.length > 0 ? (
            <fieldset disabled className="mt-6 border-t border-[#f1f0f3] pt-6">
              <legend className="text-sm font-semibold text-[#414356]">Choose one option</legend>
              <div className="mt-3 space-y-2.5">
                {question.options.map((option) => (
                  <label key={option.id} className="flex items-start gap-3 rounded-xl border border-[#eae9ef] bg-white p-4">
                    <input tabIndex={-1} type="radio" name={`preview-${question.id}`} className="mt-0.5 size-4 shrink-0 accent-[#5146c9]" />
                    <span className="min-w-0 text-sm leading-6 break-words text-[#55576a]">
                      <QuestionOptionContent label={option.option_label} text={option.option_text} />
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : <p className="mt-4 text-sm text-[#ad5147]">No options are available.</p>
        ) : (
          <div className="mt-6 border-t border-[#f1f0f3] pt-6">
            <label htmlFor={`preview-answer-${question.id}`} className="text-sm font-semibold text-[#414356]">Your numeric answer</label>
            <input id={`preview-answer-${question.id}`} disabled inputMode="decimal" maxLength={128} placeholder="Enter a number, e.g. -2.5" className="mt-3 block h-11 w-full max-w-sm rounded-lg border border-[#e5e4eb] bg-white px-3 text-sm text-[#686a7c]" />
            <p className="mt-2 text-xs text-[#686a7c]">Use an integer or decimal, with an optional + or - sign.</p>
          </div>
        )}
      </section>

      <section aria-label="Admin answer review" className="mt-5 rounded-xl bg-[#f8f7fd] p-4 sm:p-5">
        <h4 className="text-sm font-semibold text-[#414356]">Admin-only answer review</h4>
        {question.question_type === "MCQ" ? (
          <p className="mt-3 text-sm leading-6 text-[#55576a]">
            <span className="font-semibold">Correct option: </span>
            {correctOption ? <><QuestionOptionContent label={correctOption.option_label} text={correctOption.option_text} /></> : "Missing or invalid"}
          </p>
        ) : (
          <p className="mt-3 text-sm leading-6 text-[#55576a]"><span className="font-semibold">Correct numeric answer: </span>{question.answer?.correct_answer ?? "Missing"}</p>
        )}
        <h5 className="mt-4 text-xs font-semibold text-[#55576a]">Explanation</h5>
        <p className="mt-1 text-sm leading-6 break-words whitespace-pre-wrap text-[#686a7c]">{question.answer?.explanation?.trim() || "No explanation provided."}</p>
        <h5 className="mt-4 text-xs font-semibold text-[#55576a]">Solution steps</h5>
        <SolutionSteps value={question.answer?.solution_steps} />
      </section>

      {question.validationErrors.length > 0 && (
        <section aria-label="Publication validation errors" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4">
          <h4 className="text-sm font-semibold text-red-900">Cannot publish or restore yet</h4>
          <ul className="mt-2 list-inside list-disc space-y-1 text-sm leading-6 text-red-800">
            {question.validationErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}
          </ul>
          {question.status === "DRAFT" && <Link href={`/admin/questions/editor?id=${question.id}`} className="mt-3 inline-block text-sm font-semibold text-indigo-700 underline">Return to editor and correct this question</Link>}
        </section>
      )}

      <footer className="mt-5 flex flex-wrap items-start gap-3 border-t border-[#f0eff3] pt-5">
        {question.status === "DRAFT" && <>
          <Link href={`/admin/questions/editor?id=${question.id}`} className="rounded-lg border border-[#dcdbe5] bg-white px-4 py-2 text-sm font-semibold text-[#5146c7] hover:bg-[#f6f5ff]">Edit draft</Link>
          <QuestionLifecycleControl questionId={question.id} action="publish" />
        </>}
        {question.status === "PUBLISHED" && <>
          <p className="mr-auto max-w-lg text-xs leading-5 text-[#686a7c]">Archiving stops new practice access. Existing attempts, bookmarks, and history remain.</p>
          <QuestionLifecycleControl questionId={question.id} action="archive" />
        </>}
        {question.status === "ARCHIVED" && <QuestionLifecycleControl questionId={question.id} action="restore" />}
      </footer>
    </article>
  );
}

export function QuestionReviewPreview({ title, instructions, passage, dataset, questions }: {
  title: string | null;
  instructions: string | null;
  passage: string | null;
  dataset: unknown;
  questions: ReviewQuestion[];
}) {
  return (
    <div className="space-y-5">
      {title && (
        <section className={card}>
          <p className="text-[10px] font-bold tracking-[0.13em] text-[#686a7c] uppercase">Shared student context</p>
          <h2 className="mt-2 text-lg font-semibold text-[#303146]">{title}</h2>
          {instructions && <p className="mt-4 text-sm leading-7 break-words whitespace-pre-wrap text-[#686a7c]">{instructions}</p>}
          {passage?.trim() && <div className="mt-4 border-t border-[#f1f0f3] pt-4"><h3 className="text-xs font-semibold text-[#55576a]">Passage</h3><p className="mt-2 text-sm leading-7 break-words whitespace-pre-wrap text-[#55576a]">{passage}</p></div>}
          {dataset != null && <div className="mt-4 border-t border-[#f1f0f3] pt-4"><h3 className="mb-3 text-xs font-semibold text-[#55576a]">Dataset</h3><DatasetRenderer dataset={dataset} /></div>}
        </section>
      )}
      {questions.map((question) => <ReviewQuestionCard key={question.id} question={question} />)}
    </div>
  );
}
