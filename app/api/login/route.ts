import { createNexusSession, isAcceptedOperatorName, isAcceptedPassword, safeReturnTo } from "@/lib/nexus-auth";

export async function POST(request: Request) {
  const form = await request.formData();
  const returnTo = safeReturnTo(String(form.get("returnTo") ?? "/"));
  const name = String(form.get("name") ?? "");
  const password = String(form.get("password") ?? "");
  const origin = new URL(request.url).origin;

  if (!isAcceptedOperatorName(name) || !isAcceptedPassword(password)) {
    return Response.redirect(new URL(`/login?error=1&returnTo=${encodeURIComponent(returnTo)}`, origin), 303);
  }

  await createNexusSession(name);
  return Response.redirect(new URL(returnTo, origin), 303);
}
