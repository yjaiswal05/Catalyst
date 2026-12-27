import { Suspense } from "react";
import Link from "next/link";
import { BookmarkButton } from "@/components/practice/bookmark-button";
import { PageShell } from "@/components/progress/page-shell";
import { parseCursor } from "@/lib/practice/filters";
import { getBookmarks } from "@/lib/progress/data";
import { requireVerifiedUser } from "@/lib/supabase/verified-user";

export const metadata = { title: "Bookmarks" };

type Search = { after?: string | string[] };
export default function BookmarksPage({ searchParams }: { searchParams: Promise<Search> }) {
  return <PageShell title="Bookmarks" active="bookmarks"><Suspense fallback={<p role="status">Loading bookmarks...</p>}><BookmarkContent searchParams={searchParams} /></Suspense></PageShell>;
}
async function BookmarkContent({ searchParams }: { searchParams: Promise<Search> }) {
  const { supabase } = await requireVerifiedUser();
  const search = await searchParams;
  const cursor = typeof search.after === "string" ? parseCursor(search.after) : null;
  const { items, hasMore } = await getBookmarks(supabase, cursor);
  const last = items[items.length - 1];
  return <>
    <p className="mb-5 text-sm text-[#686a7c]">Saved questions stay here even if they become unavailable.</p>
    {items.length ? <ul className="space-y-3">{items.map((item) => <li key={item.bookmark_id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6]"><div className="min-w-0"><p className="text-xs text-[#686a7c]">{item.section_name} · {item.topic_name}</p>{item.question_visible ? <Link href={`/practice/${item.question_id}`} className="mt-1 inline-block font-semibold break-words text-[#5146c7] hover:underline">{item.question_title || "Untitled question"}</Link> : <p className="mt-1 font-semibold text-[#686a7c]">Question unavailable</p>}</div><BookmarkButton questionId={item.question_id} initialSaved /></li>)}</ul> : <p className="rounded-2xl bg-white p-5 text-sm text-[#686a7c]">{cursor ? "No bookmarks on this page." : "No bookmarks yet. Save a question to find it here."}</p>}
    {(cursor || hasMore) && <nav aria-label="Bookmark pages" className="mt-5 flex flex-wrap gap-5 text-sm font-semibold text-[#5146c7]">{cursor && <Link className="inline-flex min-h-10 items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" href="/bookmarks">Newest bookmarks</Link>}{hasMore && last && <Link className="inline-flex min-h-10 items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" href={`/bookmarks?after=${encodeURIComponent(`${last.created_at}|${last.bookmark_id}`)}`}>Older bookmarks</Link>}</nav>}
  </>;
}
