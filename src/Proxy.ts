import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifyToken } from "@/lib/token";

// Pages only the owner (ADMIN) may open.
// Cashiers may open: Dashboard, POS, Products (view only), Categories, Suppliers.
const ADMIN_ONLY = [
  "/inventory",
  "/purchases",
  "/sales",
  "/customers",
  "/expenses",
  "/reports",
  "/settings",
];

// API routes only the owner (ADMIN) may call.
// Hiding a page is not enough: a cashier could still call these URLs directly.
// (/api/categories and /api/suppliers are open to cashiers, like their pages.)
const ADMIN_ONLY_API = [
  "/api/products",
  "/api/inventory",
  "/api/purchases",
  "/api/customers",
  "/api/expenses",
  "/api/reports",
  "/api/settings",
];

// Cashiers can only READ these three lists (the POS and the Products page need them).
// Adding or editing a product stays owner-only.
// Saving sales and QR payments is not in ADMIN_ONLY_API, so cashiers can still do that.
const CASHIER_READ_API = ["/api/products", "/api/customers", "/api/settings"];

const PUBLIC = ["/", "/login"];

function matchesRoute(pathname: string, route: string) {
  return pathname === route || pathname.startsWith(`${route}/`);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api");

  // Allow authentication API routes.
  if (pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  // Read the logged-in user's session.
  const token = request.cookies.get("session")?.value;

  let session = null;

  try {
    session = token ? await verifyToken(token) : null;
  } catch {
    session = null;
  }

  // Public routes.
  if (PUBLIC.includes(pathname)) {
    if (session && pathname === "/login") {
      const home = session.role === "ADMIN" ? "/dashboard" : "/pos";

      return NextResponse.redirect(new URL(home, request.url));
    }

    return NextResponse.next();
  }

  // Require login for all other routes, including POS.
  if (!session) {
    if (isApi) {
      return NextResponse.json({ error: "Not signed in." }, { status: 401 });
    }

    return NextResponse.redirect(new URL("/login", request.url));
  }

  // Only owners can open these pages.
  const adminOnlyPage = ADMIN_ONLY.some((route) =>
    matchesRoute(pathname, route)
  );

  if (adminOnlyPage && session.role !== "ADMIN") {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // Only owners can call these APIs (cashiers may only read the POS lists).
  if (isApi && session.role !== "ADMIN") {
    const adminOnlyApi = ADMIN_ONLY_API.some((route) =>
      matchesRoute(pathname, route)
    );
    const cashierMayRead =
      request.method === "GET" && CASHIER_READ_API.includes(pathname);

    if (adminOnlyApi && !cashierMayRead) {
      return NextResponse.json({ error: "Not allowed." }, { status: 403 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};