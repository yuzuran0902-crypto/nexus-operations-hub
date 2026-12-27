"use server";

import { redirect } from "next/navigation";
import { clearNexusSession, safeReturnTo, signInNexus } from "@/lib/nexus-auth";

export async function login(form: FormData) {
  const returnTo = safeReturnTo(String(form.get("returnTo") ?? "/"));
  const name = String(form.get("name") ?? "");
  if (!(await signInNexus(name, String(form.get("password") ?? "")))) {
    redirect(`/login?error=1&returnTo=${encodeURIComponent(returnTo)}`);
  }
  redirect(returnTo);
}

export async function logout() {
  await clearNexusSession();
  redirect("/login?logout=1");
}
