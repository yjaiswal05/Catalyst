import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isMissingSession } from "@/lib/supabase/claims";
import { getSupabaseConfig } from "@/lib/supabase/config";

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

  const { data, error } = await supabase.auth.getClaims();
  if (error && !isMissingSession(error)) {
    console.error("Could not verify the Supabase session in proxy:", error);
    throw new Error("Unable to verify your session. Please try again later.");
  }

  const path = request.nextUrl.pathname;
  const isPageRequest = request.method === "GET" || request.method === "HEAD";
  const isDashboard = path === "/dashboard" || path.startsWith("/dashboard/");
  const isAuthPage = path === "/login" || path === "/signup";
  const destination =
    isPageRequest && isDashboard && !data?.claims?.sub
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

  if (!response.headers.has("Cache-Control")) {
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
