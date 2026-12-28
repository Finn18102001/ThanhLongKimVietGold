import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicConfig } from "@/shared/supabase/env";

function redirectPreservingCookies(url: URL, sessionResponse: NextResponse) {
  const redirectResponse = NextResponse.redirect(url);
  sessionResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, publishableKey } = getSupabasePublicConfig();

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // START - ECO0692_ANHNT - P28 - 28/12/2026
  // getClaims refreshes the session like getUser, but verifies ES256 JWTs locally (cached JWKS).
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims?.sub ? claimsData.claims : null;
  // END - ECO0692_ANHNT - P28 - 28/12/2026

  const pathname = request.nextUrl.pathname;
  const isLogin = pathname === "/login";
  const isLoginOtp = pathname === "/login/otp";
  const isLoginExpired = pathname === "/login/expired";
  if (!user && !isLogin && !isLoginOtp && !isLoginExpired) {
    const redirect = new URL("/login", request.url);
    redirect.searchParams.set("next", pathname);
    return redirectPreservingCookies(redirect, response);
  }
  // Password page only — allow /login/otp while Auth session exists but OTP pending.
  if (user && isLogin) {
    // getClaims still accepts a locally valid JWT after Auth sign-out; confirm with Auth
    // before bouncing /login → / so an expired POS session can stay on the login form.
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();
    if (authUser) {
      return redirectPreservingCookies(new URL("/", request.url), response);
    }
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|brand/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
