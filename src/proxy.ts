import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isMissingSession } from "@/lib/supabase/claims";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { activeTopicTree } from "@/lib/practice/filters";
import { UUID_PATTERN } from "@/lib/practice/question";

function statusPage(status: 404 | 503, search?: URLSearchParams) {
  const missing = status === 404;
  const label = missing ? "Not found" : "Session unavailable";
  const title = missing ? "Question unavailable" : "Could not verify your session";
  const description = missing
    ? "This question could not be found or is no longer available."
    : "Please try again. Your session could not be verified right now.";
  const context = new URLSearchParams();
  if (missing && search) {
    for (const key of ["section", "topic", "difficulty", "type", "q", "after", "before"]) {
      const value = search.get(key);
      if (value && value.length <= 500) context.set(key, value);
    }
  }
  const query = context.toString().replace(/&/g, "&amp;");
  const href = missing ? `/practice${query ? `?${query}` : ""}` : "/login";
  const link = missing ? "Back to question explorer" : "Return to sign in";
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} | Catalyst</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;box-sizing:border-box;background:#f8f8f6;color:#303146;font-family:system-ui,sans-serif}main{box-sizing:border-box;width:100%;max-width:448px;border:1px solid #eae9e6;border-radius:16px;background:#fff;padding:28px}p{line-height:1.6;color:#77798a;font-size:14px}h1{font-size:20px;margin:8px 0}.eyebrow{font-size:12px;font-weight:700;letter-spacing:.04em;color:#7468d6;text-transform:uppercase}a{display:inline-block;margin-top:12px;color:#5146c7;font-weight:600;font-size:14px}a:focus-visible{outline:2px solid #5146c7;outline-offset:3px}</style></head><body><main><div class="eyebrow">${label}</div><h1>${title}</h1><p>${description}</p><a href="${href}">${link}</a></main></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex", "Cache-Control": "private, no-store" } },
  );
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = getSupabaseConfig();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        const previousResponse = response;
        response = NextResponse.next({ request });
        previousResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
        for (const header of ["cache-control", "expires", "pragma"]) {
          const value = previousResponse.headers.get(header);
          if (value) response.headers.set(header, value);
        }
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  const path = request.nextUrl.pathname;
  const isPractice = path === "/practice" || path.startsWith("/practice/");
  const { data, error } = await supabase.auth.getClaims();
  if (error && !isMissingSession(error)) {
    console.error("Could not verify the Supabase session in proxy:", error);
    if (isPractice) {
      const errorResponse = statusPage(503);
      response.cookies.getAll().forEach((cookie) => errorResponse.cookies.set(cookie));
      return errorResponse;
    }
    throw new Error("Unable to verify your session. Please try again later.");
  }

  const isPageRequest = request.method === "GET" || request.method === "HEAD";
  const isDashboard = path === "/dashboard" || path.startsWith("/dashboard/");
  const isAdmin = path === "/admin" || path.startsWith("/admin/");
  const isProgressPage = ["/progress", "/history", "/bookmarks"].some((route) => path === route || path.startsWith(`${route}/`));
  const isAuthPage = path === "/login" || path === "/signup";
  const destination =
    isPageRequest && (isDashboard || isPractice || isProgressPage || isAdmin) && !data?.claims?.sub
      ? "/login"
      : isPageRequest && isAuthPage && data?.claims?.sub
        ? "/dashboard"
        : null;

  if (destination) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = destination;
    redirectUrl.search = "";
    const redirectResponse = NextResponse.redirect(redirectUrl);
    response.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie));
    for (const header of ["cache-control", "expires", "pragma"]) {
      const value = response.headers.get(header);
      if (value) redirectResponse.headers.set(header, value);
    }
    if (!redirectResponse.headers.has("Cache-Control")) {
      redirectResponse.headers.set("Cache-Control", "private, no-store");
    }
    return redirectResponse;
  }

  const detailMatch = path.match(/^\/practice\/([^/]+)$/);
  if (isPageRequest && detailMatch && data?.claims?.sub) {
    let unavailable = !UUID_PATTERN.test(detailMatch[1]);
    if (!unavailable) {
      const { data: question, error: questionError } = await supabase.from("questions")
        .select("id, topic_id, topics!inner(is_active), sections!inner(id, is_active)")
        .eq("id", detailMatch[1]).eq("status", "PUBLISHED")
        .eq("topics.is_active", true).eq("sections.is_active", true).maybeSingle()
        .overrideTypes<{
          id: string;
          topic_id: string;
          topics: { is_active: boolean };
          sections: { id: string; is_active: boolean };
        }, { merge: false }>();
      if (questionError) {
        console.error(`Could not check question availability (${questionError.code || "unknown"}): ${questionError.message}`);
      } else {
        unavailable = !question;
        if (question) {
          const { data: topics, error: topicsError } = await supabase.from("topics")
            .select("id, parent_id")
            .eq("section_id", question.sections.id)
            .eq("is_active", true);
          if (topicsError) {
            console.error(`Could not check topic ancestry (${topicsError.code || "unknown"}): ${topicsError.message}`);
            throw new Error("Could not verify question availability. Please try again later.");
          }
          unavailable = !activeTopicTree(topics).some((topic) => topic.id === question.topic_id);
        }
      }
    }
    if (unavailable) {
      // Cache Components can stream a not-found page with status 200.
      const unavailableResponse = statusPage(404, request.nextUrl.searchParams);
      response.cookies.getAll().forEach((cookie) => unavailableResponse.cookies.set(cookie));
      for (const header of ["cache-control", "expires", "pragma"]) {
        const value = response.headers.get(header);
        if (value) unavailableResponse.headers.set(header, value);
      }
      if (!unavailableResponse.headers.has("Cache-Control")) {
        unavailableResponse.headers.set("Cache-Control", "private, no-store");
      }
      return unavailableResponse;
    }
  }

  if (!response.headers.has("Cache-Control")) {
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
