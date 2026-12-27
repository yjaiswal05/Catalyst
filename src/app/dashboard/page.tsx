import Image from "next/image";
import { Suspense } from "react";
import { UserRound } from "lucide-react";
import { DashboardContent } from "@/components/dashboard/dashboard-content";
import { Sidebar } from "@/components/dashboard/sidebar";
import { SignOut } from "@/components/dashboard/sign-out";
import { requireVerifiedUser } from "@/lib/supabase/verified-user";
import { getHistory, getProgress } from "@/lib/progress/data";

export const metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm">Loading dashboard...</p>}>
      <AuthenticatedDashboard />
    </Suspense>
  );
}

async function AuthenticatedDashboard() {
  const { supabase, claims } = await requireVerifiedUser();
  const [progress, history] = await Promise.all([
    getProgress(supabase),
    getHistory(supabase, { section: null, topic: null, correct: null, cursor: null }),
  ]);
  const { data: profile, error, status } = await supabase
    .from("profiles")
    .select("full_name, avatar_url")
    .eq("id", claims.sub)
    .maybeSingle();

  if (error) {
    console.error(
      `Could not load the user's profile (HTTP ${status}, code ${error.code || "unknown"}): ${error.message || "No error message supplied."}`,
    );
    throw new Error(
      error.code === "PGRST205" || error.code === "42P01"
        ? "The profiles table is unavailable. Apply the profiles migration in Supabase and try again."
        : "Unable to load your profile. Please try again later.",
    );
  }

  const metadata = claims.user_metadata;
  const metadataName =
    metadata && typeof metadata === "object" && "full_name" in metadata &&
    typeof metadata.full_name === "string" ? metadata.full_name.trim() : "";
  const name = (typeof profile?.full_name === "string" && profile.full_name.trim()) || metadataName || "Account";
  const avatarUrl = typeof profile?.avatar_url === "string" && /^https:\/\//i.test(profile.avatar_url)
    ? profile.avatar_url
    : null;

  return (
    <div id="dashboard" className="min-h-screen bg-[#f8f8f6] text-[#292b3e] lg:flex">
      <a href="#main-content" className="sr-only z-50 rounded-md bg-white px-4 py-2 text-sm text-indigo-700 focus:not-sr-only focus:absolute focus:top-2 focus:left-2">Skip to content</a>
      <Sidebar />
      <div className="min-w-0 flex-1">
        <header className="flex min-h-[82px] items-center justify-between gap-4 border-b border-[#eae9e6] bg-white/70 px-5 py-4 sm:px-8 lg:px-10">
          <div>
            <p className="text-[11px] font-medium text-[#686a7c]">Workspace / <span className="text-[#686a7c]">Dashboard</span></p>
            <h1 className="mt-1 text-base font-semibold tracking-[-0.025em] text-[#303146] sm:text-lg">Your CAT preparation dashboard</h1>
            <p className="mt-0.5 text-xs text-[#686a7c]">Every step forward counts.</p>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#e6e3f7] bg-[#eeecfa] text-[#6558c8]">
              {avatarUrl ? <Image src={avatarUrl} alt="" width={36} height={36} unoptimized className="size-full object-cover" /> : <UserRound className="size-4" aria-hidden="true" />}
            </div>
            <span className="sr-only sm:not-sr-only sm:max-w-36 sm:truncate sm:text-xs sm:font-medium sm:text-[#55576a]">{name}</span>
            <SignOut />
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1440px] px-5 py-7 outline-none sm:px-8 lg:px-10 lg:py-9">
          <DashboardContent progress={progress} recent={history.items.slice(0, 5)} />
          <footer className="mt-10 border-t border-[#eae9e6] pt-5 pb-2 text-[11px] text-[#686a7c]">Catalyst <span aria-hidden="true">·</span> Your practice, your pace.</footer>
        </main>
      </div>
    </div>
  );
}
