import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// TODO: check the logged-in session here (see src/lib/session.ts) before allowing access.

class PaymentError extends Error {}

const round2 = (n: number) => Math.round(n * 100) / 100;

// POST /api/customers/<id>/payment   body: { "amount": 500, "note": "optional" }
// Records money the customer paid back, and lowers what they owe.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
  if (!/^[a-f0-9]{24}$/i.test(id)) return bad("Invalid customer.");

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return bad("Invalid request.");
  }
  const amount = round2(Number(body.amount));
  const note = String(body.note ?? "").trim().slice(0, 200);
  if (!(amount > 0) || amount > 1_000_000_000) return bad("Enter an amount greater than 0.");

  try {
    const balance = await db.$transaction(async (tx) => {
      // Only lowers the balance if the customer really owes at least this much.
      const r = await tx.customer.updateMany({
        where: { id, active: true, balance: { gte: amount } },
        data: { balance: { decrement: amount } },
      });
      if (r.count !== 1) {
        const c = await tx.customer.findFirst({
          where: { id, active: true },
          select: { balance: true },
        });
        if (!c) throw new PaymentError("Customer not found.");
        throw new PaymentError(`This is more than the customer owes (Rs ${round2(c.balance)}).`);
      }

      await tx.creditEntry.create({
        data: { customerId: id, type: "PAYMENT", amount, note: note || "Payment received" },
      });

      const after = await tx.customer.findUnique({ where: { id }, select: { balance: true } });
      return round2(after?.balance ?? 0);
    });
    return NextResponse.json({ balance });
  } catch (e) {
    if (e instanceof PaymentError) return bad(e.message);
    console.error(e);
    return bad("Could not record the payment.", 500);
  }
}