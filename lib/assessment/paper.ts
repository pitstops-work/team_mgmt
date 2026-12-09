/**
 * Loads the candidate paper — SERVER SIDE ONLY.
 *
 * The paper is not a secret: every candidate reads it. It is loaded at runtime
 * for a different reason — it is still being written. Behind this loader, a
 * revision is a row update and goes live within a minute; committed as a
 * TypeScript module, every comma cost a deploy.
 *
 * `import "server-only"` is here because this module reaches prisma, and a
 * value imported from a prisma-importing module into a "use client" file passes
 * `tsc` and then fails `next build` with `Can't resolve 'dns'`. Failing at the
 * import is better than failing at the build. The client gets the loaded
 * `Paper` as a prop, and its types and key helpers from
 * `lib/assessment/paperTypes`, which touches neither prisma nor this file.
 *
 * Load order, first hit wins — the same three sources as the marking scheme:
 *
 *   1. `AssessmentScheme` row, key "custodian-paper". The production path.
 *      Written by `npx tsx scripts/load-custodian-paper.ts <paper.json>`.
 *      (One table, two kinds of row: the scheme under "custodian" and the paper
 *      under "custodian-paper". Each loader validates its own shape, and
 *      neither will accept the other's row.)
 *   2. `CUSTODIAN_PAPER_JSON` — the whole paper.json, raw or base64.
 *   3. `CUSTODIAN_PAPER_PATH` — an absolute path on disk, for local work
 *      against the private checkout.
 *
 * Cached in-process for 60s, as the scheme is.
 */

import "server-only";

import { createHash } from "crypto";
import { readFile } from "fs/promises";
import prisma from "../prisma";
import { validatePaper, type Marking, type Paper, type PaperLoad, type PaperSource } from "./paperTypes";

export const PAPER_KEY = "custodian-paper";

const TTL_MS = 60_000;
let cached: { value: PaperLoad; expires: number } | null = null;

function sha(raw: string) {
  return createHash("sha256").update(raw, "utf8").digest("hex").slice(0, 12);
}

function fromString(raw: string): { paper: Paper; marking: Marking; sourceSha: string } | { bad: string } | null {
  const text = raw.trim();
  if (!text) return null;
  const candidates = text.startsWith("{") ? [text] : [text, safeB64(text)];
  let bad: string | null = null;
  for (const c of candidates) {
    if (!c) continue;
    try {
      const got = validatePaper(JSON.parse(c));
      if ("paper" in got) return { paper: got.paper, marking: got.marking, sourceSha: sha(c) };
      bad = got.bad;
    } catch {
      /* try the next decoding */
    }
  }
  return bad ? { bad } : null;
}

function safeB64(text: string): string | null {
  try {
    return Buffer.from(text.replace(/\s+/g, ""), "base64").toString("utf8");
  } catch {
    return null;
  }
}

async function load(): Promise<PaperLoad> {
  const tried: string[] = [];

  // 1. DB row.
  try {
    const row = await prisma.assessmentScheme.findUnique({ where: { key: PAPER_KEY } });
    if (row) {
      const got = validatePaper(row.schemeJson);
      if ("paper" in got) {
        return {
          ok: true,
          paper: got.paper,
          marking: got.marking,
          source: "db" as PaperSource,
          revised: got.paper.revised ?? "—",
          sourceSha: row.sourceSha ?? null,
        };
      }
      tried.push(`the "${PAPER_KEY}" row is not a valid paper (${got.bad})`);
    } else {
      tried.push(`no "${PAPER_KEY}" row`);
    }
  } catch (e) {
    tried.push(`DB read failed (${e instanceof Error ? e.message : "unknown"})`);
  }

  // 2. Env var.
  const env = process.env.CUSTODIAN_PAPER_JSON;
  if (env) {
    const got = fromString(env);
    if (got && "paper" in got) {
      return { ok: true, paper: got.paper, marking: got.marking, source: "env", revised: got.paper.revised ?? "—", sourceSha: got.sourceSha };
    }
    tried.push(got && "bad" in got ? `CUSTODIAN_PAPER_JSON is invalid (${got.bad})` : "CUSTODIAN_PAPER_JSON is set but did not parse");
  } else {
    tried.push("CUSTODIAN_PAPER_JSON unset");
  }

  // 3. File on disk.
  const path = process.env.CUSTODIAN_PAPER_PATH;
  if (path) {
    try {
      const got = fromString(await readFile(path, "utf8"));
      if (got && "paper" in got) {
        return { ok: true, paper: got.paper, marking: got.marking, source: "file", revised: got.paper.revised ?? "—", sourceSha: got.sourceSha };
      }
      tried.push(got && "bad" in got ? `${path} is invalid (${got.bad})` : `${path} did not parse`);
    } catch (e) {
      tried.push(`could not read CUSTODIAN_PAPER_PATH (${e instanceof Error ? e.message : "unknown"})`);
    }
  } else {
    tried.push("CUSTODIAN_PAPER_PATH unset");
  }

  return { ok: false, reason: tried.join("; ") };
}

export async function loadPaper(): Promise<PaperLoad> {
  if (cached && cached.expires > Date.now()) return cached.value;
  const value = await load();
  cached = { value, expires: Date.now() + (value.ok ? TTL_MS : 5_000) };
  return value;
}

export function invalidatePaperCache() {
  cached = null;
}

// The shape check itself lives in ./paperTypes (validatePaper), so the load
// script validates against exactly what the loader will accept.
