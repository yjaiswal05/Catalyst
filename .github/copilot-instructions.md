# Catalyst instructions

- Read `PROJECT_CONTEXT.md` and applicable `AGENTS.md` guidance before making changes.
- Use the existing Next.js App Router, TypeScript, Tailwind, shadcn/ui, and Lucide setup; consult the installed Next.js documentation when changing app behavior.
- Prefer Server Components; use Client Components only for actual interactivity. Separate typed data from presentation.
- Build accessible, keyboard-friendly, responsive interfaces. Do not present unfinished features as functional.
- Label mock statistics and activity as demo data. Do not hardcode personal information or invent backend behavior.
- Supabase auth uses cookie-backed SSR clients and the Next.js 16 proxy; verify identity with `getClaims()` on the server, not `getSession()` alone. Respect profile RLS and never expose secret or service-role keys.
- Keep future multi-user support in mind. Do not add database changes or Supabase calls unless the task explicitly requests them.
- Configure the public Supabase URL and publishable key, callback allowlist, email delivery, and profiles migration as described in `PROJECT_CONTEXT.md`; do not commit credentials.
- Keep changes focused, reuse existing patterns, and run relevant lint, type-check, and build checks.
