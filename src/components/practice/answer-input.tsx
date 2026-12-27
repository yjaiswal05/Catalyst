"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { submitAnswer } from "@/app/practice/actions";
import { formatAttemptTime, MAX_ANSWER_LENGTH, validNumericAnswer, type AttemptResult, type AttemptSubmission } from "@/lib/practice/attempt";
import type { QuestionOption } from "@/lib/practice/question";
import type { QuestionType } from "@/types/practice";
import { QuestionOptionContent } from "./question-display";

export function AnswerInput({ questionId, type, options, firstPageHref, historyPaginated }: {
  questionId: string;
  type: QuestionType;
  options: QuestionOption[];
  firstPageHref: string;
  historyPaginated: boolean;
}) {
  const router = useRouter();
  const inputId = `${questionId}-${useId()}`;
  const hintId = `${inputId}-help`;
  const errorId = `${inputId}-error`;
  const [selected, setSelected] = useState("");
  const [answer, setAnswer] = useState("");
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AttemptResult | null>(null);
  const inFlight = useRef(false);
  const lastRequest = useRef<AttemptSubmission | null>(null);
  const invalid = touched && answer !== "" && !validNumericAnswer(answer);
  const valid = type === "MCQ" ? !!selected : validNumericAnswer(answer);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || inFlight.current || result) return;
    inFlight.current = true;
    setPending(true);
    setError("");

    try {
      const selectedOptionId = type === "MCQ" ? selected : null;
      const submittedAnswer = type === "TITA" ? answer.trim() : null;
      const prior = lastRequest.current;
      const requestId = prior && prior.selectedOptionId === selectedOptionId && prior.submittedAnswer === submittedAnswer
        ? prior.requestId : crypto.randomUUID();
      const submission = { questionId, requestId, selectedOptionId, submittedAnswer };
      lastRequest.current = submission;
      const response = await submitAnswer(submission);
      if (!response.ok) {
        setError(response.message);
      } else {
        setResult(response.result);
        lastRequest.current = null;
        if (historyPaginated) router.replace(firstPageHref, { scroll: false });
        else router.refresh();
      }
    } catch {
      console.error("Attempt submission request failed.");
      setError("We couldn't submit your answer. Please try again.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} aria-busy={pending}>
      {!result && (type === "MCQ" ? (
        options.length ? (
          <fieldset disabled={pending}>
            <legend className="text-sm font-semibold text-[#414356]">Choose one option</legend>
            <div className="mt-3 space-y-2.5">
              {options.map((option) => (
                <label key={option.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${selected === option.id ? "border-[#7468d6] bg-[#f6f5ff]" : "border-[#eae9ef] bg-white hover:border-[#c9c4ed]"}`}>
                  <input type="radio" name={`answer-${inputId}`} value={option.id} checked={selected === option.id} onChange={() => setSelected(option.id)} className="mt-0.5 size-4 shrink-0 accent-[#5146c9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" />
                  <span className="min-w-0 text-sm leading-6 break-words text-[#55576a]"><QuestionOptionContent label={option.option_label} text={option.option_text} /></span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : <p role="status" className="rounded-xl bg-[#fff7ed] p-4 text-sm text-[#986832]">Options are not available for this question.</p>
      ) : (
        <div>
          <label htmlFor={inputId} className="text-sm font-semibold text-[#414356]">Your numeric answer</label>
          <input id={inputId} type="text" inputMode="decimal" autoComplete="off" maxLength={MAX_ANSWER_LENGTH} required disabled={pending} value={answer} onChange={(event) => setAnswer(event.target.value)} onBlur={() => setTouched(true)} aria-invalid={invalid} aria-describedby={invalid ? `${hintId} ${errorId}` : hintId} placeholder="Enter a number, e.g. -2.5" className="mt-3 block h-11 w-full max-w-sm rounded-lg border border-[#e5e4eb] bg-white px-3 text-sm text-[#414356] outline-none focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-200 aria-invalid:border-[#c87863]" />
          <p id={hintId} className="mt-2 text-xs text-[#686a7c]">Use an integer or decimal, with an optional + or - sign.</p>
          {invalid && <p id={errorId} role="alert" className="mt-1 text-xs text-[#ad5147]">Enter a valid integer or decimal without spaces inside the number.</p>}
        </div>
      ))}
      {!result && (
        <button type="submit" disabled={!valid || pending} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#5146c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4439b2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50">
          {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{pending ? "Submitting..." : "Submit answer"}
        </button>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-[#ad5147]">{error}</p>}
      {result && (
        <div className="rounded-xl border border-[#eae9ef] bg-[#faf9ff] p-4">
          <p role="status" className={`text-sm font-semibold ${result.is_correct ? "text-[#226b4a]" : "text-[#a24e45]"}`}>{result.is_correct ? "Correct" : "Incorrect"}</p>
          <p className="mt-2 text-sm leading-6 break-words whitespace-pre-wrap text-[#55576a]"><span className="font-semibold">Your answer: </span>{result.selected_option_label !== null ? `${result.selected_option_label}. ${result.selected_option_text}` : result.submitted_answer}</p>
          <time dateTime={result.submitted_at} className="mt-1 block text-xs text-[#686a7c]">{formatAttemptTime(result.submitted_at)}</time>
          <h3 className="mt-5 text-sm font-semibold text-[#414356]">Explanation</h3>
          <p className="mt-2 text-sm leading-6 break-words whitespace-pre-wrap text-[#686a7c]">{result.explanation?.trim() || "No explanation is available for this question."}</p>
          {result.solution_steps !== null && (
            <div className="mt-4">
              <h3 className="text-sm font-semibold text-[#414356]">Solution steps</h3>
              {Array.isArray(result.solution_steps) && result.solution_steps.every((step: unknown) => typeof step === "string") ? (
                <ol className="mt-2 list-inside list-decimal space-y-1 text-sm leading-6 break-words text-[#686a7c]">{result.solution_steps.map((step: string, index: number) => <li key={index}>{step}</li>)}</ol>
              ) : <pre className="mt-2 max-w-full overflow-x-auto rounded-lg bg-white p-3 text-xs leading-6 break-all whitespace-pre-wrap text-[#55536b]">{JSON.stringify(result.solution_steps, null, 2)}</pre>}
            </div>
          )}
          <button type="button" onClick={() => { setResult(null); setSelected(""); setAnswer(""); setTouched(false); }} className="mt-5 rounded-lg border border-[#c7c1f1] bg-white px-4 py-2 text-sm font-semibold text-[#5146c7] hover:bg-[#f1efff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Try again</button>
        </div>
      )}
    </form>
  );
}

