# Catalyst project context

## Product vision
Catalyst is a CAT preparation platform inspired by the focused practice experience of LeetCode. It should help students build a consistent practice habit and understand where to improve.

## Target users
Initially built for its creator, Catalyst should be designed to support public registration and multiple users in the future. Avoid assumptions about a single user's identity or data.

## Technology stack
- Next.js App Router, React, and TypeScript
- Tailwind CSS, the existing shadcn/ui configuration, and Lucide icons
- Supabase PostgreSQL and Auth for a later integration

## Initial architecture
Routes and metadata live in `src/app`; reusable dashboard presentation lives in `src/components/dashboard`. Typed, illustrative dashboard data lives in `src/lib/mock-data`, with shared shapes in `src/types`. Server Components are the default. Keep future user-specific data and access boundaries separate from presentation.

## Planned modules
- Registration and authentication
- Question bank and practice by section, topic, subtopic, difficulty, and MCQ/TITA type
- Question solving, bookmarks, and practice history
- Performance insights and mock tests
- User settings

## Coding conventions
Use strict TypeScript, accessible semantic HTML, responsive layouts, and existing components and styling conventions. Keep data separate from presentation, prefer Server Components, and add Client Components only for real interaction. Clearly label examples as demo data; do not imply unimplemented features work. Avoid unnecessary dependencies.

## Current implementation status
The dashboard at `/dashboard` is a responsive, static demonstration. `/` redirects to it. Statistics, question counts, performance, and recent activity are illustrative, not personal data or calculated results. Practice navigation scrolls to the section overview; question solving, bookmarks, mock tests, and settings are not implemented. Supabase packages are present but no authentication, database, or API integration is implemented.
