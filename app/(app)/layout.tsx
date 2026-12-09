import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import SessionProvider from "@/components/SessionProvider";
import QueryProvider from "@/components/QueryProvider";
import AppNav from "./AppNav";
import { fieldEnabledForSession } from "@/lib/field/access";
import PushSubscriber from "@/components/PushSubscriber";
import { PWAInstallBanner } from "@/components/PWAInstallButton";
import NavigationProgress from "@/components/NavigationProgress";
import ActivityPing from "@/components/ActivityPing";
import SearchShortcut from "@/components/SearchShortcut";
import KeyboardShortcuts from "@/components/KeyboardShortcuts";
import AgentPanel from "@/components/AgentPanel";
import BfcacheRefresh from "@/components/BfcacheRefresh";
import prisma from "@/lib/prisma";
import { isAdminUser, isSuperAdmin, isBudgetAdmin, isAssessmentCandidate } from "@/lib/roleGuard";
import { buildRbacContext } from "@/lib/rbac";
import { computeAllowedNavHrefs } from "./navGates";
import { GrantsProvider } from "@/components/rbac/RbacProviders";
import type { UserGrant } from "@/lib/rbacClient";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  // A hiring-assessment candidate has exactly one page and no nav to put in a
  // sidebar — rendering AppNav for them would mean a column of links that all
  // redirect. Bare chrome, like the budget-admin branch below.
  // min-h-screen, NOT h-screen: the paper is long and scrolls the document, and
  // a page under this branch has no definite height, so per
  // [[app_layout_height_branches]] anything inside it must avoid `h-full`.
  if (isAssessmentCandidate(session)) {
    return (
      <SessionProvider>
        <main className="min-h-screen bg-stone-50">{children}</main>
      </SessionProvider>
    );
  }

  if (isBudgetAdmin(session)) {
    return (
      <SessionProvider>
        <QueryProvider>
          <main className="min-h-screen bg-stone-50">{children}</main>
        </QueryProvider>
      </SessionProvider>
    );
  }

  const [unreadCount, me, ctx, directReportsCount] = await Promise.all([
    prisma.notification.count({ where: { userId: session.user.id!, read: false } }),
    prisma.user.findUnique({ where: { id: session.user.id! }, select: { designation: true } }),
    buildRbacContext(session),
    prisma.user.count({ where: { reportsToId: session.user.id! } }),
  ]);

  const isAdmin = isAdminUser(session);
  const allowedNavHrefs = await computeAllowedNavHrefs(ctx, {
    hasReports: directReportsCount > 0,
    isAdmin,
    isSuperAdmin: isSuperAdmin(session),
  });

  // Hydrate the client-side RBAC context so useCan() works without a fetch.
  // Surface restrictions are evaluated client-side too (mirrors server semantics).
  const userGrants: UserGrant[] = ctx
    ? await prisma.rolePermission
        .findMany({
          where: { role: { name: ctx.role } },
          include: { permission: { select: { resource: true, action: true } } },
        })
        .then((rows) =>
          rows.map((rp) => ({
            resource: rp.permission.resource,
            action: rp.permission.action,
            scopeRule: rp.scopeRule as { kind: string; surfaces?: string[] },
          })),
        )
    : [];

  return (
    <SessionProvider>
      <QueryProvider>
      <GrantsProvider grants={userGrants}>
      <BfcacheRefresh />
      <NavigationProgress />
      <ActivityPing />
      <PushSubscriber />
      <SearchShortcut />
      <KeyboardShortcuts />
      <div className="flex h-screen overflow-hidden">
        <AppNav
          user={session.user}
          unreadCount={unreadCount}
          isAdmin={isAdmin}
          isViewer={session.user.role === "viewer"}
          designation={me?.designation ?? "Other"}
          allowedNavHrefs={Array.from(allowedNavHrefs)}
          fieldEnabled={fieldEnabledForSession(session)}
        />
        <main className="relative flex-1 overflow-y-auto pb-16 sm:pb-0">{children}</main>
        <PWAInstallBanner />
        {isSuperAdmin(session) && <AgentPanel />}
      </div>
      </GrantsProvider>
      </QueryProvider>
    </SessionProvider>
  );
}
