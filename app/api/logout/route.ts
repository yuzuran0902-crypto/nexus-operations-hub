import { clearNexusSession } from "@/lib/nexus-auth";

export async function POST(request: Request) {
  await clearNexusSession();
  return Response.redirect(new URL("/login?logout=1", request.url), 303);
}
