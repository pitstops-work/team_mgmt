/**
 * Load the candidate paper into the DB, out of band.
 *
 *   npx tsx scripts/load-custodian-paper.ts ~/urban-mis-hiring/build/paper.json
 *
 * Build that file first, in the private assessment repo:
 *
 *   python3 tools/build-paper.py
 *
 * The paper is not a secret — candidates read it — but it is not committed here
 * either, for two reasons. It is still being revised, and behind this script a
 * revision is live within a minute instead of a deploy; and the nine request
 * bodies are verbatim, so the only copy that should exist is the one in
 * docs/mis-custodian-assignment.md that build-paper.py reads.
 *
 * Re-running replaces the row. The guard worth reading is the one on DROPPED
 * ANSWER KEYS: answers are stored under the field keys the paper defined at the
 * time, so a revision that renames or removes a field leaves those answers
 * unreachable in the console. This script counts how many submissions actually
 * hold answers under a key that is about to disappear, and says so before it
 * writes. --check stops after the report.
 *
 * .env.local == production Neon (see [[local_prod_shared_db]]): running this
 * locally writes to prod, which is the intent. Warm instances cache the paper
 * for 60s.
 */

import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import { createHash } from "crypto";
import { readFileSync } from "fs";
import { resolve } from "path";
import { allFieldKeys, validatePaper, OPENED_KEY } from "../lib/assessment/paperTypes";

const PAPER_KEY = "custodian-paper";

function usage(msg: string): never {
  console.error(`[load-custodian-paper] ${msg}`);
  console.error("usage: npx tsx scripts/load-custodian-paper.ts <path/to/paper.json> [--check]");
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) usage("no path to paper.json given");

  const raw = readFileSync(resolve(file), "utf8");
  const sha = createHash("sha256").update(raw, "utf8").digest("hex").slice(0, 12);

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    usage(`${file} is not JSON (${e instanceof Error ? e.message : "unknown"})`);
  }

  // The same validator the loader runs, so nothing gets written that the app
  // would then refuse to serve.
  const got = validatePaper(parsed);
  if ("bad" in got) usage(`${file} is not a valid paper: ${got.bad}`);
  const { paper, marking } = got;

  const keys = allFieldKeys(paper);
  console.log(
    `[load-custodian-paper] ${file}: revised ${paper.revised ?? "—"}, ` +
      `${paper.parts.length} parts, ${keys.length} answer fields, ` +
      `${marking.parts.reduce((t, p) => t + p.max, 0)} marks ` +
      `(${marking.auto.reduce((t, a) => t + a.marks, 0)} marked automatically), ` +
      `${paper.windowMinutes} minutes, sha ${sha}`,
  );

  const { default: prisma } = await import("../lib/prisma");

  const existing = await prisma.assessmentScheme.findUnique({ where: { key: PAPER_KEY } });
  if (existing) {
    const prev = validatePaper(existing.schemeJson);
    if ("paper" in prev) {
      const before = allFieldKeys(prev.paper);
      const dropped = before.filter((k) => !keys.includes(k));
      const added = keys.filter((k) => !before.includes(k));
      if (added.length) console.log(`[load-custodian-paper] new fields: ${added.join(", ")}`);
      if (dropped.length) {
        // Which of those keys anyone has actually answered. A dropped key that
        // nobody used is housekeeping; one with answers behind it is data the
        // console will stop showing.
        const subs = await prisma.assessmentSubmission.findMany({ select: { answersJson: true } });
        const hit = new Map<string, number>();
        for (const s of subs) {
          const a = (s.answersJson ?? {}) as Record<string, unknown>;
          for (const k of dropped) {
            if (k !== OPENED_KEY && typeof a[k] === "string" && (a[k] as string).trim()) {
              hit.set(k, (hit.get(k) ?? 0) + 1);
            }
          }
        }
        const withData = [...hit.entries()].map(([k, n]) => `${k} (${n})`);
        console.warn(
          `[load-custodian-paper] WARNING — ${dropped.length} field(s) disappear in this revision: ` +
            `${dropped.join(", ")}.` +
            (withData.length
              ? ` Answers already recorded under: ${withData.join(", ")} — those stay in the stored ` +
                `JSON but the review console will no longer display them. Keep the old key, or mark ` +
                `those submissions before loading this.`
              : " No submission has an answer under any of them."),
        );
      }
      if (prev.paper.revised !== paper.revised) {
        console.log(`[load-custodian-paper] revision ${prev.paper.revised ?? "—"} → ${paper.revised ?? "—"}`);
      }
    } else {
      console.warn(`[load-custodian-paper] the existing row does not parse as a paper (${prev.bad}); replacing it.`);
    }
    console.log(`[load-custodian-paper] replacing the existing row (sha ${existing.sourceSha ?? "—"} → ${sha}).`);
  } else {
    console.log("[load-custodian-paper] no paper row yet; creating it.");
  }

  if (check) {
    console.log("[load-custodian-paper] --check: nothing written.");
    await prisma.$disconnect();
    return;
  }

  await prisma.assessmentScheme.upsert({
    where: { key: PAPER_KEY },
    create: { key: PAPER_KEY, schemeJson: parsed as never, sourceSha: sha, version: 1 },
    update: { schemeJson: parsed as never, sourceSha: sha, version: { increment: 1 } },
  });

  console.log("[load-custodian-paper] written. The paper changes for everyone within 60s (paper cache TTL).");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
