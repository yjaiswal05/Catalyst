"use client";

export function ProgressError({ reset }: { reset: () => void }) {
  return <div role="alert" className="m-5 rounded-2xl bg-white p-6 text-sm text-[#55576a]"><p>We couldn&apos;t load this page. Please try again.</p><button type="button" onClick={reset} className="mt-3 inline-flex min-h-10 items-center font-semibold text-[#5146c7] underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Try again</button></div>;
}
