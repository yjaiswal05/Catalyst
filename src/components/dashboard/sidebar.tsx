import {
  Bookmark,
  FlaskConical,
  LayoutDashboard,
  Layers3,
  ChartNoAxesColumn,
  History,
  Settings2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { getAdminAccess } from "@/lib/admin/authorization";

const navLink =
  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600";

export function Sidebar({ active = "dashboard" }: { active?: "dashboard" | "practice" | "bookmarks" | "progress" | "history" | "admin" }) {
  return (
    <aside className="border-b border-[#e9e8e4] bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[232px] lg:shrink-0 lg:flex-col lg:border-r lg:border-b-0">
      <div className="flex items-center gap-2.5 px-5 pt-5 pb-4 lg:px-6 lg:pt-8 lg:pb-10">
        <div className="flex size-9 items-center justify-center rounded-xl bg-[#5146cd] text-white">
          <Sparkles className="size-5" aria-hidden="true" />
        </div>
        <div>
          <div className="text-[17px] font-bold tracking-[-0.04em] text-[#202238]">catalyst<span className="text-[#6558de]">.</span></div>
          <div className="text-[10px] font-medium tracking-[0.12em] text-[#9394a2] uppercase">CAT preparation</div>
        </div>
      </div>

      <nav aria-label="Main navigation" className="overflow-x-auto px-3 pb-4 lg:overflow-visible lg:px-4">
        <p className="hidden px-3 pb-3 text-[10px] font-semibold tracking-[0.13em] text-[#a2a3ae] uppercase lg:block">Workspace</p>
        <div className="flex min-w-max gap-1 lg:min-w-0 lg:flex-col">
          <Link href="/dashboard" aria-current={active === "dashboard" ? "page" : undefined} className={`${navLink} ${active === "dashboard" ? "bg-[#f0efff] text-[#5146c7]" : "text-[#777a8b] hover:bg-[#f7f7fa] hover:text-[#282b40]"}`}>
            <LayoutDashboard className="size-[18px]" aria-hidden="true" /> Dashboard
          </Link>
          <Link href="/practice" aria-current={active === "practice" ? "page" : undefined} className={`${navLink} ${active === "practice" ? "bg-[#f0efff] text-[#5146c7]" : "text-[#777a8b] hover:bg-[#f7f7fa] hover:text-[#282b40]"}`}>
            <Layers3 className="size-[18px]" aria-hidden="true" /> Practice
          </Link>
          <Link href="/bookmarks" aria-current={active === "bookmarks" ? "page" : undefined} className={`${navLink} ${active === "bookmarks" ? "bg-[#f0efff] text-[#5146c7]" : "text-[#777a8b] hover:bg-[#f7f7fa]"}`}>
            <Bookmark className="size-[18px]" aria-hidden="true" /> Bookmarks
          </Link>
          <Link href="/progress" aria-current={active === "progress" ? "page" : undefined} className={`${navLink} ${active === "progress" ? "bg-[#f0efff] text-[#5146c7]" : "text-[#777a8b] hover:bg-[#f7f7fa]"}`}><ChartNoAxesColumn className="size-[18px]" aria-hidden="true" /> Progress</Link>
          <Link href="/history" aria-current={active === "history" ? "page" : undefined} className={`${navLink} ${active === "history" ? "bg-[#f0efff] text-[#5146c7]" : "text-[#777a8b] hover:bg-[#f7f7fa]"}`}><History className="size-[18px]" aria-hidden="true" /> History</Link>
          <Suspense fallback={null}><AdminNavigation active={active === "admin"} /></Suspense>
          <span aria-disabled="true" className={`${navLink} cursor-not-allowed text-[#9294a1]`}>
            <FlaskConical className="size-[18px]" aria-hidden="true" /> Mock Tests
            <span className="ml-auto text-[9px] font-semibold tracking-wide uppercase">Coming soon</span>
          </span>
          <span aria-disabled="true" className={`${navLink} cursor-not-allowed text-[#9294a1]`}>
            <Settings2 className="size-[18px]" aria-hidden="true" /> Settings
            <span className="ml-auto text-[9px] font-semibold tracking-wide uppercase">Coming soon</span>
          </span>
        </div>
      </nav>

      <div className="mt-auto hidden p-4 lg:block">
        <div className="rounded-2xl border border-[#eeedf7] bg-[#f8f7ff] p-4">
          <Sparkles className="mb-3 size-4 text-[#7064d9]" aria-hidden="true" />
          <p className="text-xs font-semibold text-[#363353]">Progress, not perfection.</p>
          <p className="mt-1.5 text-xs leading-5 text-[#838197]">A little practice every day goes a long way.</p>
        </div>
        <p className="px-1 pt-5 text-[10px] text-[#adaeb8]">Made for your CAT journey</p>
      </div>
    </aside>
  );
}

async function AdminNavigation({ active }: { active: boolean }) {
  const access = await getAdminAccess();
  if (access.status !== "admin") return null;
  return <Link href="/admin" aria-current={active ? "page" : undefined} className={`${navLink} ${active ? "bg-[#f0efff] text-[#5146c7]" : "text-[#777a8b] hover:bg-[#f7f7fa] hover:text-[#282b40]"}`}><ShieldCheck className="size-[18px]" aria-hidden="true" /> Admin</Link>;
}
