import { safeReturnTo } from "@/lib/nexus-auth";

export function saveResponse(request: Request, fallback: string, item: string) {
  const requestUrl = new URL(request.url);
  const referer = request.headers.get("referer");
  const previous = referer && URL.canParse(referer) ? new URL(referer) : null;
  const destination = new URL(
    previous?.origin === requestUrl.origin
      ? safeReturnTo(previous.pathname + previous.search)
      : fallback,
    requestUrl.origin,
  );
  destination.searchParams.delete("saved");
  destination.searchParams.delete("saveError");
  destination.searchParams.delete("syncWarning");
  const wantsJson = request.headers.get("accept") === "application/json";
  const origin = request.headers.get("origin");

  function failure(error: string, status: number, reconnectGoogle = false) {
    if (wantsJson) return Response.json({ error, reconnectGoogle }, { status });
    if (status === 401) {
      const returnTo = destination.pathname + destination.search;
      return Response.redirect(new URL(`/login?returnTo=${encodeURIComponent(returnTo)}`, destination), 303);
    }
    destination.searchParams.set("saveError", item);
    if (reconnectGoogle) destination.searchParams.set("googleReconnect", "1");
    return Response.redirect(destination, 303);
  }

  return {
    invalidOrigin: Boolean(origin && origin !== requestUrl.origin),
    failure,
    success(location?: string, warning?: string) {
      const next = location ? new URL(location, destination) : destination;
      if (!location) next.searchParams.set("saved", item);
      if (warning) next.searchParams.set("syncWarning", warning === "reconnect" ? "reconnect" : "1");
      return wantsJson
        ? Response.json({ location: next.pathname + next.search + next.hash })
        : Response.redirect(next, 303);
    },
  };
}
