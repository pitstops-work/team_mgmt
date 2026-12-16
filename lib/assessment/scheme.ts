/**
 * Loads the Product Custodian marking scheme — SERVER SIDE ONLY.
 *
 * This is the whole point of porting the assessment out of the artifact. The
 * answer key must never reach a candidate's browser: not in the HTML, not in a
 * JSON prop, not in a bundled chunk. So:
 *
 *   - `import "server-only"` makes importing this from a "use client" module a
 *     BUILD failure, not a runtime surprise. If you need a band label on the
 *     client, pass the one string, never the object.
 *   - The scheme content is not in this repository (`pitstops-work/team_mgmt`
 *     is public on GitHub). It is authored in `key/key.json` in the private
 *     assessment repo and arrives here out of band.
 *   - Nothing in this module is called from the candidate page. The reviewer
 *     pages call `loadScheme()`; the candidate page imports
 *     `lib/assessment/paperTypes` and the loaded paper only.
 *
 * Load order, first hit wins:
 *
 *   1. `AssessmentScheme` row in the DB, key "custodian" — the production path.
 *      Seeded with `pnpm tsx scripts/load-custodian-scheme.ts <path/to/key.json>`
 *      from a machine that has the private repo checked out. Nothing about the
 *      scheme is committed, deployed or logged by that script beyond its sha.
 *   2. `CUSTODIAN_SCHEME_JSON` — the whole key.json as a string, raw or base64.
 *      For a preview deployment with no DB write. ~42 KB raw, ~56 KB base64, so
 *      watch the platform's total env-var budget; the DB row is preferred.
 *   3. `CUSTODIAN_SCHEME_PATH` — an absolute path to key.json on disk, for local
 *      development against the private checkout.
 *
 * Cached in-process for 60s, matching ROLE_PERMS_TTL_MS in lib/rbac.ts: a
 * re-seed goes live within a minute on a warm instance without a redeploy.
 */

import "server-only";

import { createHash } from "crypto";
import { readFile } from "fs/promises";
import prisma from "../prisma";
import type { Scheme, SchemeLoad, SchemeSource } from "./schemeTypes";

export const SCHEME_KEY = "custodian";

const TTL_MS = 60_000;
let cached: { value: SchemeLoad; expires: number } | null = null;

function sha(raw: string) {
  return createHash("sha256").update(raw, "utf8").digest("hex").slice(0, 12);
}

/**
 * Structural check. A half-loaded scheme is worse than none: the reviewer
 * would see a console with empty panels and no way to tell whether the
 * candidate left a part blank or the key did.
 */
function validate(value: unknown): Scheme | null {
  if (!value || typeof value !== "object") return null;
  const s = value as Partial<Scheme>;
  if (!s.parts || typeof s.parts !== "object") return null;
  if (!s.tickets || typeof s.tickets !== "object") return null;
  if (!Array.isArray(s.rejects) || !Array.isArray(s.overrides)) return null;
  for (const p of ["p1", "p2", "p3", "p4", "p5"] as const) {
    const part = (s.parts as Record<string, unknown>)[p];
    if (!part || typeof part !== "object") return null;
    if (!Array.isArray((part as { bands?: unknown }).bands)) return null;
  }
  return s as Scheme;
}

function fromString(raw: string): { scheme: Scheme; sourceSha: string } | null {
  const text = raw.trim();
  if (!text) return null;
  // Accept base64 as well as raw JSON — a 42 KB JSON blob with newlines in it
  // does not survive every env-var editor intact.
  const candidates = text.startsWith("{") ? [text] : [text, safeB64(text)];
  for (const c of candidates) {
    if (!c) continue;
    try {
      const scheme = validate(JSON.parse(c));
      if (scheme) return { scheme, sourceSha: sha(c) };
    } catch {
      /* try the next decoding */
    }
  }
  return null;
}

function safeB64(text: string): string | null {
  try {
    return Buffer.from(text.replace(/\s+/g, ""), "base64").toString("utf8");
  } catch {
    return null;
  }
}

async function load(): Promise<SchemeLoad> {
  const tried: string[] = [];

  // 1. DB row.
  try {
    const row = await prisma.assessmentScheme.findUnique({ where: { key: SCHEME_KEY } });
    if (row) {
      const scheme = validate(row.schemeJson);
      if (scheme) {
        return {
          ok: true,
          scheme,
          source: "db" as SchemeSource,
          revised: scheme.revised ?? "—",
          sourceSha: row.sourceSha ?? null,
        };
      }
      tried.push("the AssessmentScheme row exists but does not parse as a scheme");
    } else {
      tried.push("no AssessmentScheme row");
    }
  } catch (e) {
    tried.push(`DB read failed (${e instanceof Error ? e.message : "unknown"})`);
  }

  // 2. Env var.
  const env = process.env.CUSTODIAN_SCHEME_JSON;
  if (env) {
    const got = fromString(env);
    if (got) {
      return { ok: true, scheme: got.scheme, source: "env", revised: got.scheme.revised ?? "—", sourceSha: got.sourceSha };
    }
    tried.push("CUSTODIAN_SCHEME_JSON is set but did not parse");
  } else {
    tried.push("CUSTODIAN_SCHEME_JSON unset");
  }

  // 3. File on disk.
  const path = process.env.CUSTODIAN_SCHEME_PATH;
  if (path) {
    try {
      const got = fromString(await readFile(path, "utf8"));
      if (got) {
        return { ok: true, scheme: got.scheme, source: "file", revised: got.scheme.revised ?? "—", sourceSha: got.sourceSha };
      }
      tried.push(`${path} did not parse`);
    } catch (e) {
      tried.push(`could not read CUSTODIAN_SCHEME_PATH (${e instanceof Error ? e.message : "unknown"})`);
    }
  } else {
    tried.push("CUSTODIAN_SCHEME_PATH unset");
  }

  return { ok: false, reason: tried.join("; ") };
}

export async function loadScheme(): Promise<SchemeLoad> {
  if (cached && cached.expires > Date.now()) return cached.value;
  const value = await load();
  // Cache failures too, but briefly — a reviewer refreshing after a re-seed
  // should not wait a minute, and a missing scheme should not hammer the DB.
  cached = { value, expires: Date.now() + (value.ok ? TTL_MS : 5_000) };
  return value;
}

export function invalidateSchemeCache() {
  cached = null;
}
