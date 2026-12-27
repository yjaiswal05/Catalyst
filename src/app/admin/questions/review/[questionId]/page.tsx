import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminWorkspace } from "@/components/admin/workspace";
import { QuestionReviewPreview, type ReviewQuestion } from "@/components/admin/question-review-preview";
import { failQuery, getEditorCatalog } from "@/lib/admin/editor-queries";
import { parseQuestionLifecycleResult, type QuestionStatus } from "@/lib/admin/lifecycle-result";
import { UUID_PATTERN } from "@/lib/practice/question";

export const metadata = { title: "Question review" };

type QuestionRow = {
  id: string;
  title: string | null;
  question_text: string;
  section_id: string;
  topic_id: string;
  question_set_id: string | null;
  question_type: "MCQ" | "TITA";
  difficulty: string;
  estimated_time_seconds: number | null;
  status: string;
  display_order: number;
};
type OptionRow = { id: string; question_id: string; option_label: string; option_text: string; display_order: number };
type AnswerRow = { question_id: string; correct_option_id: string | null; correct_answer: string | null; explanation: string | null; solution_steps: unknown };
type SetRow = { title: string; instructions: string | null; passage_content: string | null; dataset: unknown };

function isQuestionStatus(value: string): value is QuestionStatus {
  return value === "DRAFT" || value === "PUBLISHED" || value === "ARCHIVED";
}

function topicPath(topicId: string, topics: { id: string; name: string; parent_id: string | null }[]) {
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  const visited = new Set<string>();
  const names: string[] = [];
  let currentId: string | null = topicId;
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const topic = byId.get(currentId);
    if (!topic) break;
    names.unshift(topic.name);
    currentId = topic.parent_id;
  }
  return names.join(" / ") || "Unavailable";
}

export default function QuestionReviewPage({ params }: { params: Promise<{ questionId: string }> }) {
  return <AdminWorkspace title="Question review"><Suspense fallback={<p role="status">Loading review...</p>}><Review params={params} /></Suspense></AdminWorkspace>;
}

async function Review({ params }: { params: Promise<{ questionId: string }> }) {
  const { questionId } = await params;
  if (!UUID_PATTERN.test(questionId)) notFound();

  const { supabase, sections, topics } = await getEditorCatalog();
  const { data: selected, error: selectedError } = await supabase
    .from("questions")
    .select("id, title, question_text, section_id, topic_id, question_set_id, question_type, difficulty, estimated_time_seconds, status, display_order")
    .eq("id", questionId)
    .maybeSingle()
    .overrideTypes<QuestionRow, { merge: false }>();
  if (selectedError) failQuery("question review", selectedError);
  if (!selected || !isQuestionStatus(selected.status)) notFound();

  const [setResult, questionResult] = await Promise.all([
    selected.question_set_id
      ? supabase.from("question_sets").select("title, instructions, passage_content, dataset")
        .eq("id", selected.question_set_id).maybeSingle().overrideTypes<SetRow, { merge: false }>()
      : Promise.resolve({ data: null, error: null }),
    selected.question_set_id
      ? supabase.from("questions")
        .select("id, title, question_text, section_id, topic_id, question_set_id, question_type, difficulty, estimated_time_seconds, status, display_order")
        .eq("question_set_id", selected.question_set_id)
        .order("display_order").order("id")
        .overrideTypes<QuestionRow[], { merge: false }>()
      : Promise.resolve({ data: [selected], error: null }),
  ]);
  if (setResult.error) failQuery("shared question set", setResult.error);
  if (questionResult.error) failQuery("associated questions", questionResult.error);

  const questionIds = questionResult.data.map((question) => question.id);
  const [optionsResult, answersResult] = await Promise.all([
    supabase.from("question_options")
      .select("id, question_id, option_label, option_text, display_order")
      .in("question_id", questionIds)
      .order("display_order").order("id")
      .overrideTypes<OptionRow[], { merge: false }>(),
    supabase.from("question_answers")
      .select("question_id, correct_option_id, correct_answer, explanation, solution_steps")
      .in("question_id", questionIds)
      .overrideTypes<AnswerRow[], { merge: false }>(),
  ]);
  if (optionsResult.error) failQuery("review options", optionsResult.error);
  if (answersResult.error) failQuery("review answer data", answersResult.error);

  const answers = new Map(answersResult.data.map((answer) => [answer.question_id, answer]));
  const reviewQuestions = await Promise.all(questionResult.data.map(async (question): Promise<ReviewQuestion> => {
    if (!isQuestionStatus(question.status)) {
      throw new Error("Question has an unsupported status.");
    }
    const { data, error } = await supabase.rpc("admin_question_lifecycle", {
      p_question_id: question.id,
      p_action: "review",
    });
    if (error) failQuery("publication validation", error);
    const validation = parseQuestionLifecycleResult(data);
    if (!validation) throw new Error("Publication validation returned an invalid response.");

    return {
      id: question.id,
      title: question.title,
      question_text: question.question_text,
      question_type: question.question_type,
      difficulty: question.difficulty,
      estimated_time_seconds: question.estimated_time_seconds,
      status: question.status,
      section: sections.find((section) => section.id === question.section_id)?.name ?? "Unavailable",
      topic: topicPath(question.topic_id, topics),
      topicName: topics.find((topic) => topic.id === question.topic_id)?.name ?? "Unavailable",
      options: optionsResult.data
        .filter((option) => option.question_id === question.id)
        .map(({ id, option_label, option_text }) => ({ id, option_label, option_text })),
      answer: answers.get(question.id) ?? null,
      validationErrors: validation.errors,
    };
  }));

  return (
    <>
      <div className="mb-6">
        <Link href="/admin/questions" className="text-sm font-semibold text-indigo-700 underline">Back to question bank</Link>
        <h2 className="mt-4 text-2xl font-semibold">Review question</h2>
        <p className="mt-1 text-sm leading-6 text-[#686a7c]">Student preview and answer details are available only in the admin workspace. Publication is revalidated by the database when you act.</p>
      </div>
      <QuestionReviewPreview
        title={setResult.data?.title ?? null}
        instructions={setResult.data?.instructions ?? null}
        passage={setResult.data?.passage_content ?? null}
        dataset={setResult.data?.dataset ?? null}
        questions={reviewQuestions}
      />
    </>
  );
}
