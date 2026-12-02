import { createHash } from "node:crypto";

// Shared by the public /api/workshop/ routes. These are unauthenticated by
// design (participants join a session page by name + team, no account), so the
// limits below stand in for a session.

export const SESSION_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const MAX_BODY_BYTES = 110_000; // payload cap is 100k; headroom for the envelope
export const MAX_PAYLOAD_CHARS = 100_000;
export const MAX_ROWS_PER_SESSION = 500; // a workshop room, not the internet

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** Trimmed, length-capped string, or null when missing/blank. */
export function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

/** Parse a JSON body, refusing anything over the byte cap before parsing. */
export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
