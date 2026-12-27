import { safeReturnTo, signInNexus } from "@/lib/nexus-auth";

export async function POST(request: Request) {
  const form = await request.formData();
  const returnTo = safeReturnTo(String(form.get("returnTo") ?? "/"));
  const name = String(form.get("name") ?? "");
  const password = String(form.get("password") ?? "");
  const origin = new URL(request.url).origin;

  if (!(await signInNexus(name, password))) {
    return Response.redirect(new URL(`/login?error=1&returnTo=${encodeURIComponent(returnTo)}`, origin), 303);
  }

  return Response.redirect(new URL(returnTo, origin), 303);
}
