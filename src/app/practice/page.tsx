import { Suspense } from "react";
import Link from "next/link";
import { Sidebar } from "@/components/dashboard/sidebar";
import { SignOut } from "@/components/dashboard/sign-out";
import { ExplorerFiltersForm } from "@/components/practice/explorer-filters";
import { QuestionList } from "@/components/practice/question-list";
import { Card } from "@/components/ui/card";
import { filterParams, parseCursor, SEARCH_LIMIT } from "@/lib/practice/filters";
import { getQuestions, getSections, getTopics } from "@/lib/practice/queries";
import { requireVerifiedUser } from "@/lib/supabase/verified-user";
import type { ExplorerFilters } from "@/types/practice";

export const metadata = { title: "Practice" };

type SearchParams = Record<string, string | string[] | undefined>;

export default function PracticePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="min-h-screen bg-[#f8f8f6] text-[#292b3e] lg:flex">
      <a href="#main-content" className="sr-only z-50 rounded-md bg-white px-4 py-2 text-sm text-indigo-700 focus:not-sr-only focus:absolute focus:top-2 focus:left-2">Skip to content</a>
      <Sidebar active="practice" />
      <div className="min-w-0 flex-1">
        <header className="flex min-h-[82px] items-center justify-between gap-4 border-b border-[#eae9e6] bg-white/70 px-5 py-4 sm:px-8 lg:px-10">
          <div><p className="text-[11px] font-medium text-[#686a7c]">Workspace / <span className="text-[#686a7c]">Practice</span></p><h1 className="mt-1 text-base font-semibold tracking-[-0.025em] text-[#303146] sm:text-lg">Question explorer</h1><p className="mt-0.5 text-xs text-[#686a7c]">Find your next step forward.</p></div>
          <SignOut />
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1440px] px-5 py-7 outline-none sm:px-8 lg:px-10 lg:py-9">
          <div className="mb-6"><p className="mb-1.5 text-[10px] font-bold tracking-[0.15em] text-[#686a7c] uppercase">Practice with purpose</p><h2 className="text-2xl font-semibold tracking-[-0.04em] text-[#24263a]">Find your focus.</h2><p className="mt-1.5 text-sm leading-6 text-[#686a7c]">Explore published CAT questions, solve MCQ and TITA problems, and review explanations after each submission.</p></div>
          <Suspense fallback={<p role="status" className="rounded-2xl border border-[#eae9e6] bg-white p-6 text-sm text-[#686a7c]">Loading questions and filters...</p>}>
            <ExplorerData searchParams={searchParams} />
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function InvalidFilters() {
  return <div role="alert" className="rounded-2xl border border-[#f1d4ce] bg-[#fff5f2] p-5 text-sm text-[#994837]">This explorer link has invalid or unavailable filters. <Link href="/practice" className="font-semibold underline">Start again</Link>.</div>;
}

async function ExplorerData({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { supabase } = await requireVerifiedUser();
  const params = await searchParams;
  const keys = ["section", "topic", "difficulty", "type", "q", "after", "before"];
  if (keys.some((key) => Array.isArray(params[key]))) return <InvalidFilters />;

  const sections = await getSections(supabase);
  if (sections.length === 0) return <Card className="p-6 text-sm text-[#686a7c]">No active sections are available yet.</Card>;

  const sectionParam = typeof params.section === "string" ? params.section : "";
  const section = sectionParam ? sections.find((item) => item.slug === sectionParam) : sections[0];
  if (!section) return <InvalidFilters />;
  const topics = await getTopics(supabase, section.id);
  const filters: ExplorerFilters = {
    section: section.slug,
    topic: typeof params.topic === "string" ? params.topic : "",
    difficulty: typeof params.difficulty === "string" ? params.difficulty : "",
    type: typeof params.type === "string" ? params.type : "",
    search: typeof params.q === "string" ? params.q : "",
  };
  if (
    (filters.topic && !topics.some((topic) => topic.id === filters.topic)) ||
    (filters.difficulty && !["EASY", "MEDIUM", "HARD"].includes(filters.difficulty)) ||
    (filters.type && !["MCQ", "TITA"].includes(filters.type)) ||
    filters.search.length > SEARCH_LIMIT ||
    (params.after && params.before)
  ) return <InvalidFilters />;

  const cursorValue = typeof params.after === "string" ? params.after : typeof params.before === "string" ? params.before : "";
  const parsedCursor = cursorValue ? parseCursor(cursorValue) : null;
  if (cursorValue && !parsedCursor) return <InvalidFilters />;
  const cursor = parsedCursor ? { ...parsedCursor, direction: params.before ? "before" as const : "after" as const } : null;
  const result = await getQuestions(supabase, section.id, topics, filters, cursor);
  const returnParams = filterParams(filters);
  if (cursor && cursorValue) returnParams.set(cursor.direction, cursorValue);

  return (
    <>
      <Card className="gap-0 rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6] shadow-[0_3px_14px_rgba(29,31,51,0.025)] sm:p-6">
        <ExplorerFiltersForm initial={filters} sections={sections} topics={topics} />
      </Card>
      <QuestionList {...result} section={section} filters={filters} hasCursor={!!cursor} returnQuery={returnParams.toString()} />
    </>
  );
}
