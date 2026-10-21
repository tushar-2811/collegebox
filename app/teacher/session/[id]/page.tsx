import { redirect } from "next/navigation";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { SessionClient } from "./session-client";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireOnboardedUser();
  if (user.role === "student") redirect("/student");
  const context = await getUserContext(user);
  const { id } = await params;
  return <SessionClient role={user.role} id={id} shellUser={shellUser(user, context.detail)} />;
}
