import { Suspense } from "react";
import { AuthPage } from "@/components/auth/auth-page";

export const metadata = { title: "Sign in" };

async function LoginPageContent({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  return <AuthPage mode="login" callbackError={params.error === "callback"} />;
}

export default function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <Suspense fallback={<p className="p-6 text-sm">Loading sign in...</p>}>
      <LoginPageContent searchParams={searchParams} />
    </Suspense>
  );
}
