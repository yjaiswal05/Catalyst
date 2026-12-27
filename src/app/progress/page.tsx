import { Suspense } from "react";
import { PageShell } from "@/components/progress/page-shell";
import { Card } from "@/components/ui/card";
import { getProgress } from "@/lib/progress/data";
import { accuracy, topicStrength } from "@/lib/progress/format";
import { PracticeTimeAnalyticsPanel } from "@/components/progress/practice-time-analytics";
import { getPracticeTimeAnalytics } from "@/lib/progress/time-analytics";
import { requireVerifiedUser } from "@/lib/supabase/verified-user";

export const metadata = { title: "Progress" };

export default function ProgressPage() {
  return <PageShell title="Your progress" active="progress"><Suspense fallback={<p role="status">Loading progress...</p>}><ProgressContent /></Suspense></PageShell>;
}

async function ProgressContent() {
  const { supabase } = await requireVerifiedUser();
  const [data, timeData] = await Promise.all([
    getProgress(supabase),
    getPracticeTimeAnalytics(supabase),
  ]);
  return <>
    <p className="mb-5 text-sm text-[#686a7c]">Each submission counts separately. Questions are grouped by their current classification.</p>
    <h2 className="mb-3 text-lg font-semibold">Section performance</h2>
    <div className="grid gap-3 md:grid-cols-3">{data.sections.map((section) => <Card key={section.id} className="gap-2 rounded-2xl bg-white p-5"><h3 className="font-semibold">{section.name}</h3><p className="text-2xl font-semibold">{accuracy(section.correct, section.attempts) === null ? "—" : `${accuracy(section.correct, section.attempts)}%`}</p><p className="text-sm text-[#686a7c]">{section.attempts} attempts · {section.correct} correct · {section.attempts - section.correct} incorrect</p><p className="text-sm text-[#686a7c]">{section.unique_questions} unique questions{section.attempts === 0 ? " · No attempts yet" : ""}</p></Card>)}</div>
    <h2 className="mt-8 mb-2 text-lg font-semibold">Topic performance</h2><p className="mb-4 text-sm text-[#686a7c]">Direct topics only; subtopics are listed separately. Strong: at least 5 attempts and 70% accuracy. Needs practice: at least 5 attempts and below 50%.</p>
    {data.topics.length ? <div className="grid gap-3 md:grid-cols-2">{data.topics.map((topic) => <Card key={topic.id} className="gap-2 rounded-2xl bg-white p-5"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{topic.name}{topic.parent_id && <span className="ml-2 text-xs font-normal text-[#686a7c]">Subtopic</span>}</h3><span className="text-xs font-semibold text-[#655ac2]">{topicStrength(topic)}</span></div><p className="text-xs text-[#686a7c]">{topic.section}{topic.parent_name ? ` · ${topic.parent_name}` : ""}</p><p className="text-sm">{accuracy(topic.correct, topic.attempts)}% accuracy · {topic.attempts} attempts · {topic.correct} correct · {topic.attempts - topic.correct} incorrect · {topic.unique_questions} unique</p></Card>)}</div> : <p className="rounded-2xl bg-white p-5 text-sm text-[#686a7c]">No topic performance yet. Submit an answer to get started.</p>}
    <PracticeTimeAnalyticsPanel data={timeData} />
  </>;
}
