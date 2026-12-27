"use client";

import { useActionState, useState } from "react";
import { saveQuestion, saveQuestionSet } from "@/app/admin/questions/actions";

export type Choice = { id: string; label: string };
export type EditorFields = Record<string, string>;

const control = "mt-1 w-full rounded-lg border border-[#dcdbe5] bg-white px-3 py-2 text-sm text-[#292b3e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600";
const label = "block text-sm font-medium text-[#444658]";

export function EditorForm({ mode, initial, sections, topics, sets }: {
  mode: "question" | "set";
  initial: EditorFields;
  sections: Choice[];
  topics?: (Choice & { sectionId: string })[];
  sets?: (Choice & { sectionId: string })[];
}) {
  const [values, setValues] = useState(initial);
  const [state, action, pending] = useActionState(mode === "question" ? saveQuestion : saveQuestionSet, { error: "" });
  function field(name: string) {
    return {
      name, value: values[name] ?? "",
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        setValues((previous) => ({ ...previous, [name]: event.target.value })),
    };
  }
  const section = values.section_id ?? "";
  const kind = values.question_type ?? "MCQ";
  return <form action={action} className="space-y-6 rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6] sm:p-7">
    <input type="hidden" name="id" value={values.id ?? ""} />
    {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error}</p>}
    <div className="grid gap-4 sm:grid-cols-2">
      <label className={label}>Section<select {...field("section_id")} onChange={(event) => setValues((previous) => ({
        ...previous,
        section_id: event.target.value,
        ...(mode === "question" ? { topic_id: "", question_set_id: "" } : {}),
      }))} required className={control}><option value="">Select a section</option>{sections.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label className={label}>Difficulty<select {...field("difficulty")} required className={control}><option value="">Select difficulty</option><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option></select></label>
    </div>
    <label className={label}>Title<input {...field("title")} required className={control} /></label>
    {mode === "question" ? <>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>Topic<select {...field("topic_id")} required className={control}><option value="">Select an active topic</option>{topics?.filter((item) => item.sectionId === section).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label className={label}>Question set (optional)<select {...field("question_set_id")} className={control}><option value="">No shared set</option>{sets?.filter((item) => item.sectionId === section).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      </div>
      <label className={label}>Question text<textarea {...field("question_text")} required rows={7} className={control} /></label>
      <p className="text-xs leading-5 text-[#686a7c]">Text is displayed as plain text, preserving line breaks. Mathematical notation can be entered as text; images and rendered equations are not supported.</p>
      <label className={label}>Question type<select {...field("question_type")} className={control}><option value="MCQ">MCQ</option><option value="TITA">TITA</option></select></label>
      {kind === "MCQ" ? <fieldset className="space-y-4 rounded-xl border border-[#eae9e6] p-4"><legend className="px-1 text-sm font-semibold">Options and correct answer</legend><p className="text-xs text-[#686a7c]">Enter four options and select exactly one correct answer.</p>
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="grid items-end gap-3 sm:grid-cols-[5rem_1fr_auto]">
          <input type="hidden" name={`option_id_${index}`} value={values[`option_id_${index}`] ?? ""} />
          <label className={label}>Label<input {...field(`option_label_${index}`)} required className={control} /></label>
          <label className={label}>Option {index + 1}<textarea {...field(`option_text_${index}`)} required rows={2} className={control} /></label>
          <label className="flex min-h-10 items-center gap-2 pb-2 text-sm"><input type="radio" name="correct_index" value={index} required aria-label={`Mark option ${index + 1} (${values[`option_label_${index}`] || `option ${index + 1}`}) as correct answer`} checked={values.correct_index === String(index)} onChange={(event) => setValues((previous) => ({ ...previous, correct_index: event.target.value }))} /> Correct</label>
        </div>)}
      </fieldset> : <label className={label}>Numeric correct answer<input {...field("correct_answer")} required maxLength={128} inputMode="decimal" className={control} /><span className="mt-1 block text-xs font-normal text-[#686a7c]">Signed integers or decimals only; evaluation uses exact numeric equality.</span></label>}
      <label className={label}>Explanation<textarea {...field("explanation")} rows={4} className={control} /></label>
      <label className={label}>Solution steps (optional JSON object or array)<textarea {...field("solution_steps")} rows={5} spellCheck={false} className={`${control} font-mono`} /></label>
    </> : <>
      <label className={label}>Instructions<textarea {...field("instructions")} rows={3} className={control} /></label>
      <label className={label}>Passage or shared context<textarea {...field("passage_content")} rows={8} className={control} /></label>
      <label className={label}>Dataset (optional table JSON)<textarea {...field("dataset")} rows={8} spellCheck={false} className={`${control} font-mono`} /></label>
      <p className="text-xs leading-5 text-[#686a7c]">Use {`{"columns":["A","B"],"rows":[[1,2]]}`}: column names must be non-empty and unique, and each row must have one scalar cell per column. VARC sets require passage content; DILR sets require a valid dataset. QA questions can remain standalone. Shared content must not include answers or unpublished question text.</p>
    </>}
    <button disabled={pending} className="rounded-xl bg-[#5146cd] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4439bb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60">{pending ? "Saving..." : "Save draft"}</button>
  </form>;
}
