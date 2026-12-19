import {
  ArrowDownRight,
  ArrowRight,
  BookOpen,
  BrainCircuit,
  Check,
  CircleHelp,
  Clock3,
  Flame,
  Lightbulb,
  ListChecks,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { performance, practiceSections, recentAttempts, stats } from "@/lib/mock-data/dashboard";
import type { DashboardStat, SectionId } from "@/types/dashboard";

const statIcons: Record<DashboardStat["icon"], typeof Target> = {
  questions: ListChecks,
  accuracy: Target,
  streak: Flame,
  time: Clock3,
};

const sectionStyles: Record<SectionId, { icon: typeof BookOpen; iconClass: string; barClass: string }> = {
  VARC: { icon: BookOpen, iconClass: "bg-[#f0edff] text-[#6758d6]", barClass: "bg-[#7061de]" },
  DILR: { icon: BrainCircuit, iconClass: "bg-[#e9f4f3] text-[#398b83]", barClass: "bg-[#65aaa2]" },
  QA: { icon: CircleHelp, iconClass: "bg-[#fff2e6] text-[#d58b45]", barClass: "bg-[#e8a467]" },
};

const cardClass = "rounded-2xl bg-white py-0 ring-1 ring-[#eae9e6] shadow-[0_3px_14px_rgba(29,31,51,0.025)]";

function SectionHeading({ id, eyebrow, title, description }: { id: string; eyebrow: string; title: string; description: string }) {
  return (
    <div>
      <p className="mb-1.5 text-[10px] font-bold tracking-[0.15em] text-[#8d8e9d] uppercase">{eyebrow}</p>
      <h2 id={id} className="text-xl font-semibold tracking-[-0.035em] text-[#24263a]">{title}</h2>
      <p className="mt-1 text-[13px] leading-5 text-[#858797]">{description}</p>
    </div>
  );
}

export function DashboardContent() {
  return (
    <>
      <section aria-labelledby="welcome-heading" className="relative overflow-hidden rounded-[20px] bg-[#eeedfc] px-6 py-7 sm:px-8 sm:py-8">
        <div className="relative z-10 max-w-xl">
          <div className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-1 text-[10px] font-semibold tracking-wide text-[#655ac2]">
            <Sparkles className="size-3" aria-hidden="true" /> YOUR JOURNEY STARTS HERE
          </div>
          <h2 id="welcome-heading" className="text-[26px] leading-tight font-semibold tracking-[-0.045em] text-[#262540] sm:text-[30px]">A little better, every day.</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-[#74738e]">Big goals are built on small, consistent steps. Make today a good day to practice.</p>
          <a href="#practice" className="mt-6 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#5146c9] px-4 text-xs font-semibold text-white shadow-[0_4px_10px_rgba(81,70,201,0.2)] transition-colors hover:bg-[#4035b2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700">
            Explore practice <ArrowRight className="size-4" aria-hidden="true" />
          </a>
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -bottom-28 hidden size-72 rounded-full border-[38px] border-white/25 sm:block">
          <div className="absolute inset-5 rounded-full border-[22px] border-[#d6d3f8]/70" />
        </div>
        <Sparkles aria-hidden="true" className="absolute top-9 right-24 hidden size-6 text-[#aaa4ec] sm:block" />
      </section>

      <section aria-labelledby="overview-heading" className="mt-8">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <SectionHeading id="overview-heading" eyebrow="Your overview" title="The big picture" description="A snapshot of your practice journey." />
          <span className="rounded-full border border-[#e9e8e5] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#858594]">Demo data</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => {
            const Icon = statIcons[stat.icon];
            return (
              <Card key={stat.label} className={`${cardClass} gap-0 p-4 sm:p-5`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-[#7d7f8e]">{stat.label}</span>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#f5f4fc] text-[#756dd0]"><Icon className="size-4" aria-hidden="true" /></span>
                </div>
                <p className="mt-3 text-[26px] leading-none font-semibold tracking-[-0.045em] text-[#292b3e]">{stat.value}</p>
                <p className="mt-2.5 text-[11px] text-[#999aa7]">{stat.detail}</p>
              </Card>
            );
          })}
        </div>
      </section>

      <section id="practice" aria-labelledby="practice-heading" className="mt-9 scroll-mt-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="mb-1.5 text-[10px] font-bold tracking-[0.15em] text-[#8d8e9d] uppercase">Find your focus</p>
            <h2 id="practice-heading" className="text-xl font-semibold tracking-[-0.035em] text-[#24263a]">Practice by section</h2>
            <p className="mt-1 text-[13px] leading-5 text-[#858797]">Explore the topics you&apos;ll be able to practice. Question practice is coming soon.</p>
          </div>
          <span className="text-[11px] text-[#999aa7]">Question counts are examples</span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {practiceSections.map((section) => {
            const { icon: Icon, iconClass } = sectionStyles[section.id];
            return (
              <Card key={section.id} className={`${cardClass} gap-0 p-5`}>
                <div className="flex items-start justify-between gap-3">
                  <span className={`flex size-10 items-center justify-center rounded-xl ${iconClass}`}><Icon className="size-5" aria-hidden="true" /></span>
                  <span className="rounded-full bg-[#f7f7f8] px-2.5 py-1 text-[10px] font-medium text-[#858694]">{section.questionCount} demo questions</span>
                </div>
                <h3 className="mt-5 text-base font-semibold tracking-[-0.02em] text-[#282a3e]">{section.id}</h3>
                <p className="mt-1 min-h-8 text-[11px] font-medium leading-4 text-[#858697]">{section.name}</p>
                <p className="mt-3 min-h-10 text-xs leading-5 text-[#8e8f9d]">{section.description}</p>
                <div className="mt-4 border-t border-[#f0eff0] pt-4">
                  <p className="mb-2.5 text-[10px] font-semibold tracking-[0.08em] text-[#a0a0ad] uppercase">Topics to explore</p>
                  <div className="flex flex-wrap gap-1.5">
                    {section.topics.map((topic) => <span key={topic} className="rounded-md bg-[#f7f7f9] px-2 py-1 text-[10px] font-medium text-[#6e7080]">{topic}</span>)}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      <div className="mt-9 grid items-start gap-5 xl:grid-cols-[0.9fr_1.4fr]">
        <section aria-labelledby="performance-heading">
          <div className="mb-4">
            <p className="mb-1.5 text-[10px] font-bold tracking-[0.15em] text-[#8d8e9d] uppercase">Keep growing</p>
            <h2 id="performance-heading" className="text-xl font-semibold tracking-[-0.035em] text-[#24263a]">Your performance</h2>
            <p className="mt-1 text-[13px] text-[#858797]">Section-wise accuracy <span aria-hidden="true">·</span> Demo data</p>
          </div>
          <Card className={`${cardClass} gap-0 p-5`}>
            <div className="space-y-5">
              {performance.map((item) => (
                <div key={item.section}>
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#444658]">{item.section} <span className="ml-1 font-normal text-[#9a9ba8]">{item.name}</span></span>
                    <span className="font-semibold text-[#55576a]">{item.accuracy}%</span>
                  </div>
                  <div role="progressbar" aria-label={`${item.section} demo accuracy`} aria-valuenow={item.accuracy} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-[#f0eff3]">
                    <div className={`h-full rounded-full ${sectionStyles[item.section].barClass}`} style={{ width: `${item.accuracy}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6 flex gap-3 rounded-xl bg-[#f8f7fd] p-3.5">
              <Lightbulb className="mt-0.5 size-4 shrink-0 text-[#8174d6]" aria-hidden="true" />
              <div><p className="text-xs font-semibold text-[#55506e]">A little room to grow</p><p className="mt-1 text-[11px] leading-4.5 text-[#8b899d]">In this example, DILR has the most room for improvement. Try focusing on arrangements.</p></div>
            </div>
          </Card>
        </section>

        <section aria-labelledby="activity-heading" className="min-w-0">
          <div className="mb-4">
            <p className="mb-1.5 text-[10px] font-bold tracking-[0.15em] text-[#8d8e9d] uppercase">Your latest steps</p>
            <h2 id="activity-heading" className="text-xl font-semibold tracking-[-0.035em] text-[#24263a]">Recent activity</h2>
            <p className="mt-1 text-[13px] text-[#858797]">A look at your recent practice <span aria-hidden="true">·</span> Demo data</p>
          </div>
          <Card className={`${cardClass} gap-0`}>
            <div role="region" aria-label="Recent demo activity, scroll horizontally for more" tabIndex={0} className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-indigo-600">
              <table className="w-full min-w-[460px] text-left text-xs">
                <thead className="border-b border-[#f0eff0] text-[10px] font-semibold tracking-[0.08em] text-[#a0a1ad] uppercase">
                  <tr><th scope="col" className="px-5 py-4 font-semibold">Topic</th><th scope="col" className="px-3 py-4 font-semibold">Difficulty</th><th scope="col" className="px-3 py-4 font-semibold">Result</th><th scope="col" className="px-5 py-4 text-right font-semibold">When</th></tr>
                </thead>
                <tbody className="divide-y divide-[#f3f2f2]">
                  {recentAttempts.map((attempt) => (
                    <tr key={`${attempt.section}-${attempt.topic}`}>
                      <td className="px-5 py-3.5"><p className="font-semibold text-[#515363]">{attempt.topic}</p><p className="mt-1 text-[10px] text-[#a1a1ad]">{attempt.section}</p></td>
                      <td className="px-3 py-3.5 text-[#858694]">{attempt.difficulty}</td>
                      <td className="px-3 py-3.5"><span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium ${attempt.result === "Correct" ? "bg-[#edf7f1] text-[#48966a]" : "bg-[#fff2ee] text-[#c87863]"}`}>{attempt.result === "Correct" ? <Check className="size-3" aria-hidden="true" /> : <X className="size-3" aria-hidden="true" />}{attempt.result}</span></td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap text-[#999aa7]">{attempt.when}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center gap-1.5 border-t border-[#f2f1f1] px-5 py-3 text-[11px] text-[#a1a1ad]"><ArrowDownRight className="size-3.5" aria-hidden="true" /> Sample attempts shown for illustration</div>
          </Card>
        </section>
      </div>
    </>
  );
}
