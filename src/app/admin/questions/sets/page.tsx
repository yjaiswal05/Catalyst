import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditorForm, type EditorFields } from "@/components/admin/editor-form";
import { AdminWorkspace, adminLink, adminTextLink } from "@/components/admin/workspace";
import { failQuery, getEditorCatalog, isEditorSection } from "@/lib/admin/editor-queries";
import { UUID_PATTERN } from "@/lib/practice/question";

export const metadata = { title: "Shared question sets" };

type SetRow = { id: string; title: string; section_id: string; difficulty: string; instructions: string | null; passage_content: string | null; dataset: unknown; questions: { status: string }[] };

export default function QuestionSetsPage({ searchParams }: { searchParams: Promise<{ id?: string | string[]; create?: string | string[]; saved?: string | string[] }> }) {
  return <AdminWorkspace title="Shared question sets"><Suspense fallback={<p role="status">Loading sets...</p>}><Sets searchParams={searchParams} /></Suspense></AdminWorkspace>;
}

async function Sets({ searchParams }: { searchParams: Promise<{ id?: string | string[]; create?: string | string[]; saved?: string | string[] }> }) {
  const { id, create, saved } = await searchParams;
  const { supabase, sections } = await getEditorCatalog();
  if (Array.isArray(id) || (id && !UUID_PATTERN.test(id)) || Array.isArray(create)) notFound();
  const { data, error } = await supabase.from("question_sets").select("id, title, section_id, difficulty, instructions, passage_content, dataset, questions(status)").order("title").order("id").overrideTypes<SetRow[], { merge: false }>();
  if (error) failQuery("question sets", error);
  if (id || create === "1") {
    const set = id ? data.find((item) => item.id === id) : undefined;
    if (id && !set) notFound();
    if (set?.questions.some((question) => question.status !== "DRAFT")) return <p role="alert">This set contains published or archived questions and cannot be edited. <Link href="/admin/questions/sets" className={adminTextLink}>Back to sets</Link>.</p>;
    const initial: EditorFields = { id: set?.id ?? "", section_id: set?.section_id ?? "", title: set?.title ?? "", difficulty: set?.difficulty ?? "EASY", instructions: set?.instructions ?? "", passage_content: set?.passage_content ?? "", dataset: set?.dataset == null ? "" : JSON.stringify(set.dataset, null, 2) };
    return <><div className="mb-6"><Link href="/admin/questions/sets" className={adminTextLink}>Back to sets</Link><h2 className="mt-4 text-2xl font-semibold">{id ? "Edit shared set" : "Create shared set"}</h2><p className="mt-1 text-sm text-[#686a7c]">Sets have no status of their own; editing is limited to sets with draft questions only.</p></div><EditorForm mode="set" initial={initial} sections={sections.filter((s) => s.is_active && isEditorSection(s)).map((s) => ({ id: s.id, label: s.name }))} /></>;
  }
  return <><div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><Link href="/admin/questions" className={adminTextLink}>Back to questions</Link><h2 className="mt-3 text-2xl font-semibold">Shared sets</h2><p className="mt-1 text-sm text-[#686a7c]">Passages and datasets can be shared by questions in the same section.</p></div><Link href="/admin/questions/sets?create=1" className={adminLink}>Create set</Link></div>
    {saved && <p role="status" className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">Set saved.</p>}
    <ul className="divide-y divide-[#f0eff3] rounded-2xl bg-white ring-1 ring-[#eae9e6]">{data.map((set) => <li key={set.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-semibold">{set.title}</p><p className="mt-1 text-xs text-[#686a7c]">{sections.find((s) => s.id === set.section_id)?.name ?? "Unavailable"} · {set.questions.length} questions</p></div>{set.questions.some((q) => q.status !== "DRAFT") ? <span className="text-sm text-[#686a7c]">Read only: published or archived questions</span> : <Link className={adminTextLink} href={`/admin/questions/sets?id=${set.id}`}>Edit<span className="sr-only"> {set.title}</span></Link>}</li>)}</ul>
    {data.length === 0 && <p className="mt-4 text-sm text-[#686a7c]">No shared sets yet.</p>}
  </>;
}
