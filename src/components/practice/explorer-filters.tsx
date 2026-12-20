"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { filterParams, SEARCH_LIMIT, topicOptions } from "@/lib/practice/filters";
import type { ExplorerFilters, Section, Topic } from "@/types/practice";

const fieldClass = "mt-1.5 h-10 w-full rounded-lg border border-[#e5e4eb] bg-white px-3 text-sm text-[#414356] outline-none focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-200 disabled:bg-[#f8f8f9] disabled:text-[#999aa7]";

export function ExplorerFiltersForm({ initial, sections, topics }: {
  initial: ExplorerFilters;
  sections: Section[];
  topics: Topic[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filters, setFilters] = useState(initial);
  const initialKey = filterParams(initial).toString();
  const [seenKey, setSeenKey] = useState(initialKey);
  const [submittedKey, setSubmittedKey] = useState(initialKey);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (seenKey !== initialKey) {
    setSeenKey(initialKey);
    if (submittedKey !== initialKey) setFilters(initial);
  }

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function navigate(next: ExplorerFilters) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const params = filterParams(next);
    setSubmittedKey(params.toString());
    startTransition(() => router.replace(`/practice?${params.toString()}`, { scroll: false }));
  }

  function update(patch: Partial<ExplorerFilters>, debounce = false) {
    const next = { ...filters, ...patch };
    setFilters(next);
    if (timer.current) clearTimeout(timer.current);
    if (debounce) timer.current = setTimeout(() => navigate(next), 400);
    else navigate(next);
  }

  return (
    <form action="/practice" onSubmit={(event) => { event.preventDefault(); navigate(filters); }} className="space-y-5">
      <fieldset>
        <legend className="mb-2.5 text-xs font-semibold text-[#686a7c]">Section</legend>
        <div className="flex flex-wrap gap-2">
          {sections.map((section) => (
            <label key={section.id} className="cursor-pointer">
              <input className="peer sr-only" type="radio" name="section" value={section.slug} checked={filters.section === section.slug} onChange={() => update({ section: section.slug, topic: "" })} />
              <span className="inline-flex min-h-10 items-center rounded-lg border border-[#e7e6ed] bg-white px-5 text-xs font-semibold text-[#77798a] transition-colors hover:border-indigo-300 peer-checked:border-[#6459d4] peer-checked:bg-[#f0efff] peer-checked:text-[#5146c7] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-indigo-600">{section.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <label className="text-xs font-semibold text-[#686a7c] sm:col-span-2 xl:col-span-2">
          Search questions
          <span className="relative block">
            <Search className="pointer-events-none absolute top-[18px] left-3 size-4 text-[#a3a4b0]" aria-hidden="true" />
            <input name="q" value={filters.search} maxLength={SEARCH_LIMIT} onChange={(event) => update({ search: event.target.value }, true)} placeholder="Search title or question text" className={`${fieldClass} pl-9`} />
          </span>
        </label>
        <label className="text-xs font-semibold text-[#686a7c]">
          Topic
          <select name="topic" value={filters.topic} disabled={filters.section !== initial.section} onChange={(event) => update({ topic: event.target.value })} className={fieldClass}>
            <option value="">All topics</option>
            {topicOptions(topics).map(({ topic, depth }) => <option key={topic.id} value={topic.id}>{`${"— ".repeat(depth)}${topic.name}`}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#686a7c]">
          Difficulty
          <select name="difficulty" value={filters.difficulty} onChange={(event) => update({ difficulty: event.target.value })} className={fieldClass}>
            <option value="">All difficulties</option><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-[#686a7c]">
          Question type
          <select name="type" value={filters.type} onChange={(event) => update({ type: event.target.value })} className={fieldClass}>
            <option value="">All types</option><option value="MCQ">MCQ</option><option value="TITA">TITA</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-3 border-t border-[#f1f0f3] pt-4">
        <label className="w-40 text-xs font-semibold text-[#9294a1]">Solved status <span className="font-normal">(soon)</span><select disabled className={fieldClass}><option>All questions</option></select></label>
        <label className="w-40 text-xs font-semibold text-[#9294a1]">Bookmarked <span className="font-normal">(soon)</span><select disabled className={fieldClass}><option>All questions</option></select></label>
        <button type="submit" className="h-10 rounded-lg bg-[#5146c9] px-4 text-xs font-semibold text-white hover:bg-[#4035b2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Apply filters</button>
        <button type="button" onClick={() => update({ topic: "", difficulty: "", type: "", search: "" })} className="h-10 px-2 text-xs font-semibold text-[#686a7c] hover:text-[#5146c7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Clear filters</button>
        <span role="status" className="pb-3 text-xs text-[#858797]">{pending ? "Updating questions..." : ""}</span>
      </div>
    </form>
  );
}
