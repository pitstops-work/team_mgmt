import prisma from "@/lib/prisma";
import { MAX_PAYLOAD_CHARS, MAX_ROWS_PER_SESSION, SESSION_RE, readJson, str } from "@/lib/workshop";

// Public (see PUBLIC_PREFIXES in middleware.ts). A workshop session page saves
// a participant's answers here as they go: one row per device per session,
// overwritten on each save.
export async function POST(req: Request) {
  const body = await readJson(req);
  if (!body) return Response.json({ error: "Bad request" }, { status: 400 });

  const deviceId = str(body.device, 80);
  const session = str(body.session, 40);
  const name = str(body.name, 120);
  const team = str(body.team, 120);
  const payload = body.payload ?? {};

  if (!deviceId || !session || !SESSION_RE.test(session)) {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  if (!name || !team) {
    return Response.json({ error: "Name and team are required" }, { status: 400 });
  }
  if (typeof payload !== "object" || JSON.stringify(payload).length > MAX_PAYLOAD_CHARS) {
    return Response.json({ error: "Payload too large" }, { status: 413 });
  }

  const key = { deviceId_session: { deviceId, session } };
  const existing = await prisma.workshopResponse.findUnique({ where: key, select: { id: true } });
  if (!existing) {
    const n = await prisma.workshopResponse.count({ where: { session } });
    if (n >= MAX_ROWS_PER_SESSION) {
      return Response.json({ error: "Session is full" }, { status: 429 });
    }
  }

  await prisma.workshopResponse.upsert({
    where: key,
    create: { deviceId, session, name, team, payload },
    update: { name, team, payload },
  });
  return Response.json({ ok: true });
}
