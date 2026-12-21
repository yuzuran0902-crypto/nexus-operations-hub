import { connectGoogleAccount, verifyOAuthState } from "@/lib/google-calendar";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") || "";
  const oauthError = url.searchParams.get("error");
  if (oauthError) return Response.redirect(new URL(`/?view=settings&tab=connections&google=cancelled`, url.origin), 302);
  if (!code || !await verifyOAuthState(state)) {
    return Response.redirect(new URL(`/?view=settings&tab=connections&google=error&message=${encodeURIComponent("認証情報を確認できませんでした。もう一度接続してください。")}`, url.origin), 302);
  }
  try {
    await connectGoogleAccount(code);
    return Response.redirect(new URL("/?view=settings&tab=connections&google=connected", url.origin), 302);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google連携に失敗しました";
    return Response.redirect(new URL(`/?view=settings&tab=connections&google=error&message=${encodeURIComponent(message)}`, url.origin), 302);
  }
}
