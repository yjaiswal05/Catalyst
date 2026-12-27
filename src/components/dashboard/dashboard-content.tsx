import { ArrowRight, BookOpen, BrainCircuit, CircleHelp, Sparkles } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { practiceSections } from "@/lib/mock-data/dashboard";
import type { HistoryItem, Progress } from "@/lib/progress/data";
import { accuracy } from "@/lib/progress/format";
import { formatAttemptTime } from "@/lib/practice/attempt";
import type { SectionId } from "@/types/dashboard";

const icons = { VARC: BookOpen, DILR: BrainCircuit, QA: CircleHelp } satisfies Record<SectionId, typeof BookOpen>;
const card = "gap-0 rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6] shadow-[0_3px_14px_rgba(29,31,51,0.025)]";

export function DashboardContent({ progress, recent }: { progress: Progress; recent: HistoryItem[] }) {
  const percent = accuracy(progress.correct_attempts, progress.total_attempts);
  const stats = [
    ["Total attempts", progress.total_attempts],
    ["Correct attempts", progress.correct_attempts],
    ["Incorrect attempts", progress.total_attempts - progress.correct_attempts],
    ["Overall accuracy", percent === null ? "—" : `${percent}%`],
    ["Unique questions", progress.unique_questions],
    ["Sections practiced", progress.sections_practiced],
  ];
  return (
    <>
      <section aria-labelledby="welcome-heading" className="relative overflow-hidden rounded-[20px] bg-[#eeedfc] px-6 py-7 sm:px-8 sm:py-8">
        <p className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-1 text-[10px] font-semibold text-[#655ac2]"><Sparkles className="size-3" aria-hidden="true" /> YOUR JOURNEY STARTS HERE</p>
        <h2 id="welcome-heading" className="text-[26px] font-semibold tracking-[-0.045em] text-[#262540]">A little better, every day.</h2>
        <p className="mt-2 max-w-md text-sm leading-6 text-[#74738e]">Big goals are built on small, consistent steps. Make today a good day to practice.</p>
        <a href="#practice" className="mt-6 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#5146c9] px-4 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700">Explore practice <ArrowRight className="size-4" aria-hidden="true" /></a>
      </section>
      <section aria-labelledby="overview-heading" className="mt-8">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-bold tracking-[0.15em] text-[#686a7c] uppercase">Your overview</p><h2 id="overview-heading" className="mt-1 text-xl font-semibold text-[#24263a]">The big picture</h2></div><Link href="/progress" className="inline-flex min-h-10 items-center text-xs font-semibold text-[#5146c7] hover:underline">View progress →</Link></div>
        {progress.total_attempts === 0 && <p className="mb-4 rounded-xl bg-white p-4 text-sm text-[#686a7c]">No attempts yet. Complete a question to start tracking your progress.</p>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {stats.map(([label, value]) => <Card key={label} className={card}><p className="text-xs font-medium text-[#686a7c]">{label}</p><p className="mt-3 text-[26px] font-semibold tracking-[-0.045em]">{value}</p></Card>)}
        </div>
      </section>
      <section id="practice" aria-labelledby="practice-heading" className="mt-9 scroll-mt-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-bold tracking-[0.15em] text-[#686a7c] uppercase">Find your focus</p><h2 id="practice-heading" className="mt-1 text-xl font-semibold">Practice by section</h2><p className="mt-1 text-sm text-[#686a7c]">Choose a section to explore questions.</p></div><Link href="/practice" className="inline-flex min-h-10 items-center text-xs font-semibold text-[#5146c7] hover:underline">Open explorer →</Link></div>
        <div className="grid gap-3 md:grid-cols-3">
          {practiceSections.map((section) => { const Icon = icons[section.id]; return <Card key={section.id} className={card}>
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#f0edff] text-[#6758d6]"><Icon className="size-5" aria-hidden="true" /></span>
            <h3 className="mt-5 text-base font-semibold">{section.id}</h3><p className="mt-1 text-xs text-[#686a7c]">{section.name}</p><p className="mt-3 text-xs leading-5 text-[#686a7c]">{section.description}</p>
            <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#f0eff0] pt-4">{section.topics.map((topic) => <span key={topic} className="rounded-md bg-[#f7f7f9] px-2 py-1 text-[10px] text-[#6e7080]">{topic}</span>)}</div>
          </Card>; })}
        </div>
      </section>
      <section aria-labelledby="performance-heading" className="mt-9">
        <div className="mb-4 flex justify-between gap-3"><div><h2 id="performance-heading" className="text-xl font-semibold">Your performance</h2><p className="mt-1 text-sm text-[#686a7c]">Section-wise accuracy</p></div><Link href="/history" className="inline-flex min-h-10 items-center text-xs font-semibold text-[#5146c7] hover:underline">View history →</Link></div>
        <Card className={card}><div className="grid gap-5 md:grid-cols-3">{progress.sections.map((section) => { const value = accuracy(section.correct, section.attempts); return <div key={section.id}><div className="flex justify-between gap-2 text-sm"><span className="font-semibold">{section.name}</span><span>{value === null ? "No attempts" : `${value}%`}</span></div>{value !== null && <div role="progressbar" aria-label={`${section.name} accuracy`} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-2 rounded-full bg-[#f0eff3]"><div className="h-full rounded-full bg-[#7061de]" style={{ width: `${value}%` }} /></div>}<p className="mt-2 text-xs text-[#686a7c]">{section.attempts} attempts · {section.unique_questions} unique questions</p></div>; })}</div></Card>
      </section>
      <section aria-labelledby="activity-heading" className="mt-9">
        <div className="mb-4 flex justify-between gap-3"><h2 id="activity-heading" className="text-xl font-semibold">Recent activity</h2><Link href="/history" className="inline-flex min-h-10 items-center text-xs font-semibold text-[#5146c7] hover:underline">View all →</Link></div>
        <Card className={card}>{recent.length ? <ol className="divide-y divide-[#f1f0f3]">{recent.map((attempt) => <li key={attempt.attempt_id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><div><p className="font-semibold">{attempt.topic_name} <span className="font-normal text-[#686a7c]">· {attempt.section_name}</span></p><time dateTime={attempt.submitted_at} className="text-xs text-[#686a7c]">{formatAttemptTime(attempt.submitted_at)}</time></div><span className={attempt.is_correct ? "text-[#226b4a]" : "text-[#a24e45]"}>{attempt.is_correct ? "Correct" : "Incorrect"}</span></li>)}</ol> : <p className="text-sm text-[#686a7c]">No recent attempts yet.</p>}</Card>
      </section>
    </>
  );
}
