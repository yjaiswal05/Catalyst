import Link from "next/link";

export default function QuestionUnavailable() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f8f8f6] px-5">
      <div className="w-full max-w-md rounded-2xl border border-[#eae9e6] bg-white p-7">
        <p className="text-xs font-semibold tracking-wide text-[#7468d6] uppercase">Not found</p>
        <h1 className="mt-2 text-xl font-semibold text-[#303146]">Question unavailable</h1>
        <p className="mt-2 text-sm leading-6 text-[#77798a]">This question could not be found or is no longer available.</p>
        <Link href="/practice" className="mt-5 inline-block text-sm font-semibold text-[#5146c7] hover:underline">Back to question explorer</Link>
      </div>
    </main>
  );
}
