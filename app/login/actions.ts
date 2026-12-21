"use server";

import { redirect } from "next/navigation";
import { clearNexusSession, createNexusSession, isAcceptedOperatorName, isAcceptedPassword, safeReturnTo } from "@/lib/nexus-auth";

export async function login(form: FormData) {
  const returnTo = safeReturnTo(String(form.get("returnTo") ?? "/"));
  const name = String(form.get("name") ?? "");
  if (!isAcceptedOperatorName(name) || !isAcceptedPassword(String(form.get("password") ?? ""))) {
    redirect(`/login?error=1&returnTo=${encodeURIComponent(returnTo)}`);
  }
  await createNexusSession(name);
  redirect(returnTo);
}

export async function logout() {
  await clearNexusSession();
  redirect("/login?logout=1");
}
