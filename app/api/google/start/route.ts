import { googleAuthorizationUrl } from "@/lib/google-calendar";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return Response.redirect(await googleAuthorizationUrl(), 302);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google連携を開始できませんでした";
    return Response.redirect(new URL(`/?view=settings&tab=connections&google=error&message=${encodeURIComponent(message)}`, request.url), 302);
  }
}
