# Catalyst instructions

- Read `PROJECT_CONTEXT.md` and applicable `AGENTS.md` guidance before making changes.
- Use the existing Next.js App Router, TypeScript, Tailwind, shadcn/ui, and Lucide setup; consult the installed Next.js documentation when changing app behavior.
- Prefer Server Components; use Client Components only for actual interactivity. Separate typed data from presentation.
- Build accessible, keyboard-friendly, responsive interfaces. Do not present unfinished features as functional.
- Label mock statistics and activity as demo data. Do not hardcode personal information or invent backend behavior.
- Keep future multi-user support in mind. Do not add authentication, database changes, or Supabase calls unless the task explicitly requests them.
- Keep changes focused, reuse existing patterns, and run relevant lint, type-check, and build checks.
