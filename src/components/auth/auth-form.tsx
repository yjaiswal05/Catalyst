"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const inputClass = "mt-2 block h-11 w-full rounded-lg border border-[#dedee8] bg-white px-3 text-sm text-[#292b3e] outline-none transition focus:border-[#6558d6] focus:ring-2 focus:ring-[#dedafd]";

export function AuthForm({ mode, callbackError = false }: { mode: "login" | "signup"; callbackError?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(
    callbackError ? "This confirmation link is invalid or has expired. Please sign in or try registering again." : "",
  );
  const [confirmation, setConfirmation] = useState(false);
  const isSignup = mode === "signup";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const fullName = String(formData.get("fullName") ?? "").trim();
    const confirmPassword = String(formData.get("confirmPassword") ?? "");
    setError("");

    if (isSignup && !fullName) {
      setError("Enter your full name.");
      return;
    }
    if (isSignup && password.length < 8) {
      setError("Use a password of at least 8 characters.");
      return;
    }
    if (isSignup && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setPending(true);
    try {
      const supabase = createClient();
      if (isSignup) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });

        if (signUpError) {
          if (signUpError.code === "user_already_exists" || signUpError.code === "email_exists") {
            setError("An account may already exist for this email. Try signing in instead.");
          } else {
            console.error("Registration failed:", signUpError.code ?? signUpError.name);
            setError("We couldn't create your account. Please try again.");
          }
          return;
        }

        if (data.session) {
          router.replace("/dashboard");
          router.refresh();
          return;
        }
        if (!data.user) {
          setError("We couldn't complete registration. Please try again.");
          return;
        }
        setConfirmation(true);
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        if (signInError.code === "invalid_credentials") {
          setError("Incorrect email or password.");
        } else {
          console.error("Sign-in failed:", signInError.code ?? signInError.name);
          setError("We couldn't sign you in. Please try again.");
        }
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch (caught) {
      console.error("Authentication request failed:", caught);
      setError("We couldn't connect to authentication. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (confirmation) {
    return (
      <div role="status" className="space-y-5">
        <div className="rounded-xl border border-[#dedaf7] bg-[#f7f6ff] p-4 text-sm leading-6 text-[#514a79]">
          If this email can be registered, check your inbox for a confirmation link. Open it in the same browser and device to finish signing up. If you already have an account, try signing in.
        </div>
        <Link href="/login" className="inline-flex items-center gap-2 text-sm font-semibold text-[#5146c9] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
          Back to sign in <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {isSignup && (
        <div>
          <label htmlFor="fullName" className="text-sm font-medium text-[#414356]">Full name</label>
          <input id="fullName" name="fullName" type="text" autoComplete="name" required maxLength={200} className={inputClass} />
        </div>
      )}
      <div>
        <label htmlFor="email" className="text-sm font-medium text-[#414356]">Email address</label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} className={inputClass} />
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-medium text-[#414356]">Password</label>
        <input id="password" name="password" type="password" autoComplete={isSignup ? "new-password" : "current-password"} required minLength={isSignup ? 8 : undefined} className={inputClass} />
        {isSignup && <p className="mt-1.5 text-xs text-[#707283]">At least 8 characters.</p>}
      </div>
      {isSignup && (
        <div>
          <label htmlFor="confirmPassword" className="text-sm font-medium text-[#414356]">Confirm password</label>
          <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required className={inputClass} />
        </div>
      )}
      {error && <p role="alert" className="rounded-lg border border-[#f1d4ce] bg-[#fff5f2] p-3 text-sm leading-5 text-[#994837]">{error}</p>}
      <button type="submit" disabled={pending} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#5146c9] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#4035b2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-wait disabled:opacity-60">
        {pending ? (isSignup ? "Creating account..." : "Signing in...") : (isSignup ? "Create account" : "Sign in")}
        {!pending && <ArrowRight className="size-4" aria-hidden="true" />}
      </button>
      <p className="pt-1 text-center text-sm text-[#707283]">
        {isSignup ? "Already have an account?" : "New to Catalyst?"}{" "}
        <Link href={isSignup ? "/login" : "/signup"} className="font-semibold text-[#5146c9] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
          {isSignup ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
