type SessionLike = { user?: { role?: string; email?: string | null } } | null;

export function isSuperAdmin(session: SessionLike) {
  return session?.user?.role === "super-admin";
}

export function isAdminUser(session: SessionLike) {
  const role = session?.user?.role;
  return role === "admin" || role === "super-admin";
}

export function isBudgetAdmin(session: SessionLike) {
  return session?.user?.role === "budget-admin";
}

/** External grantee login, confined to their own budgets + reports. */
export function isPartner(session: SessionLike) {
  return session?.user?.role === "partner";
}

/**
 * Hiring-assessment candidate login, confined to their own paper at
 * /recruitment/assessment. Used by middleware.ts for the URL allowlist and by
 * app/(app)/layout.tsx to drop the app chrome — a candidate has no nav to show.
 */
export function isAssessmentCandidate(session: SessionLike) {
  return session?.user?.role === "assessment-candidate";
}

/** Returns a 403 Response if the user is a viewer, otherwise null. */
export function viewerForbidden(session: SessionLike): Response | null {
  if (session?.user?.role === "viewer") {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

export function isBudgetAdminOrSuperAdmin(session: SessionLike) {
  return isBudgetAdmin(session) || isSuperAdmin(session);
}

/** Returns a 403 Response if the user is not an admin or super-admin. */
export function adminForbidden(session: SessionLike): Response | null {
  if (!isAdminUser(session)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}
