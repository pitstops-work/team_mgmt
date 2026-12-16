import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_PREFIXES = [
  "/login",
  "/register",
  // Both are reached while signed out — by someone who has lost their password,
  // and by an invited grantee who has never had one.
  "/forgot-password",
  "/reset-password",
  "/api/auth/",
  "/api/register",
  "/api/cron/",
  // The application portal pushes submissions here; it authenticates with
  // SCREENING_INTAKE_TOKEN, not a session.
  "/api/seeding/screening/intake",
  "/api/debug/",
  // The public application portal: the form at /apply/<slug>, its server
  // actions (which POST to the same path), and the applicant's own status page
  // at /apply/status/<ref>. An applicant is not a grantee — no login, no grant,
  // nothing for a session check to reason about — so these authenticate on a
  // reference plus a resume-token hash, compared rather than looked up, and a
  // wrong token is indistinguishable from a wrong reference. The writes behind
  // this prefix are the only unauthenticated writes in the app (bar the capped
  // workshop pages below); the validation,
  // size caps and throttle that stand in for a session live in
  // lib/budget/publicIntake.ts.
  "/apply/",
  // Workshop session pages (public/workshop/*.html) save participant answers
  // and read the facilitator tally here. No accounts: name + team only. Writes
  // are capped in size and rows per session; reads need a WorkshopKey. See
  // lib/workshop.ts.
  "/api/workshop/",
  // Vercel Blob client uploader. The endpoint itself uses handleUpload from
  // @vercel/blob/client, which signs short-lived tokens server-side and
  // restricts allowed content types + max size. Safe to expose without
  // NextAuth gating.
  "/api/review/blob-upload",
  "/_next",
  "/favicon",
  "/manifest",
  "/icon-",
  "/icons",
  "/sw.js",
  "/.well-known/",
  "/data/",
  "/index.html",
  "/welcome.html",
  "/workshop-agenda.html",
  "/pitstops-training.html",
  "/pitstops-presentation.html",
  "/seeding-fellowships.html",
  "/seeding-decks.html",
  "/workshop/",
  "/training/",
  // Public model viewer — opt-in per instance via ModelInstance.publicSlug.
  // Read-only sim; sliders are local state, never written back.
  "/models-public/",
  // Public school plan viewer — opt-in per plan via SchoolPlan.publicSlug.
  // Read-only; sensitive fields (budget, salaries, phones) redacted.
  "/schools-public/",
];

// Paths a "partner" role may reach: their budget home, any budget's reports
// subtree (page + the report server-action POSTs land on the same path), a
// shared draft budget, the matching report APIs, plus account/notification
// self-service.
function partnerAllowedPath(pathname: string): boolean {
  if (pathname === "/budget" || pathname === "/budget/") return true;
  if (pathname === "/budget/account") return true;
  if (/^\/budget\/[^/]+\/reports(\/[^/]*)?$/.test(pathname)) return true;
  // A draft the lead shared for their input. Server actions POST to the same path.
  if (/^\/budget\/[^/]+\/draft$/.test(pathname)) return true;
  // The release schedule for their own grant, read-only: what is coming, what is
  // blocking the next tranche, and the bank references to match against their
  // statement. The page itself re-checks access per budget; this entry only lets
  // the request reach it. Without BOTH, the click silently redirects.
  if (/^\/budget\/[^/]+\/disbursements$/.test(pathname)) return true;
  // The agreement on their own grant, read-only: reference, term, who signed
  // and when. The page renders a facts-only view for a grantee and every write
  // re-checks the role server-side, so this entry only lets the request
  // through. Without BOTH, the click silently redirects to /budget.
  if (/^\/budget\/[^/]+\/agreement$/.test(pathname)) return true;
  // Their own grant's document repository, plus the upload and file routes.
  // Both routes re-check the viewer against the grant AND the document KIND,
  // so a grantee reaching them still cannot read or attach an appraisal note.
  if (/^\/budget\/[^/]+\/documents$/.test(pathname)) return true;
  // Closure on their own grant: the four numbers the commonest closure dispute
  // is about, plus what is still wanted from them. The page renders a
  // facts-only view for a grantee — no exit decision, no exception note.
  if (/^\/budget\/[^/]+\/closure$/.test(pathname)) return true;
  if (pathname === "/api/grants/documents/upload") return true;
  if (/^\/api\/grants\/documents\/[^/]+\/file$/.test(pathname)) return true;
  if (/^\/api\/budget\/[^/]+\/reports\//.test(pathname)) return true;
  if (pathname === "/api/budget/parse-bank-statement") return true;
  if (pathname === "/api/budget/declaration-upload") return true;
  if (pathname.startsWith("/settings/account")) return true;
  if (pathname.startsWith("/api/account")) return true;
  if (pathname.startsWith("/api/notifications")) return true;
  // Approvals wizard — partner-lane surfaces. Per-assembly ownership is
  // enforced in the routes themselves via getAssemblyForPartnerUser.
  if (pathname === "/partner/approvals") return true;
  if (/^\/partner\/approvals\/[^/]+$/.test(pathname)) return true;
  if (/^\/api\/approvals\/[^/]+\/partner(\/[^/]*)?$/.test(pathname)) return true;
  return false;
}

// Paths an "assessment-candidate" role may reach: their own paper, the three
// APIs behind it, and account self-service so they can change the password they
// were sent. Everything else → the paper.
//
// This is the coarse choke point only. The pages and routes behind it also gate
// on `assessment.take`, and every write resolves the submission from the
// session rather than from an id in the body, so a candidate cannot reach
// another candidate's paper or the marking scheme even if this list grew a
// hole. Per [[middleware_rbac_layering]] both layers are needed: this list runs
// BEFORE RBAC, so without an entry here the click silently redirects; without
// the RBAC grant it 404s.
function assessmentCandidateAllowedPath(pathname: string): boolean {
  if (pathname === "/recruitment/assessment") return true;
  if (pathname === "/api/assessment/submission") return true;
  // Starting the sitting. Without this entry the Start button redirects
  // silently and no candidate can begin the paper at all — the exact failure
  // the note above describes, and the reason these are listed one by one rather
  // than as a prefix: a prefix would also hand over /api/assessment/submissions,
  // which is every other candidate's paper.
  if (pathname === "/api/assessment/start") return true;
  // The password form is on /settings ITSELF in this app — there is no
  // /settings/account page (the partner lane's allowlist entry for that path
  // has never matched anything). Exact match, not a prefix: /settings/users and
  // the rest of the subtree stay out of reach. A candidate signing in with a
  // password the panel set them has to be able to change it, and they hold
  // `user.change_own_password` for exactly that. The page itself hides every
  // other section behind grants they do not have.
  if (pathname === "/settings" || pathname === "/settings/") return true;
  if (pathname.startsWith("/api/account")) return true;
  return false;
}

export default async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Skip auth for public routes
  // /workshop (no slash) is the session landing page; next.config rewrites it
  // to /workshop/index.html. An exact match so /workshopX stays gated.
  if (pathname === "/workshop" || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

  // Not logged in — redirect HTML routes to login, return JSON 401 for API routes
  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Session expired. Please sign in again." }, { status: 401 });
    }
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("callbackUrl", req.nextUrl.href);
    return NextResponse.redirect(loginUrl);
  }

  const role = (token as { role?: string }).role;
  const method = req.method;
  const isMutation = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
  const isApiRoute = pathname.startsWith("/api/");

  // partner (external grantee): confined to their budget home + their reports
  // subtree and the account/notification APIs. Everything else → /budget. This
  // is the coarse choke point; per-budget ownership is enforced in the pages
  // and server actions via GrantPartnerUser.
  if (role === "partner") {
    if (!partnerAllowedPath(pathname)) {
      if (isApiRoute) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      return NextResponse.redirect(new URL("/budget", req.url));
    }
  }

  // budget-admin: budget + seeding sections, the portal chooser, and account
  // settings. Also /recruitment when granted via RBAC — the page/API themselves
  // gate on recruitment.* so an ungranted budget-admin still gets a 404 there,
  // but this middleware runs before RBAC and would otherwise short-circuit the
  // redirect back to /portal. Everything else redirects to the portal.
  if (role === "budget-admin") {
    const BUDGET_PREFIXES = [
      "/portal", "/budget", "/seeding", "/admin",
      "/api/budget", "/api/admin/budget",
      "/settings", "/api/account",
      "/recruitment", "/api/recruitment",
      // The assessment pages sit under /recruitment and so already pass, but
      // their APIs do not — they are /api/assessment/*. Without this entry a
      // budget-admin granted assessment.score would see the review screen fine
      // and have every save redirected to /portal, which arrives at the client
      // as a dead button: the exact asymmetry in [[middleware_rbac_layering]].
      // This only lets the request through; the routes still gate on
      // assessment.*, which no budget-admin holds by default.
      "/api/assessment",
    ];
    if (!BUDGET_PREFIXES.some((p) => pathname.startsWith(p))) {
      return NextResponse.redirect(new URL("/portal", req.url));
    }
  }

  // assessment-candidate: their own paper and nothing else. Note the app root
  // redirects every session to /operations, so without this a candidate would
  // land on a page they cannot read.
  if (role === "assessment-candidate") {
    if (!assessmentCandidateAllowedPath(pathname)) {
      if (isApiRoute) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      return NextResponse.redirect(new URL("/recruitment/assessment", req.url));
    }
  }

  if (role === "viewer" && isMutation && isApiRoute) {
    const allowed = [
      "/api/account/password",
      "/api/account/external-calendar",
      "/api/notifications",
      "/api/account",
    ];
    if (!allowed.some((p) => pathname.startsWith(p))) {
      return NextResponse.json({ error: "Viewers cannot make changes." }, { status: 403 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|icon-|icons|sw.js|\\.well-known|data).*)",
  ],
};
