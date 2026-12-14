import { db } from "@/lib/db";
import { orNotFound } from "@/lib/route-errors";
import { sharedAircraftPhoto } from "@/lib/services/confirmation";

/** The aircraft photo on a shared confirmation, by the same signed link (no session). */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return orNotFound(async () => {
    const url = await sharedAircraftPhoto(db, token);
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=300" } });
  });
}
