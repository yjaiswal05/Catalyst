import { UserRound } from "lucide-react";
import { DashboardContent } from "@/components/dashboard/dashboard-content";
import { Sidebar } from "@/components/dashboard/sidebar";

export default function DashboardPage() {
  return (
    <div id="dashboard" className="min-h-screen bg-[#f8f8f6] text-[#292b3e] lg:flex">
      <a href="#main-content" className="sr-only z-50 rounded-md bg-white px-4 py-2 text-sm text-indigo-700 focus:not-sr-only focus:absolute focus:top-2 focus:left-2">Skip to content</a>
      <Sidebar />
      <div className="min-w-0 flex-1">
        <header className="flex min-h-[82px] items-center justify-between gap-4 border-b border-[#eae9e6] bg-white/70 px-5 py-4 sm:px-8 lg:px-10">
          <div>
            <p className="text-[11px] font-medium text-[#a0a1ad]">Workspace / <span className="text-[#77788b]">Dashboard</span></p>
            <h1 className="mt-1 text-base font-semibold tracking-[-0.025em] text-[#303146] sm:text-lg">Your CAT preparation dashboard</h1>
            <p className="mt-0.5 text-xs text-[#9697a4]">Every step forward counts.</p>
          </div>
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#e6e3f7] bg-[#eeecfa] text-[#776dc3]" role="img" aria-label="User avatar placeholder"><UserRound className="size-4" aria-hidden="true" /></div>
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1440px] px-5 py-7 outline-none sm:px-8 lg:px-10 lg:py-9">
          <DashboardContent />
          <footer className="mt-10 border-t border-[#eae9e6] pt-5 pb-2 text-[11px] text-[#a2a2ad]">Catalyst <span aria-hidden="true">·</span> Your practice, your pace.</footer>
        </main>
      </div>
    </div>
  );
}
