import { Suspense } from "react";
import { AuthPage } from "@/components/auth/auth-page";

export const metadata = { title: "Create an account" };

export default function SignupPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm">Loading registration...</p>}>
      <AuthPage mode="signup" />
    </Suspense>
  );
}
