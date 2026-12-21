import { googleAuthorizationUrl } from "@/lib/google-calendar";
import { hasNexusSession } from "@/lib/nexus-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!await hasNexusSession()) {
    return Response.redirect(new URL("/login?returnTo=%2F%3Fview%3Dsettings%26tab%3Dconnections", request.url), 302);
  }
  try {
    return Response.redirect(await googleAuthorizationUrl(), 302);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google連携を開始できませんでした";
    return Response.redirect(new URL(`/?view=settings&tab=connections&google=error&message=${encodeURIComponent(message)}`, request.url), 302);
  }
}
