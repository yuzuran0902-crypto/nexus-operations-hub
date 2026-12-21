"use server";

import { redirect } from "next/navigation";
import { clearNexusSession, createNexusSession, isAcceptedPassword, safeReturnTo } from "@/lib/nexus-auth";

export async function login(form: FormData) {
  const returnTo = safeReturnTo(String(form.get("returnTo") ?? "/"));
  if (!isAcceptedPassword(String(form.get("password") ?? ""))) {
    redirect(`/login?error=1&returnTo=${encodeURIComponent(returnTo)}`);
  }
  await createNexusSession();
  redirect(returnTo);
}

export async function logout() {
  await clearNexusSession();
  redirect("/login?logout=1");
}
