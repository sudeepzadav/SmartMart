import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCashier } from "@/lib/Cashier";

class PaymentError extends Error {}

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const cashier = await getCashier();

  if (!cashier) {
    return NextResponse.json(
      { error: "You are not signed in." },
      { status: 401 }
    );
  }

  const { id } = await params;

  try {
    const result = await db.$transaction(async (tx) => {
      const payment = await tx.qrPayment.findFirst({
        where: { id, cashierId: cashier.id },
      });

      if (!payment) {
        throw new PaymentError("QR payment was not found.");
      }

      if (payment.status !== "PAID") {
        throw new PaymentError("Payment has not been confirmed.");
      }

      if (payment.expiresAt <= new Date()) {
        throw new PaymentError("This QR payment has expired.");
      }

      const last = await tx.sale.findFirst({
        orderBy: { receiptNo: "desc" },
        select: { receiptNo: true },
      });

      const receiptNo = (last?.receiptNo ?? 0) + 1;

      // Deduct stock only after the payment is marked PAID.
      for (const item of payment.items) {
        const updated = await tx.product.updateMany({
          where: {
            id: item.productId,
            active: true,
            stock: { gte: item.quantity },
          },
          data: {
            stock: { decrement: item.quantity },
          },
        });

        if (updated.count !== 1) {
          throw new PaymentError(
            `Not enough stock for ${item.name}. The payment is marked paid, but the sale could not be completed.`
          );
        }
      }

      const sale = await tx.sale.create({
        data: {
          receiptNo,
          cashierId: cashier.id,
          cashierName: cashier.name,
          customerName: payment.customerName,
          items: payment.items.map((item) => ({
            productId: item.productId,
            name: item.name,
            price: item.price,
            costPrice: item.costPrice,
            quantity: item.quantity,
          })),
          subtotal: payment.subtotal,
          discount: payment.discount,
          vat: payment.vat,
          total: payment.total,
          paymentMethod: "QR",
          amountPaid: payment.total,
          change: 0,
        },
        select: {
          id: true,
          receiptNo: true,
          createdAt: true,
        },
      });

      const completed = await tx.qrPayment.updateMany({
        where: {
          id,
          cashierId: cashier.id,
          status: "PAID",
        },
        data: {
          status: "COMPLETED",
          saleId: sale.id,
          completedAt: new Date(),
        },
      });

      if (completed.count !== 1) {
        throw new PaymentError("This payment has already been completed.");
      }

      return { sale, payment };
    });

    return NextResponse.json(
      {
        sale: {
          receiptNo: result.sale.receiptNo,
          createdAt: result.sale.createdAt.toISOString(),
          subtotal: result.payment.subtotal,
          discount: result.payment.discount,
          vat: result.payment.vat,
          total: result.payment.total,
          change: 0,
          paymentMethod: "QR",
        },
        creditAmount: 0,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof PaymentError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    console.error("QR completion error:", error);

    return NextResponse.json(
      { error: "Could not complete the QR sale." },
      { status: 500 }
    );
  }
}