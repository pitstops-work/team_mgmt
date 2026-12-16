/**
 * Prove that the marking scheme never reaches a candidate.
 *
 *   npx tsx scripts/check-assessment-boundary.ts [outDir]
 *   python3 -I scripts/check-assessment-boundary.py [outDir] [path/to/key.json]
 *
 * This signs in to PRODUCTION as a throwaway candidate and a throwaway panel
 * member, walks the paper the way a candidate does, and dumps everything each
 * one is actually served. The second command does the analysis. Both accounts
 * and the probe submission are deleted in a `finally`, including on failure.
 *
 * Run it after any change to this surface. Three things make a naive version of
 * this check pass when it should fail, all of them found the hard way:
 *
 *  1. **An option list is not an answer.** A box MUST offer its accepted value,
 *     so "the accepted value appears near its key" matches every dropdown ever
 *     rendered. The question is whether anything DISTINGUISHES the right option
 *     — one marked selected, or alternatives missing. A blank placeholder
 *     carrying `selected` is the empty state, not a leak.
 *  2. **The gate hides three parts.** Fifteen of the twenty marked boxes are
 *     behind the Part 2 gate, so a dump taken straight after Start sees five.
 *     "Nothing found" was the gate, not the boundary. This opens it first, and
 *     the analyser FAILS if it cannot match all twenty.
 *  3. **The shared bundles are not the payload.** Tokens like "auto" appear in
 *     every Tailwind/React chunk. The analyser separates the page's own HTML
 *     from the assets, or it reports a leak on every run and gets ignored.
 *
 * The positive control is the panel console: it carries ~68 of 133 fragments.
 * If that number is 0 too, the test is broken, not the boundary.
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import bcrypt from "bcryptjs";
import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { randomBytes } from "crypto";

const BASE = (process.env.NEXTAUTH_URL ?? "https://pitstops.work").trim().replace(/\\n$/, "").replace(/\/+$/, "");
const OUT = process.argv[2] ?? mkdtempSync(join(tmpdir(), "assessment-boundary-"));

type Jar = Map<string, string>;
const cookieHeader = (j: Jar) => [...j].map(([k, v]) => `${k}=${v}`).join("; ");
function absorb(j: Jar, res: Response) {
  for (const line of res.headers.getSetCookie?.() ?? []) {
    const [pair] = line.split(";");
    const i = pair.indexOf("=");
    if (i > 0) j.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
}

async function signIn(email: string, password: string): Promise<Jar> {
  const jar: Jar = new Map();
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`, { headers: { cookie: cookieHeader(jar) } });
  absorb(jar, csrfRes);
  const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };
  const res = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookieHeader(jar) },
    body: new URLSearchParams({ csrfToken, email, password, callbackUrl: `${BASE}/`, json: "true" }),
  });
  absorb(jar, res);
  const who = (await (await fetch(`${BASE}/api/auth/session`, { headers: { cookie: cookieHeader(jar) } })).json()) as {
    user?: { email?: string; role?: string };
  };
  if (who?.user?.email?.toLowerCase() !== email.toLowerCase()) throw new Error(`sign-in failed for ${email}`);
  console.log(`  signed in as ${email} (role ${who.user?.role})`);
  return jar;
}

/** The page's HTML and every same-origin asset it names, written to disk. */
async function dump(jar: Jar, path: string, surface: string, name: string) {
  const res = await fetch(`${BASE}${path}`, { headers: { cookie: cookieHeader(jar), "x-surface": surface } });
  const html = await res.text();
  const urls = new Set<string>();
  for (const m of html.matchAll(/(?:src|href)="(\/_next\/[^"]+)"/g)) urls.add(m[1]);
  for (const m of html.matchAll(/"(\/_next\/static\/chunks\/[^"]+\.js)"/g)) urls.add(m[1]);
  let assets = "";
  for (const u of urls) {
    const a = await fetch(`${BASE}${u}`, { headers: { cookie: cookieHeader(jar) } });
    if (a.ok) assets += "\n/* ===== " + u + " ===== */\n" + (await a.text());
  }
  writeFileSync(`${OUT}/${name}.html`, html);
  writeFileSync(`${OUT}/${name}.assets.js`, assets);
  console.log(`  ${name}: ${res.status}, html ${html.length} bytes, ${urls.size} assets ${assets.length} bytes`);
  return res.status;
}

async function main() {
  const { default: prisma } = await import("../lib/prisma");
  const stamp = randomBytes(4).toString("hex");
  const candEmail = `probe-candidate-${stamp}@pitstops.invalid`;
  const panelEmail = `probe-panel-${stamp}@pitstops.invalid`;
  const pw = randomBytes(18).toString("base64url");
  const hash = await bcrypt.hash(pw, 10);
  let candId = "";
  let panelId = "";

  try {
    candId = (
      await prisma.user.create({
        data: { email: candEmail, name: "Boundary probe (candidate)", password: hash, role: "assessment-candidate" },
      })
    ).id;
    panelId = (
      await prisma.user.create({
        data: { email: panelEmail, name: "Boundary probe (panel)", password: hash, role: "assessment-panel" },
      })
    ).id;
    console.log(`probe accounts created (${stamp}); dumping to ${OUT}`);

    const candJar = await signIn(candEmail, pw);
    const panelJar = await signIn(panelEmail, pw);

    await dump(candJar, "/recruitment/assessment", "assessment.take", "cand-before");
    const start = await fetch(`${BASE}/api/assessment/start`, {
      method: "POST",
      headers: { cookie: cookieHeader(candJar), "content-type": "application/json", "x-surface": "assessment.take" },
    });
    console.log(`  POST /api/assessment/start -> ${start.status} ${JSON.stringify(await start.json())}`);
    await dump(candJar, "/recruitment/assessment", "assessment.take", "cand-during");

    // Parts 3 to 5 sit behind the Part 2 gate, so the dump above cannot see
    // fifteen of the twenty marked boxes. Open the gate and look again —
    // otherwise "nothing found" would be the gate, not the boundary.
    const open = await fetch(`${BASE}/api/assessment/submission`, {
      method: "PUT",
      headers: { cookie: cookieHeader(candJar), "content-type": "application/json", "x-surface": "assessment.take" },
      body: JSON.stringify({ answers: { __opened: "1" } }),
    });
    console.log(`  PUT answers {__opened} -> ${open.status}`);
    await dump(candJar, "/recruitment/assessment", "assessment.take", "cand-opened");

    // ── The window ────────────────────────────────────────────────────────
    // The PR's load-bearing claim is that the ROUTE refuses a late write, not
    // the browser. Waiting an hour is not an option, so move the start back
    // past the deadline and try to save: a 410 is the claim being true.
    const paper = await prisma.assessmentScheme.findUnique({ where: { key: "custodian-paper" } });
    const minutes = (paper?.schemeJson as { windowMinutes?: number } | null)?.windowMinutes ?? 60;
    await prisma.assessmentSubmission.updateMany({
      where: { candidateId: candId },
      data: { startedAt: new Date(Date.now() - (minutes + 1) * 60_000) },
    });
    const late = await fetch(`${BASE}/api/assessment/submission`, {
      method: "PUT",
      headers: { cookie: cookieHeader(candJar), "content-type": "application/json", "x-surface": "assessment.take" },
      body: JSON.stringify({ answers: { s1: "In scope" } }),
    });
    const lateBody = (await late.json()) as Record<string, unknown>;
    const after = await prisma.assessmentSubmission.findFirst({
      where: { candidateId: candId },
      select: { status: true, answersJson: true },
    });
    const saved = (after?.answersJson ?? {}) as Record<string, string>;
    console.log(`  window: PUT ${minutes + 1} min after Start -> ${late.status} ${JSON.stringify(lateBody).slice(0, 110)}`);
    console.log(`          status is now "${after?.status}"; the late answer was ${saved.s1 ? "WRITTEN ANYWAY" : "not written"}`);
    await dump(candJar, "/recruitment/assessment", "assessment.take", "cand-closed");

    const sub = await prisma.assessmentSubmission.findFirst({ where: { candidateId: candId }, select: { id: true } });
    if (!sub) throw new Error("Start created no submission row");
    await dump(panelJar, `/recruitment/assessment/review/${sub.id}`, "assessment.review", "panel-console");
    await dump(panelJar, `/recruitment/assessment/review/${sub.id}/sheet`, "assessment.review", "panel-sheet");
    await dump(panelJar, "/recruitment/assessment/review", "assessment.review", "panel-list");
  } finally {
    if (candId) {
      await prisma.assessmentSubmission.deleteMany({ where: { candidateId: candId } });
      await prisma.user.delete({ where: { id: candId } }).catch(() => {});
    }
    if (panelId) await prisma.user.delete({ where: { id: panelId } }).catch(() => {});
    console.log("probe accounts deleted");
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error("FAILED:", e); process.exit(1); });
