/**
 * Seed the `assessment.*` permissions, grant them to super-admin, and create
 * the `assessment-candidate` role. Idempotent — safe to re-run.
 *
 *   pnpm tsx scripts/seed-assessment-perms.ts
 *
 * Written as a targeted script rather than scripts/seed-role.ts, because per
 * [[rbac_system]] `seedRole()` deletes and recreates ALL of a role's grants and
 * would drop anything an admin edited via /settings/roles. This only upserts
 * the four Permission rows, super-admin's grants, and the candidate role.
 *
 * `assessment.read` / `.list` / `.score` are deliberately NOT granted to any
 * other role: the review screens show the marking scheme and the submissions
 * are candidate PII. Grant them per panel member from /settings/roles.
 *
 * .env.local == production Neon ([[local_prod_shared_db]]). The RBAC cache is
 * 60s (ROLE_PERMS_TTL_MS), so grants take up to a minute to go live.
 */

import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

const ACTIONS = ["take", "list", "read", "score"] as const;
const CANDIDATE_ROLE = "assessment-candidate";

async function main() {
  const { default: prisma } = await import("../lib/prisma");
  const { ROLES_CONFIG } = await import("../lib/rbacSeed");

  // 1. Permission catalog rows.
  const perms = await Promise.all(
    ACTIONS.map((action) =>
      prisma.permission.upsert({
        where: { resource_action: { resource: "assessment", action } },
        create: { resource: "assessment", action },
        update: {},
      }),
    ),
  );
  console.log(`[seed-assessment-perms] ${perms.length} Permission rows ensured.`);

  // 2. super-admin gets all four.
  const superAdmin = await prisma.role.findUnique({ where: { name: "super-admin" } });
  if (!superAdmin) {
    throw new Error("super-admin role not found — bootstrap RBAC first (scripts/seed-role.ts super-admin).");
  }
  let added = 0;
  for (const p of perms) {
    const existing = await prisma.rolePermission.findUnique({
      where: { roleId_permissionId: { roleId: superAdmin.id, permissionId: p.id } },
    });
    if (existing) continue;
    await prisma.rolePermission.create({
      data: { roleId: superAdmin.id, permissionId: p.id, scopeRule: { kind: "all" } },
    });
    added++;
  }
  console.log(`[seed-assessment-perms] super-admin: ${added} grants added.`);

  // 3. The candidate role, from ROLES_CONFIG so this script and the seed
  //    catalog cannot disagree about what a candidate may do.
  const cfg = ROLES_CONFIG.find((r) => r.name === CANDIDATE_ROLE);
  if (!cfg) throw new Error(`${CANDIDATE_ROLE} is missing from ROLES_CONFIG in lib/rbacSeed.ts`);

  const role = await prisma.role.upsert({
    where: { name: CANDIDATE_ROLE },
    create: { name: CANDIDATE_ROLE, description: cfg.description, isSystem: true },
    update: { description: cfg.description, isSystem: true },
  });

  let roleAdded = 0;
  for (const [key, rule] of Object.entries(cfg.grants)) {
    const [resource, action] = key.split(".");
    const perm = await prisma.permission.findUnique({ where: { resource_action: { resource, action } } });
    if (!perm) {
      console.warn(`[seed-assessment-perms] ${key}: no Permission row — skipped (run scripts/seed-rbac.ts?)`);
      continue;
    }
    const existing = await prisma.rolePermission.findUnique({
      where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
    });
    if (existing) continue;
    await prisma.rolePermission.create({
      data: { roleId: role.id, permissionId: perm.id, scopeRule: rule as never },
    });
    roleAdded++;
  }
  console.log(
    `[seed-assessment-perms] ${CANDIDATE_ROLE}: ${roleAdded} grants added ` +
      `(${Object.keys(cfg.grants).length} in the catalog).`,
  );
  console.log(
    `[seed-assessment-perms] To invite a candidate: create a User on role "${CANDIDATE_ROLE}". ` +
      `They will see /recruitment/assessment and nothing else.`,
  );
  console.log("[seed-assessment-perms] RBAC cache TTL is 60s.");

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
