"use client";

import Link from "next/link";

export default function QuestionError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main role="alert" className="flex min-h-screen items-center justify-center bg-[#f8f8f6] px-5">
      <div className="w-full max-w-md rounded-2xl border border-[#eae9e6] bg-white p-7">
        <h1 className="text-lg font-semibold text-[#303146]">Couldn&apos;t load this question</h1>
        <p className="mt-2 text-sm leading-6 text-[#686a7c]">Please try again. Your session or the question bank may be temporarily unavailable.</p>
        <div className="mt-5 flex flex-wrap items-center gap-4"><button onClick={retry} className="min-h-10 rounded-lg bg-[#5146c9] px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Try again</button><Link href="/practice" className="inline-flex min-h-10 items-center text-sm font-semibold text-[#5146c7] hover:underline">Question explorer</Link></div>
      </div>
    </main>
  );
}
