import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditorForm, type EditorFields } from "@/components/admin/editor-form";
import { AdminWorkspace, adminTextLink } from "@/components/admin/workspace";
import { failQuery, getEditorCatalog, isEditorSection, topicAvailable } from "@/lib/admin/editor-queries";
import { UUID_PATTERN } from "@/lib/practice/question";

export const metadata = { title: "Question editor" };

type Question = { id: string; section_id: string; topic_id: string; question_set_id: string | null; title: string | null; question_text: string; question_type: string; difficulty: string; status: string };
type Option = { id: string; option_label: string; option_text: string };
type Answer = { correct_option_id: string | null; correct_answer: string | null; explanation: string | null; solution_steps: unknown };

export default function QuestionEditorPage({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
  return <AdminWorkspace title="Question editor"><Suspense fallback={<p role="status">Loading editor...</p>}><Editor searchParams={searchParams} /></Suspense></AdminWorkspace>;
}

async function Editor({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
  const { id } = await searchParams;
  const { supabase, sections, topics, sets } = await getEditorCatalog();
  if (Array.isArray(id) || (id && !UUID_PATTERN.test(id))) notFound();
  const initial: EditorFields = { id: "", section_id: "", topic_id: "", question_set_id: "", title: "", question_text: "", question_type: "MCQ", difficulty: "EASY", correct_index: "" };
  for (let i = 0; i < 4; i++) initial[`option_label_${i}`] = String.fromCharCode(65 + i);
  if (id) {
    const [questionResult, optionsResult, answerResult] = await Promise.all([
      supabase.from("questions").select("id, section_id, topic_id, question_set_id, title, question_text, question_type, difficulty, status").eq("id", id).maybeSingle().overrideTypes<Question, { merge: false }>(),
      supabase.from("question_options").select("id, option_label, option_text").eq("question_id", id).order("display_order").order("id").overrideTypes<Option[], { merge: false }>(),
      supabase.from("question_answers").select("correct_option_id, correct_answer, explanation, solution_steps").eq("question_id", id).maybeSingle().overrideTypes<Answer, { merge: false }>(),
    ]);
    if (questionResult.error) failQuery("question", questionResult.error);
    if (optionsResult.error) failQuery("options", optionsResult.error);
    if (answerResult.error) failQuery("answer", answerResult.error);
    const question = questionResult.data;
    if (!question || question.status !== "DRAFT") notFound();
    if (optionsResult.data.length > 4) return <p role="alert">This draft has more than four options and cannot be edited here without losing an option. <Link className={adminTextLink} href="/admin/questions">Back to questions</Link>.</p>;
    const answer = answerResult.data;
    Object.assign(initial, { id: question.id, section_id: question.section_id, topic_id: question.topic_id, question_set_id: question.question_set_id ?? "", title: question.title ?? "", question_text: question.question_text, question_type: question.question_type, difficulty: question.difficulty, correct_answer: answer?.correct_answer ?? "", explanation: answer?.explanation ?? "", solution_steps: answer?.solution_steps == null ? "" : JSON.stringify(answer.solution_steps, null, 2) });
    optionsResult.data.forEach((option, i) => {
      initial[`option_id_${i}`] = option.id;
      initial[`option_label_${i}`] = option.option_label;
      initial[`option_text_${i}`] = option.option_text;
      if (answer?.correct_option_id === option.id) initial.correct_index = String(i);
    });
  }
  return <><div className="mb-6"><Link href="/admin/questions" className={adminTextLink}>Back to questions</Link><h2 className="mt-4 text-2xl font-semibold">{id ? "Edit draft question" : "Create a draft question"}</h2><p className="mt-1 text-sm text-[#686a7c]">Questions with existing attempts cannot be edited. Changes are saved atomically.</p></div>
    <EditorForm mode="question" initial={initial} sections={sections.filter((s) => s.is_active && isEditorSection(s)).map((s) => ({ id: s.id, label: s.name }))} topics={topics.filter((t) => topicAvailable(t, topics, sections) && sections.some((s) => s.id === t.section_id && isEditorSection(s))).map((t) => ({ id: t.id, sectionId: t.section_id, label: t.name }))} sets={sets.filter((set) => sections.some((section) => section.id === set.section_id && isEditorSection(section))).map((s) => ({ id: s.id, sectionId: s.section_id, label: s.title }))} />
  </>;
}
