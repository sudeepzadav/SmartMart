
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

type Ctx = {
  params: Promise<{ id: string }>;
};

class PaymentError extends Error {}

const round2 = (n: number) => Math.round(n * 100) / 100;

// POST /api/customers/[id]/payment
// Body: { amount: 500, note: "optional" }
// Record payment and reduce customer balance.
export async function POST(req: Request, { params }: Ctx) {
  const session = await getSession();

  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401 }
    );
  }

  const { id } = await params;

  const bad = (error: string, status = 400) =>
    NextResponse.json({ error }, { status });

  if (!/^[a-f0-9]{24}$/i.test(id)) {
    return bad("Invalid customer.");
  }

  let body: Record<string, unknown>;

  try {
    body = await req.json();
  } catch {
    return bad("Invalid request.");
  }

  const rawAmount = Number(body.amount);

  if (
    !Number.isFinite(rawAmount) ||
    rawAmount <= 0 ||
    rawAmount > 1_000_000_000
  ) {
    return bad("Enter an amount greater than 0.");
  }

  const amount = round2(rawAmount);
  const note = String(body.note ?? "").trim().slice(0, 200);

  if (amount <= 0) {
    return bad("Enter an amount greater than 0.");
  }

  try {
    const balance = await db.$transaction(async (tx) => {
      // Reduce balance only if the customer owes enough.
      const result = await tx.customer.updateMany({
        where: {
          id,
          active: true,
          balance: { gte: amount },
        },
        data: {
          balance: { decrement: amount },
        },
      });

      if (result.count !== 1) {
        const customer = await tx.customer.findFirst({
          where: {
            id,
            active: true,
          },
          select: {
            balance: true,
          },
        });

        if (!customer) {
          throw new PaymentError("Customer not found.");
        }

        throw new PaymentError(
          `This is more than the customer owes (Rs ${round2(customer.balance)}).`
        );
      }

      // Save payment in credit ledger.
      await tx.creditEntry.create({
        data: {
          customerId: id,
          type: "PAYMENT",
          amount,
          note: note || "Payment received",
        },
      });

      const updatedCustomer = await tx.customer.findUnique({
        where: { id },
        select: { balance: true },
      });

      return round2(updatedCustomer?.balance ?? 0);
    });

    return NextResponse.json({ balance });
  } catch (error) {
    if (error instanceof PaymentError) {
      return bad(error.message);
    }

    console.error("POST /api/customers/[id]/payment failed:", error);

    return bad("Could not record the payment.", 500);
  }
}
