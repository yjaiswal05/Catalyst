import { Suspense } from "react";
import Link from "next/link";
import { Archive, CheckCircle2, FilePenLine, Layers3, Upload, BookOpen } from "lucide-react";
import { Sidebar } from "@/components/dashboard/sidebar";
import { SignOut } from "@/components/dashboard/sign-out";
import { Card } from "@/components/ui/card";
import { getAdminDashboard } from "@/lib/admin/dashboard";

export const metadata = { title: "Admin dashboard" };

export default function AdminPage() {
  return <div className="min-h-screen bg-[#f8f8f6] text-[#292b3e] lg:flex">
    <a href="#main-content" className="sr-only z-50 rounded-md bg-white px-4 py-2 text-sm text-indigo-700 focus:not-sr-only focus:absolute focus:top-2 focus:left-2">Skip to content</a>
    <Sidebar active="admin" />
    <div className="min-w-0 flex-1">
      <header className="flex min-h-[82px] items-center justify-between gap-4 border-b border-[#eae9e6] bg-white/70 px-5 py-4 sm:px-8 lg:px-10"><div><p className="text-[11px] font-medium text-[#686a7c]">Workspace / <span className="text-[#686a7c]">Admin</span></p><h1 className="mt-1 text-lg font-semibold tracking-[-0.025em] text-[#303146]">Admin dashboard</h1></div><SignOut /></header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1440px] px-5 py-7 outline-none sm:px-8 lg:px-10 lg:py-9">
        <div className="mb-7"><p className="text-[10px] font-bold tracking-[0.15em] text-[#686a7c] uppercase">Question bank</p><h2 className="mt-1 text-2xl font-semibold tracking-[-0.04em] text-[#24263a]">Your content at a glance.</h2><p className="mt-2 text-sm leading-6 text-[#686a7c]">An overview of questions across all statuses and sections.</p></div>
        <Suspense fallback={<p role="status" className="rounded-2xl bg-white p-6 text-sm text-[#686a7c]">Loading question statistics...</p>}><DashboardCounts /></Suspense>
        <section aria-labelledby="admin-tools" className="mt-9"><h2 id="admin-tools" className="text-xl font-semibold tracking-[-0.035em]">Admin tools</h2><p className="mt-1 text-sm text-[#686a7c]">Manage draft content in the question bank.</p><div className="mt-4 grid gap-3 md:grid-cols-2"><Card className="gap-0 rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6]"><div className="flex items-start gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f5f4fc] text-[#6558c8]"><BookOpen className="size-5" aria-hidden="true" /></span><div><h3 className="font-semibold text-[#444658]">Question management</h3><p className="mt-1 text-sm leading-6 text-[#686a7c]">Create and edit draft questions and shared sets.</p><Link href="/admin/questions" className="mt-3 inline-block text-sm font-semibold text-indigo-700 underline">Open question bank</Link></div></div></Card><UpcomingTool icon={Upload} title="Import questions" description="Bring question sets into Catalyst in a future release." /></div></section>
      </main>
    </div>
  </div>;
}

async function DashboardCounts() {
  const data = await getAdminDashboard();
  const stats = [
    { label: "Total questions", value: data.total, icon: Layers3 },
    { label: "Published", value: data.published, icon: CheckCircle2 },
    { label: "Draft", value: data.draft, icon: FilePenLine },
    { label: "Archived", value: data.archived, icon: Archive },
  ];
  return <>
    <section aria-labelledby="question-overview"><h2 id="question-overview" className="mb-4 text-xl font-semibold tracking-[-0.035em]">Question overview</h2><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{stats.map(({ label, value, icon: Icon }) => <Card key={label} className="gap-0 rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6]"><div className="flex items-center justify-between gap-2"><h3 className="text-xs font-medium text-[#686a7c]">{label}</h3><span className="flex size-9 items-center justify-center rounded-xl bg-[#f0edff] text-[#6758d6]"><Icon className="size-4" aria-hidden="true" /></span></div><p className="mt-3 text-[26px] font-semibold tracking-[-0.045em]">{value}</p></Card>)}</div></section>
    <section aria-labelledby="section-counts" className="mt-9"><h2 id="section-counts" className="text-xl font-semibold tracking-[-0.035em]">Questions by section</h2><p className="mt-1 text-sm text-[#686a7c]">All question statuses are included.</p><div className="mt-4 grid gap-3 md:grid-cols-3">{data.sections.map((section) => <Card key={section.slug} className="gap-0 rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6]"><h3 className="text-sm font-semibold text-[#444658]">{section.slug.toUpperCase()}</h3><p className="mt-3 text-2xl font-semibold">{section.count}</p><p className="mt-1 text-xs text-[#686a7c]">questions</p></Card>)}</div></section>
  </>;
}

function UpcomingTool({ icon: Icon, title, description }: { icon: typeof BookOpen; title: string; description: string }) {
  return <Card className="gap-0 rounded-2xl bg-white p-5 ring-1 ring-[#eae9e6]"><div className="flex items-start gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f5f4fc] text-[#6558c8]"><Icon className="size-5" aria-hidden="true" /></span><div><h3 className="font-semibold text-[#444658]">{title}</h3><p className="mt-1 text-sm leading-6 text-[#686a7c]">{description}</p><span className="mt-3 inline-block rounded-full bg-[#f5f4f8] px-2.5 py-1 text-xs font-semibold text-[#686a7c]">Coming soon</span></div></div></Card>;
}
