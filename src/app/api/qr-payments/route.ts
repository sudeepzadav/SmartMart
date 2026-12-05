import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import { getCashier } from "@/lib/Cashier";
import { getSettings } from "@/lib/settings";
import { calcTotals } from "@/app/pos/lib";
import type { CartLine, DiscountType } from "@/app/pos/types";

export async function POST(req: Request) {
  const cashier = await getCashier();

  if (!cashier) {
    return NextResponse.json(
      { error: "You are not signed in." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json({ error: "The cart is empty." }, { status: 400 });
    }

    const qtyById = new Map<string, number>();

    for (const item of body.items) {
      const id = String(item?.productId ?? "");
      const qty = Number(item?.quantity);

      if (!/^[a-f0-9]{24}$/i.test(id)) {
        return NextResponse.json(
          { error: "Invalid product in the cart." },
          { status: 400 }
        );
      }

      if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
        return NextResponse.json(
          { error: "Invalid quantity." },
          { status: 400 }
        );
      }

      qtyById.set(id, (qtyById.get(id) ?? 0) + qty);
    }

    const discountType = String(body.discountType ?? "amount") as DiscountType;
    const discountValue = String(body.discountValue ?? "");

    if (!["amount", "percent"].includes(discountType)) {
      return NextResponse.json(
        { error: "Invalid discount type." },
        { status: 400 }
      );
    }

    const settings = await getSettings();
    const ids = Array.from(qtyById.keys());

    const products = await db.product.findMany({
      where: { id: { in: ids }, active: true },
    });

    if (products.length !== ids.length) {
      return NextResponse.json(
        { error: "A product no longer exists. Refresh and try again." },
        { status: 400 }
      );
    }

    const lines: CartLine[] = ids.map((id) => {
      const product = products.find((p) => p.id === id)!;

      return {
        id: product.id,
        barcode: product.barcode ?? "",
        name: product.name,
        price: product.price,
        stock: product.stock,
        qty: qtyById.get(id)!,
      };
    });

    for (const line of lines) {
      if (line.stock < line.qty) {
        return NextResponse.json(
          { error: `Not enough stock for ${line.name}.` },
          { status: 400 }
        );
      }
    }

    const totals = calcTotals(
      lines,
      discountType,
      discountValue,
      settings.vatRate / 100
    );

    const typedName = String(body.customerName ?? "")
      .trim()
      .slice(0, 100);

    const reference = `SM-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const payment = await db.qrPayment.create({
      data: {
        reference,
        cashierId: cashier.id,
        cashierName: cashier.name,
        customerName: typedName || null,
        items: lines.map((line) => {
          const product = products.find((p) => p.id === line.id)!;

          return {
            productId: line.id,
            name: line.name,
            price: line.price,
            costPrice: product.costPrice,
            quantity: line.qty,
          };
        }),
        subtotal: totals.subtotal,
        discount: totals.discount,
        vat: totals.vat,
        total: totals.total,
        expiresAt,
      },
      select: {
        id: true,
        reference: true,
        total: true,
        expiresAt: true,
      },
    });

    // This is a test-only QR payload, not a real Fonepay payment request.
    const payload = `SMARTMART-TEST|${reference}|${totals.total.toFixed(2)}`;

    return NextResponse.json(
      {
        id: payment.id,
        reference: payment.reference,
        total: payment.total,
        expiresAt: payment.expiresAt.toISOString(),
        payload,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("QR payment request error:", error);

    return NextResponse.json(
      { error: "Could not create the QR payment request." },
      { status: 500 }
    );
  }
}