import Link from "next/link";
import { Suspense } from "react";
import { AdminWorkspace, adminLink, adminTextLink } from "@/components/admin/workspace";
import { QuestionLifecycleControl } from "@/components/admin/question-lifecycle-control";
import { failQuery, getEditorCatalog, topicAvailable } from "@/lib/admin/editor-queries";
import { searchPattern } from "@/lib/practice/filters";
import { UUID_PATTERN } from "@/lib/practice/question";

export const metadata = { title: "Question management" };

type Params = Record<string, string | string[] | undefined>;
type Row = { id: string; title: string | null; question_text: string; section_id: string; topic_id: string; question_type: string; status: string };
const size = 20;
const control = "rounded-lg border border-[#dcdbe5] bg-white px-3 py-2 text-sm";

export default function QuestionsPage({ searchParams }: { searchParams: Promise<Params> }) {
  return <AdminWorkspace title="Question management"><Suspense fallback={<p role="status">Loading questions...</p>}><Questions searchParams={searchParams} /></Suspense></AdminWorkspace>;
}

async function Questions({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const { supabase, sections, topics } = await getEditorCatalog();
  const keys = ["q", "section", "topic", "type", "status", "page"];
  if (keys.some((key) => Array.isArray(params[key]))) return <p role="alert">Invalid filters. <Link className={adminTextLink} href="/admin/questions">Clear filters</Link>.</p>;
  const get = (key: string) => typeof params[key] === "string" ? params[key] as string : "";
  const search = get("q").trim(), section = get("section"), topic = get("topic"), type = get("type");
  const status = typeof params.status === "string" ? params.status : "DRAFT";
  const pageText = get("page"), page = pageText ? Number(pageText) : 1;
  if (search.length > 100 || (section && !UUID_PATTERN.test(section)) || (topic && !UUID_PATTERN.test(topic)) ||
      (type && !["MCQ", "TITA"].includes(type)) || (status && !["DRAFT", "PUBLISHED", "ARCHIVED"].includes(status)) ||
      !Number.isSafeInteger(page) || page < 1 || page > 10000) {
    return <p role="alert">Invalid filters. <Link className={adminTextLink} href="/admin/questions">Clear filters</Link>.</p>;
  }
  let query = supabase.from("questions").select("id, title, question_text, section_id, topic_id, question_type, status")
    .order("created_at", { ascending: false }).order("id", { ascending: false }).range((page - 1) * size, page * size);
  if (section) query = query.eq("section_id", section);
  if (topic) query = query.eq("topic_id", topic);
  if (type) query = query.eq("question_type", type);
  if (status) query = query.eq("status", status);
  if (search) { const pattern = searchPattern(search); query = query.or(`title.ilike.${pattern},question_text.ilike.${pattern}`); }
  const { data, error } = await query.overrideTypes<Row[], { merge: false }>();
  if (error) failQuery("questions", error);
  const rows = data.slice(0, size);
  const pagination = (next: number) => {
    const result = new URLSearchParams();
    for (const [key, val] of Object.entries({ q: search, section, topic, type, status })) {
      if (key === "status" || val) result.set(key, val);
    }
    if (next > 1) result.set("page", String(next));
    return `/admin/questions?${result.toString()}`;
  };
  return <>
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-2xl font-semibold">{status === "DRAFT" ? "Drafts awaiting review" : "Question bank"}</h2><p className="mt-1 text-sm text-[#686a7c]">Preview questions before publishing. Archive and restore actions preserve history.</p></div><div className="flex flex-wrap gap-3"><Link className={adminTextLink} href="/admin/questions/sets">Manage shared sets</Link><Link className={adminLink} href="/admin/questions/editor">Create question</Link></div></div>
    {get("saved") && <p role="status" className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">Draft saved.</p>}
    <form className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-[#eae9e6] sm:grid-cols-2 xl:grid-cols-6">
      <label className="text-xs font-medium">Search<input className={`${control} mt-1 w-full`} name="q" maxLength={100} defaultValue={search} placeholder="Title or text" /></label>
      <label className="text-xs font-medium">Section<select className={`${control} mt-1 w-full`} name="section" defaultValue={section}><option value="">All sections</option>{sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label className="text-xs font-medium">Topic<select className={`${control} mt-1 w-full`} name="topic" defaultValue={topic}><option value="">All topics</option>{topics.map((t) => <option key={t.id} value={t.id}>{sections.find((s) => s.id === t.section_id)?.name} / {t.name}</option>)}</select></label>
      <label className="text-xs font-medium">Type<select className={`${control} mt-1 w-full`} name="type" defaultValue={type}><option value="">All types</option><option>MCQ</option><option>TITA</option></select></label>
      <label className="text-xs font-medium">Status<select className={`${control} mt-1 w-full`} name="status" defaultValue={status}><option value="">All statuses</option><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></select></label>
      <button className={`${adminLink} self-end`}>Apply filters</button>
    </form>
    <div className="mt-5 overflow-x-auto rounded-2xl bg-white ring-1 ring-[#eae9e6]" role="region" aria-label="Question list; scroll horizontally to view all columns" tabIndex={0}><p className="px-4 pt-3 text-xs text-[#686a7c] sm:hidden">Swipe horizontally to view all question columns.</p><table className="w-full min-w-[1000px] text-left text-sm"><thead className="bg-[#f8f7fd] text-[#55536b]"><tr>{["Question", "ID", "Section", "Topic", "Type", "Status", "Actions"].map((heading, i) => <th key={i} scope="col" className="px-4 py-3">{heading}</th>)}</tr></thead><tbody className="divide-y divide-[#f0eff3]">{rows.map((row) => {
      const currentTopic = topics.find((item) => item.id === row.topic_id);
      const unavailable = !topicAvailable(currentTopic, topics, sections);
      return <tr key={row.id}><td className="max-w-64 px-4 py-3"><span className="line-clamp-2">{row.title || row.question_text}</span></td><td className="px-4 py-3 font-mono text-xs">{row.id}</td><td className="px-4 py-3">{sections.find((s) => s.id === row.section_id)?.name ?? "Unavailable"}</td><td className="px-4 py-3">{currentTopic?.name ?? "Unavailable"}</td><td className="px-4 py-3">{row.question_type}</td><td className="px-4 py-3">{row.status}{unavailable && <span className="block text-xs text-amber-800">Inactive section or topic</span>}</td><td className="px-4 py-3"><div className="flex flex-wrap items-center gap-3"><Link className={adminTextLink} href={`/admin/questions/review/${row.id}`}>Preview<span className="sr-only"> {row.title || row.id}</span></Link>{row.status === "DRAFT" && <><Link className={adminTextLink} href={`/admin/questions/editor?id=${row.id}`}>Edit</Link><QuestionLifecycleControl questionId={row.id} action="publish" compact /></>}{row.status === "PUBLISHED" && <QuestionLifecycleControl questionId={row.id} action="archive" compact />}{row.status === "ARCHIVED" && <QuestionLifecycleControl questionId={row.id} action="restore" compact />}</div></td></tr>;
    })}</tbody></table>{rows.length === 0 && <p className="p-5 text-sm text-[#686a7c]">No questions match these filters.</p>}</div>
    <nav aria-label="Question pages" className="mt-5 flex items-center gap-4">{page > 1 && <Link className={adminTextLink} href={pagination(page - 1)}>Previous</Link>}<span className="text-sm">Page {page}</span>{data.length > size && page < 10000 && <Link className={adminTextLink} href={pagination(page + 1)}>Next</Link>}</nav>
  </>;
}
