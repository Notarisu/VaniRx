import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { isValidSession, SESSION_COOKIE } from "@/lib/auth/session";
import { openLive, UserError, type Live } from "@/lib/server/context";

export async function isSignedIn(live: Live): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value, live.env);
}

/** Opens a visit page. Anyone who is not signed in, or whose setup is incomplete, goes to the clinic page. */
export async function openVisitPage<T>(visitId: string, load: (live: Live) => Promise<T>): Promise<T> {
  if (!z.uuid().safeParse(visitId).success) notFound();
  let live: Live;
  try {
    live = openLive();
  } catch {
    redirect("/clinic");
  }
  if (!(await isSignedIn(live))) redirect("/clinic");
  try {
    return await load(live);
  } catch (error) {
    if (error instanceof UserError && error.status === 404) notFound();
    throw error;
  }
}
