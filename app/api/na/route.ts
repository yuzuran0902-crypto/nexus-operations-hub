import { createNa } from "@/lib/na";
import { safeReturnTo } from "@/lib/nexus-auth";

function returnUrl(request: Request) {
  const requestUrl = new URL(request.url);
  const referer = request.headers.get("referer");
  if (!referer) return new URL("/", requestUrl.origin);

  try {
    const candidate = new URL(referer);
    if (candidate.origin !== requestUrl.origin) return new URL("/", requestUrl.origin);
    return new URL(safeReturnTo(`${candidate.pathname}${candidate.search}`), requestUrl.origin);
  } catch {
    return new URL("/", requestUrl.origin);
  }
}

export async function POST(request: Request) {
  const destination = returnUrl(request);
  destination.searchParams.delete("saved");
  destination.searchParams.delete("saveError");

  try {
    const form = await request.formData();
    await createNa(form, String(form.get("naMode")) === "follow" ? "follow" : "action");
    destination.searchParams.set(
      "saved",
      String(form.get("naDestination")) === "1on1設定" ? "meeting" : "na",
    );
  } catch (error) {
    console.error("Failed to create NA", error);
    if (error instanceof Error && error.message === "ログインが必要です") {
      const returnTo = safeReturnTo(`${destination.pathname}${destination.search}`);
      return Response.redirect(new URL(`/login?returnTo=${encodeURIComponent(returnTo)}`, destination.origin), 303);
    }
    destination.searchParams.set("saveError", "na");
  }

  return Response.redirect(destination, 303);
}
