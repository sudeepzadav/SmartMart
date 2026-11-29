import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// TODO: check the logged-in session here (see src/lib/session.ts) before allowing access.

// GET /api/customers   the list used by the POS customer picker
export async function GET() {
  const customers = await db.customer.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, phone: true, balance: true },
  });
  return NextResponse.json(customers);
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

  // Always validate on the server too; the form checks can be bypassed.
  const name = String(body.name ?? "").trim().slice(0, 100);
  const phone = String(body.phone ?? "").trim();
  const opening =
    body.creditBalance === "" || body.creditBalance == null
      ? 0
      : Number(body.creditBalance);

  if (!name) return bad("Customer name is required.");
  if (phone && !/^[0-9+\-() ]{5,20}$/.test(phone))
    return bad("Enter a valid phone number (digits, spaces, + and - only).");
  if (!(opening >= 0) || opening > 100_000_000)
    return bad("Opening credit must be 0 or more.");
  const balance = Math.round(opening * 100) / 100;

  try {
    // Two customers can share a name, but not a phone number.
    if (phone) {
      const exists = await db.customer.findFirst({
        where: { active: true, phone },
        select: { id: true },
      });
      if (exists) {
        return NextResponse.json(
          { error: "A customer with this phone number already exists." },
          { status: 409 }
        );
      }
    }

    const created = await db.customer.create({
      data: {
        name,
        active: true,
        balance,
        ...(phone ? { phone } : {}),
        // Keep the credit ledger in step with the balance.
        ...(balance > 0
          ? {
              entries: {
                create: [{ type: "CHARGE" as const, amount: balance, note: "Opening balance" }],
              },
            }
          : {}),
      },
      select: { id: true, name: true, phone: true, balance: true },
    });
    return NextResponse.json(created, { status: 201 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Could not save the customer." }, { status: 500 });
  }
}