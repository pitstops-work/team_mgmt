import prisma from "@/lib/prisma";
import { SESSION_RE, hashKey, readJson, str } from "@/lib/workshop";

// Public route, key-gated: the facilitator tally on a workshop session page
// reads every response for that session. `session: null` returns all sessions
// (for aggregation). A wrong key and a missing key look the same.
export async function POST(req: Request) {
  const body = await readJson(req);
  const key = body && str(body.key, 200);
  if (!key) return Response.json({ error: "Not allowed" }, { status: 403 });

  const ok = await prisma.workshopKey.findUnique({ where: { keyHash: hashKey(key) } });
  if (!ok) return Response.json({ error: "Not allowed" }, { status: 403 });

  const session = body.session == null ? null : str(body.session, 40);
  if (session !== null && !SESSION_RE.test(session)) {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  const rows = await prisma.workshopResponse.findMany({
    where: session ? { session } : {},
    select: { session: true, name: true, team: true, payload: true, updatedAt: true },
    orderBy: [{ team: "asc" }, { name: "asc" }],
  });
  return Response.json(rows, { headers: { "Cache-Control": "no-store" } });
}
