/**
 * Load the Product Custodian marking scheme into the DB, out of band.
 *
 *   pnpm tsx scripts/load-custodian-scheme.ts ~/urban-mis-hiring/key/key.json
 *
 * The scheme is the answer key. It is NOT in this repository and must never be
 * committed here — `pitstops-work/team_mgmt` is public on GitHub. This script
 * reads key.json from wherever the private assessment repo
 * (kotlerster-sudo/urban-mis-hiring) is checked out and writes it into the
 * `assessment_schemes` row that lib/assessment/scheme.ts reads. Nothing is
 * copied into the working tree and nothing but the sha is printed.
 *
 * Re-running overwrites the row — that is how a scheme edit reaches the
 * reviewers. One caveat: AssessmentScore stores TICKED REJECTS AND SIGNALS AS
 * INDICES into the scheme's `rejects` / `overrides` arrays, so a re-seed that
 * REORDERS either array silently re-labels every tick already recorded. Append
 * to those arrays; never insert or reorder. --check tells you before you write.
 *
 * .env.local == production Neon (see [[local_prod_shared_db]]): running this
 * locally writes to prod, which is the intent. The in-process scheme cache on
 * warm instances is 60s, so give it a minute or redeploy.
 */

import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import { createHash } from "crypto";
import { readFileSync } from "fs";
import { resolve } from "path";

const SCHEME_KEY = "custodian";

function usage(msg: string): never {
  console.error(`[load-custodian-scheme] ${msg}`);
  console.error("usage: pnpm tsx scripts/load-custodian-scheme.ts <path/to/key.json> [--check]");
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) usage("no path to key.json given");

  const raw = readFileSync(resolve(file), "utf8");
  const sha = createHash("sha256").update(raw, "utf8").digest("hex").slice(0, 12);

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    usage(`${file} is not JSON (${e instanceof Error ? e.message : "unknown"})`);
  }

  const s = parsed as Record<string, unknown>;
  const parts = s.parts as Record<string, unknown> | undefined;
  const tickets = s.tickets as Record<string, unknown> | undefined;
  const rejects = s.rejects as unknown[] | undefined;
  const overrides = s.overrides as unknown[] | undefined;
  if (!parts || !tickets || !Array.isArray(rejects) || !Array.isArray(overrides)) {
    usage("that file does not look like key.json (expected parts, tickets, rejects, overrides)");
  }
  for (const p of ["p1", "p2", "p3", "p4", "p5"]) {
    if (!parts[p]) usage(`key.json is missing parts.${p}`);
  }

  console.log(
    `[load-custodian-scheme] ${file}: ${Object.keys(parts).length} parts, ` +
      `${Object.keys(tickets).length} tickets, ${rejects.length} rejects, ` +
      `${overrides.length} override signals, revised ${String(s.revised ?? "—")}, sha ${sha}`,
  );

  const { default: prisma } = await import("../lib/prisma");

  const existing = await prisma.assessmentScheme.findUnique({ where: { key: SCHEME_KEY } });
  if (existing) {
    const old = existing.schemeJson as { rejects?: unknown[]; overrides?: unknown[] } | null;
    const oldRejects = Array.isArray(old?.rejects) ? old!.rejects! : [];
    const oldOverrides = Array.isArray(old?.overrides) ? old!.overrides! : [];
    // Indices already recorded on scores point into the OLD arrays. A changed
    // prefix means a tick now reads as a different reject.
    const shifted: string[] = [];
    for (const [name, before, after] of [
      ["rejects", oldRejects, rejects],
      ["overrides", oldOverrides, overrides],
    ] as const) {
      for (let i = 0; i < Math.min(before.length, after.length); i++) {
        if (JSON.stringify(before[i]) !== JSON.stringify(after[i])) {
          shifted.push(`${name}[${i}]`);
        }
      }
      if (after.length < before.length) shifted.push(`${name} got shorter (${before.length} → ${after.length})`);
    }
    if (shifted.length) {
      console.warn(
        `[load-custodian-scheme] WARNING — these entries changed in place: ${shifted.join(", ")}. ` +
          `Any tick already saved against them on an AssessmentScore now means something else. ` +
          `Re-check the marked submissions, or append instead of editing.`,
      );
    }
    console.log(`[load-custodian-scheme] replacing the existing row (sha ${existing.sourceSha ?? "—"} → ${sha}).`);
  }

  if (check) {
    console.log("[load-custodian-scheme] --check: nothing written.");
    await prisma.$disconnect();
    return;
  }

  await prisma.assessmentScheme.upsert({
    where: { key: SCHEME_KEY },
    create: { key: SCHEME_KEY, schemeJson: parsed as never, sourceSha: sha, version: 1 },
    update: { schemeJson: parsed as never, sourceSha: sha, version: { increment: 1 } },
  });

  console.log("[load-custodian-scheme] written. Reviewer screens pick it up within 60s (scheme cache TTL).");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
