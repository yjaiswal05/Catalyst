# Catalyst project context

## Product vision
Catalyst is a CAT preparation platform inspired by the focused practice experience of LeetCode. It should help students build a consistent practice habit and understand where to improve.

## Target users
Initially built for its creator, Catalyst should be designed to support public registration and multiple users in the future. Avoid assumptions about a single user's identity or data.

## Technology stack
- Next.js App Router, React, and TypeScript
- Tailwind CSS, the existing shadcn/ui configuration, and Lucide icons
- Supabase PostgreSQL and Auth, using `@supabase/ssr` and `@supabase/supabase-js`

## Initial architecture
Routes and metadata live in `src/app`; reusable dashboard presentation lives in `src/components/dashboard`. Typed, illustrative dashboard data lives in `src/lib/mock-data`, with shared shapes in `src/types`. Server Components are the default. Keep future user-specific data and access boundaries separate from presentation.

## Authentication and Supabase setup
- Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the root `.env.local` and in the deployment environment. Use the project URL and publishable key (or legacy anon key), never a secret or service-role key. Public variables are embedded at build time; rebuild after changing them.
- Enable email/password authentication in Supabase. Configure the Site URL and allow `http://localhost:3000/auth/callback` and each deployed `https://.../auth/callback` under Authentication > URL Configuration. Configure email delivery and confirmation according to the project's needs.
- Execute the complete `supabase/migrations/0001_create_profiles.sql` in the Supabase SQL Editor once, before testing registration. It creates private profile rows, backfills existing users, and enables row-level security with own-row SELECT and limited UPDATE grants. Do not use a privileged key in the application.
- Browser clients use cookie-backed Supabase sessions. Next.js 16 `src/proxy.ts` refreshes cookies with `getClaims()`; protected server-rendered pages independently verify claims and load only the current user's profile. The `/auth/callback` route exchanges the PKCE authorization code. Sign-up confirmation links must be opened in the same browser and device that began registration.
- Test signup, confirmation, login, refresh, sign-out, expired sessions, and isolation between two accounts against the configured project. Supabase may intentionally conceal whether an email already has an account. Configure an appropriate SMTP provider and redirect URLs for production.
- If a profile query reports `PGRST205` or `42P01`, verify that the profiles migration was applied to the configured project. For hydration mismatches after a deployment or development update, restart the server and hard-refresh; browser extensions that alter form inputs can also cause mismatches.

## Question bank database
- `profiles` is the existing per-user profile table. Its `role` defaults to `STUDENT`; only trusted database administrators can change it. Authenticated profile updates remain limited to `full_name` and `avatar_url`. User-editable auth metadata is never an authorization source.
- `sections` contains VARC, DILR, and QA. `topics` belongs to a section and can reference a parent topic in the same section; root and child slugs are unique within their section and parent. Self-parenting and cycles are rejected.
- `question_sets` belongs to a section and holds optional shared passage text, instructions, and structured JSON datasets. A set can contain multiple questions, including DILR sets or VARC passages. Shared content must not contain answer keys or unpublished question text: students can read a set as soon as one of its questions is visible.
- `questions` belongs to a topic and section and may belong to a set in that same section. It supports `MCQ` and `TITA`, `EASY`, `MEDIUM`, and `HARD` difficulty, and `DRAFT`, `PUBLISHED`, and `ARCHIVED` status. `question_options` belongs to an MCQ; `question_answers` holds the answer key, explanation, and optional structured solution steps separately.
- Answers must match the question type. A TITA answer is a signed or unsigned integer or decimal without surrounding whitespace. An MCQ answer points to an option on that question. Published questions require an answer; published MCQs require 4 or 5 options. Drafts can be built incrementally. Multi-row changes must leave these invariants valid at transaction commit; when using separate API requests, create a draft, add options and answer, then publish. Unpublish before changes that would temporarily invalidate a published question.
- All question-bank tables use RLS. Authenticated students can read active sections and topics, published questions in active topics and sections, their options, and sets with visible published questions. Anonymous users have no question-bank access. Only users with the trusted `ADMIN` profile role can write question-bank content or read or write answer records. The private role-check function does not trust browser-supplied metadata. Never place answers in questions, options, or shared datasets.
- For keyset pagination within a section or topic, order by `created_at DESC, id DESC` and use both values as the next-page cursor. The duplicated question `section_id` is enforced by composite foreign keys to match both its topic and optional set.

### Applying migrations and promoting an admin
1. In the intended Supabase project, apply `supabase/migrations/0001_create_profiles.sql` if it has not already been applied, then apply `supabase/migrations/0002_question_bank_foundation.sql` once, in order, through the SQL Editor or the project's migration workflow. Do not rerun the table-creation migrations on an existing schema. The section and topic seed statements themselves are idempotent.
2. Verify the migration completed successfully and that profile RLS, question-bank policies, and existing sign-in still work. If the API schema cache is stale, reload it with `NOTIFY pgrst, 'reload schema';`.
3. Obtain the intended user's UUID from Supabase Authentication > Users. In the trusted SQL Editor, replace the placeholder below with that UUID and run:

   ```sql
   update public.profiles
   set role = 'ADMIN'
   where id = 'USER_UUID'::uuid;
   ```

   Confirm exactly one row was updated. This operation must never be exposed to a browser or performed with user-controlled metadata. To revoke access, a trusted operator can set the role back to `STUDENT`.

## Planned modules
- Question bank and practice by section, topic, subtopic, difficulty, and MCQ/TITA type
- Question solving, bookmarks, and practice history
- Performance insights and mock tests
- User settings

## Coding conventions
Use strict TypeScript, accessible semantic HTML, responsive layouts, and existing components and styling conventions. Keep data separate from presentation, prefer Server Components, and add Client Components only for real interaction. Clearly label examples as demo data; do not imply unimplemented features work. Avoid unnecessary dependencies.

## Current implementation status
The dashboard at `/dashboard` requires authentication; `/` redirects to it. Email/password signup and login, a confirmation callback, session refresh, profile display, and sign-out are implemented but require the Supabase configuration and manual verification above. The question-bank foundation is defined in migration `0002` and must be applied and verified against the intended Supabase project. Statistics, question counts, performance, and recent activity remain illustrative, not personal data or calculated results. Practice navigation scrolls to the section overview; question solving, bookmarks, mock tests, and settings are not implemented.
