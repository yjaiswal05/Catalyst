import Link from "next/link";
import type { ReactNode } from "react";
import { Sidebar } from "@/components/dashboard/sidebar";
import { SignOut } from "@/components/dashboard/sign-out";

export function AdminWorkspace({ title, children }: { title: string; children: ReactNode }) {
  return <div className="min-h-screen bg-[#f8f8f6] text-[#292b3e] lg:flex">
    <a href="#main-content" className="sr-only z-50 rounded-md bg-white px-4 py-2 text-sm text-indigo-700 focus:not-sr-only focus:absolute focus:top-2 focus:left-2">Skip to content</a>
    <Sidebar active="admin" />
    <div className="min-w-0 flex-1">
      <header className="flex min-h-[82px] items-center justify-between gap-4 border-b border-[#eae9e6] bg-white/70 px-5 py-4 sm:px-8 lg:px-10"><div><p className="text-xs text-[#686a7c]"><Link href="/admin" className="underline">Admin</Link> / Question bank</p><h1 className="mt-1 text-lg font-semibold">{title}</h1></div><SignOut /></header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1440px] px-5 py-7 outline-none sm:px-8 lg:px-10 lg:py-9">{children}</main>
    </div>
  </div>;
}

export const adminLink = "inline-flex items-center justify-center rounded-xl bg-[#5146cd] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4439bb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600";
export const adminTextLink = "inline-flex min-h-10 items-center text-sm font-semibold text-indigo-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600";
