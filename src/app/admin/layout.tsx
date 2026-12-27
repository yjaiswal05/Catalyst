import { Suspense, type ReactNode } from "react";
import { requireAdmin } from "@/lib/admin/authorization";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p role="status" className="p-6 text-sm text-[#686a7c]">Verifying access...</p>}><AdminGuard>{children}</AdminGuard></Suspense>;
}

async function AdminGuard({ children }: { children: ReactNode }) {
  await requireAdmin();
  return children;
}
