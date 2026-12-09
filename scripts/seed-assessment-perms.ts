/**
 * Seed the `assessment.*` permissions, grant them to super-admin, and create
 * the two assessment roles. Idempotent — safe to re-run.
 *
 *   pnpm tsx scripts/seed-assessment-perms.ts
 *
 * Written as a targeted script rather than scripts/seed-role.ts, because per
 * [[rbac_system]] `seedRole()` deletes and recreates ALL of a role's grants and
 * would drop anything an admin edited via /settings/roles. This only upserts
 * the four Permission rows, super-admin's grants, and the candidate role.
 *
 * `assessment.read` / `.list` / `.score` are deliberately NOT granted to
 * `admin`, `member`, `viewer`, `budget-admin` or `partner`: the review screens
 * show the marking scheme and the submissions are candidate PII. The panel gets
 * them through the `assessment-panel` role, which is a member's own access plus
 * those three actions — needed because `User.role` is a single string, so the
 * alternatives were granting the answer key to everyone on an existing role or
 * minting super-admins. Move a panel member who is currently a `member` onto it
 * from /settings/users.
 *
 * Grants are only ADDED here, never removed, so a role whose grants an admin
 * tuned via /settings/roles keeps them.
 *
 * .env.local == production Neon ([[local_prod_shared_db]]). The RBAC cache is
 * 60s (ROLE_PERMS_TTL_MS), so grants take up to a minute to go live.
 */

import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

const ACTIONS = ["take", "list", "read", "score"] as const;
const CANDIDATE_ROLE = "assessment-candidate";
const PANEL_ROLE = "assessment-panel";
const ASSESSMENT_ROLES = [CANDIDATE_ROLE, PANEL_ROLE] as const;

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

  // 3. The two assessment roles, from ROLES_CONFIG so this script and the seed
  //    catalog cannot disagree about what either may do.
  for (const name of ASSESSMENT_ROLES) {
    const cfg = ROLES_CONFIG.find((r) => r.name === name);
    if (!cfg) throw new Error(`${name} is missing from ROLES_CONFIG in lib/rbacSeed.ts`);

    const role = await prisma.role.upsert({
      where: { name },
      create: { name, description: cfg.description, isSystem: true },
      update: { description: cfg.description, isSystem: true },
    });

    let roleAdded = 0;
    let missing = 0;
    for (const [key, rule] of Object.entries(cfg.grants)) {
      const [resource, action] = key.split(".");
      const perm = await prisma.permission.findUnique({ where: { resource_action: { resource, action } } });
      if (!perm) {
        // A resource in the catalog with no Permission row yet. Not fatal:
        // scripts/seed-rbac.ts owns that table, and the role is still usable
        // for everything else.
        missing++;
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
      `[seed-assessment-perms] ${name}: ${roleAdded} grants added ` +
        `(${Object.keys(cfg.grants).length} in the catalog` +
        `${missing ? `, ${missing} with no Permission row — run scripts/seed-rbac.ts` : ""}).`,
    );
  }

  console.log(
    `[seed-assessment-perms] To invite a candidate: create a User on role "${CANDIDATE_ROLE}" ` +
      `at /settings/users and give them the password directly — app email is dead. ` +
      `They will see /recruitment/assessment and nothing else.`,
  );
  console.log(
    `[seed-assessment-perms] To add a panel member: move their User onto "${PANEL_ROLE}". ` +
      `It carries a member's access plus the review screens, so do this for someone who is ` +
      `currently a "member" — an admin or budget-admin moved here would LOSE access.`,
  );
  console.log("[seed-assessment-perms] RBAC cache TTL is 60s.");

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
