import type { ReactNode } from "react";
import { Sidebar } from "@/components/dashboard/sidebar";
import { SignOut } from "@/components/dashboard/sign-out";

export function PageShell({ title, active, children }: { title: string; active: "progress" | "bookmarks" | "history"; children: ReactNode }) {
  return <div className="min-h-screen bg-[#f8f8f6] text-[#292b3e] lg:flex">
    <a href="#main-content" className="sr-only z-50 bg-white p-3 text-indigo-700 focus:not-sr-only focus:absolute">Skip to content</a>
    <Sidebar active={active} /><div className="min-w-0 flex-1">
      <header className="flex min-h-[82px] items-center justify-between gap-4 border-b border-[#eae9e6] bg-white/70 px-5 py-4 sm:px-8"><h1 className="text-lg font-semibold">{title}</h1><SignOut /></header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1440px] px-5 py-7 outline-none sm:px-8">{children}</main>
    </div>
  </div>;
}
