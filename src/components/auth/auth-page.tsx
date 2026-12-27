import Link from "next/link";
import { redirect } from "next/navigation";
import { Sparkles } from "lucide-react";
import { AuthForm } from "./auth-form";
import { getVerifiedUser } from "@/lib/supabase/verified-user";

export async function AuthPage({ mode, callbackError = false }: { mode: "login" | "signup"; callbackError?: boolean }) {
  if (await getVerifiedUser()) redirect("/dashboard");
  const isSignup = mode === "signup";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f8f8f6] px-5 py-10 text-[#292b3e]">
      <div className="w-full max-w-[420px]">
        <Link href="/" className="mx-auto mb-8 flex w-fit items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600">
          <span className="flex size-10 items-center justify-center rounded-xl bg-[#5146cd] text-white"><Sparkles className="size-5" aria-hidden="true" /></span>
          <span><span className="block text-lg leading-5 font-bold tracking-[-0.04em]">catalyst<span className="text-[#6558de]">.</span></span><span className="text-[10px] font-medium tracking-[0.12em] text-[#686a7c] uppercase">CAT preparation</span></span>
        </Link>
        <div className="rounded-2xl bg-white p-6 shadow-[0_6px_30px_rgba(29,31,51,0.04)] ring-1 ring-[#eae9e6] sm:p-8">
          <h1 className="text-2xl font-semibold tracking-[-0.04em]">{isSignup ? "Start your journey" : "Welcome back"}</h1>
          <p className="mt-2 mb-7 text-sm leading-6 text-[#727486]">{isSignup ? "Create an account and make space for steady progress." : "Sign in to pick up where you left off."}</p>
          <AuthForm mode={mode} callbackError={callbackError} />
        </div>
        <p className="mt-6 text-center text-xs text-[#686a7c]">Your practice, your pace.</p>
      </div>
    </main>
  );
}
