import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCashier } from "@/lib/Cashier";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Test payments are disabled in production." },
      { status: 403 }
    );
  }

  const cashier = await getCashier();

  if (!cashier) {
    return NextResponse.json(
      { error: "You are not signed in." },
      { status: 401 }
    );
  }

  const { id } = await params;

  try {
    const payment = await db.qrPayment.findFirst({
      where: { id, cashierId: cashier.id },
    });

    if (!payment) {
      return NextResponse.json(
        { error: "QR payment was not found." },
        { status: 404 }
      );
    }

    if (payment.status !== "PENDING") {
      return NextResponse.json(
        { error: "This QR payment is no longer pending." },
        { status: 400 }
      );
    }

    if (payment.expiresAt <= new Date()) {
      await db.qrPayment.updateMany({
        where: { id, cashierId: cashier.id, status: "PENDING" },
        data: { status: "EXPIRED" },
      });

      return NextResponse.json(
        { error: "This QR payment has expired. Create a new one." },
        { status: 400 }
      );
    }

    const updated = await db.qrPayment.updateMany({
      where: {
        id,
        cashierId: cashier.id,
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
      data: {
        status: "PAID",
        paidAt: new Date(),
      },
    });

    if (updated.count !== 1) {
      return NextResponse.json(
        { error: "Payment could not be marked as paid." },
        { status: 409 }
      );
    }

    return NextResponse.json({ success: true, status: "PAID" });
  } catch (error) {
    console.error("QR simulation error:", error);

    return NextResponse.json(
      { error: "Could not simulate the payment." },
      { status: 500 }
    );
  }
}