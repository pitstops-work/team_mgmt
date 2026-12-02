import { createHash } from "node:crypto";
import prisma from "@/lib/prisma";
import { SESSION_RE, readJson, str } from "@/lib/workshop";

// Public (see PUBLIC_PREFIXES in middleware.ts). What a participant may see of
// other people's answers on a session page: each row's team, the choice,
// comment and city note on each item, and the likes given. It never returns
// names, contact details or device ids. Only a device that has already saved a
// row (that is, has joined) may read, and `me` marks the caller's own row.
export async function POST(req: Request) {
  const body = await readJson(req);
  const session = body && str(body.session, 40);
  const device = body && str(body.device, 80);
  if (!session || !SESSION_RE.test(session) || !device) {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  const joined = await prisma.workshopResponse.findFirst({
    where: { deviceId: device },
    select: { id: true },
  });
  if (!joined) return Response.json({ error: "Not allowed" }, { status: 403 });

  const rows = await prisma.workshopResponse.findMany({
    where: { session },
    select: { deviceId: true, team: true, payload: true },
    orderBy: { updatedAt: "asc" },
  });

  const out = rows.map((r) => {
    const p =
      r.payload && typeof r.payload === "object" && !Array.isArray(r.payload)
        ? (r.payload as Record<string, unknown>)
        : {};
    return {
      id: createHash("sha256").update(r.deviceId + ":" + session).digest("hex").slice(0, 12),
      me: r.deviceId === device,
      team: r.team,
      items: p.items ?? {},
      likes: p.likes ?? {},
    };
  });
  return Response.json(out, { headers: { "Cache-Control": "no-store" } });
}
