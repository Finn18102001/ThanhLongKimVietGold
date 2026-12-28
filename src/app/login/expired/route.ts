import { NextResponse } from "next/server";
import { clearPosAuthSession, forceSignOutLoginPath } from "../clear-pos-session";

export async function GET(request: Request) {
  const reason = new URL(request.url).searchParams.get("reason") ?? "session";
  await clearPosAuthSession(reason);
  return NextResponse.redirect(new URL(forceSignOutLoginPath(reason), request.url));
}
