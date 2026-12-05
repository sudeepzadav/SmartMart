
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCashier } from "@/lib/Cashier";
import { getSettings } from "@/lib/settings";
import { calcTotals, round2 } from "@/app/pos/lib";
import type { CartLine, DiscountType } from "@/app/pos/types";

class SaleError extends Error {}

const METHODS = ["CASH", "CARD", "QR", "CREDIT"] as const;
type Method = (typeof METHODS)[number];

const DISCOUNTS: DiscountType[] = ["amount", "percent"];

export async function POST(req: Request) {
  const cashier = await getCashier();

  if (!cashier) {
    return NextResponse.json(
      { error: "You are not signed in." },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;

  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request." },
      { status: 400 }
    );
  }

  const bad = (error: string) =>
    NextResponse.json({ error }, { status: 400 });

  // Validate cart items.
  const rawItems = Array.isArray(body.items) ? body.items : [];
  const qtyById = new Map<string, number>();

  for (const it of rawItems as Record<string, unknown>[]) {
    const id = String(it?.productId ?? "");
    const qty = Number(it?.quantity);

    if (!/^[a-f0-9]{24}$/i.test(id)) {
      return bad("Invalid product in the cart.");
    }

    if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
      return bad("Invalid quantity.");
    }

    qtyById.set(id, (qtyById.get(id) ?? 0) + qty);
  }

  if (qtyById.size === 0) {
    return bad("The cart is empty.");
  }

  // Validate payment method.
  const method = String(body.paymentMethod ?? "") as Method;

  if (!METHODS.includes(method)) {
    return bad("Invalid payment method.");
  }

  // QR payments must use the separate QR payment flow.
  if (method === "QR") {
    return bad(
      "QR payments must be completed through the QR payment flow."
    );
  }

  // Validate discount.
  const discountType = String(
    body.discountType ?? "amount"
  ) as DiscountType;

  if (!DISCOUNTS.includes(discountType)) {
    return bad("Invalid discount type.");
  }

  const discountValue = String(body.discountValue ?? "");
  const typedName = String(body.customerName ?? "")
    .trim()
    .slice(0, 100);

  // Validate amount received.
  const tenderedRaw = body.tendered;

  const tendered =
    tenderedRaw === null ||
    tenderedRaw === undefined ||
    tenderedRaw === ""
      ? null
      : Number(tenderedRaw);

  if (
    tendered !== null &&
    !(Number.isFinite(tendered) && tendered >= 0)
  ) {
    return bad("Invalid amount paid.");
  }

  if (method === "CASH" && tendered === null) {
    return bad("Enter the cash received.");
  }

  const settings = await getSettings();

  // Retry if another sale uses the same receipt number.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await db.$transaction(async (tx) => {
        const ids = Array.from(qtyById.keys());

        const products = await tx.product.findMany({
          where: {
            id: { in: ids },
            active: true,
          },
        });

        if (products.length !== ids.length) {
          throw new SaleError(
            "A product in the cart no longer exists. Refresh and try again."
          );
        }

        // Always use prices stored in the database.
        const lines: CartLine[] = ids.map((id) => {
          const p = products.find((x) => x.id === id)!;

          return {
            id: p.id,
            barcode: p.barcode ?? "",
            name: p.name,
            price: p.price,
            stock: p.stock,
            qty: qtyById.get(id)!,
          };
        });

        const totals = calcTotals(
          lines,
          discountType,
          discountValue,
          settings.vatRate / 100
        );

        // CARD pays the full amount.
        // CASH and CREDIT use the amount entered.
        const paid =
          method === "CARD"
            ? totals.total
            : round2(tendered ?? 0);

        const shortfall = round2(
          Math.max(0, totals.total - paid)
        );

        const change =
          method === "CASH"
            ? round2(Math.max(0, paid - totals.total))
            : 0;

        // Cash must cover the entire bill.
        if (method === "CASH" && shortfall > 0) {
          throw new SaleError(
            "The cash received is lower than the total. Choose Credit if the customer will pay the rest later."
          );
        }

        // Credit must have an unpaid amount.
        if (method === "CREDIT" && shortfall === 0) {
          throw new SaleError(
            "The amount paid covers the whole bill. Choose Cash instead."
          );
        }

        const onCredit =
          method === "CREDIT" && shortfall > 0;

        if (onCredit && !typedName) {
          throw new SaleError(
            "Type the customer's name to save the remaining amount as credit (udhar)."
          );
        }

        // Find or create the customer when using credit.
        let customer: {
          id: string;
          name: string;
        } | null = null;

        let customerCreated = false;

        if (typedName) {
          const matches = await tx.customer.findMany({
            where: {
              active: true,
              name: {
                equals: typedName,
                mode: "insensitive",
              },
            },
            select: {
              id: true,
              name: true,
            },
            take: 2,
          });

          if (matches.length > 1 && onCredit) {
            throw new SaleError(
              `More than one saved customer is called "${typedName}". Rename one of them on the Customers page first.`
            );
          }

          if (matches.length === 1) {
            customer = matches[0];
          } else if (matches.length === 0 && onCredit) {
            customer = await tx.customer.create({
              data: {
                name: typedName,
                active: true,
              },
              select: {
                id: true,
                name: true,
              },
            });

            customerCreated = true;
          }
        }

        // Reduce stock only if enough stock is available.
        for (const l of lines) {
          const r = await tx.product.updateMany({
            where: {
              id: l.id,
              stock: { gte: l.qty },
            },
            data: {
              stock: { decrement: l.qty },
            },
          });

          if (r.count !== 1) {
            throw new SaleError(
              `Not enough stock for ${l.name} (${l.stock} left).`
            );
          }
        }

        // Generate the next receipt number.
        const last = await tx.sale.findFirst({
          orderBy: {
            receiptNo: "desc",
          },
          select: {
            receiptNo: true,
          },
        });

        const receiptNo =
          (last?.receiptNo ?? 0) + 1 + attempt;

        const savedMethod: Method =
          paid === 0 && shortfall > 0
            ? "CREDIT"
            : method;

        // Save the sale.
        const sale = await tx.sale.create({
          data: {
            receiptNo,
            cashierId: cashier.id,
            cashierName: cashier.name,
            customerId: customer?.id ?? null,
            customerName:
              customer?.name ?? (typedName || null),

            items: lines.map((l) => ({
              productId: l.id,
              name: l.name,
              price: l.price,
              costPrice:
                products.find((x) => x.id === l.id)!.costPrice,
              quantity: l.qty,
            })),

            subtotal: totals.subtotal,
            discount: totals.discount,
            vat: totals.vat,
            total: totals.total,
            paymentMethod: savedMethod,
            amountPaid: paid,
            change,
          },
          select: {
            id: true,
            receiptNo: true,
            createdAt: true,
          },
        });

        // Save the unpaid amount in the customer's credit ledger.
        let customerBalance: number | undefined;

        if (onCredit && customer) {
          await tx.creditEntry.create({
            data: {
              customerId: customer.id,
              type: "CHARGE",
              amount: shortfall,
              saleId: sale.id,
              note: `Sale INV-${String(receiptNo).padStart(5, "0")} (unpaid part)`,
            },
          });

          const updated = await tx.customer.update({
            where: {
              id: customer.id,
            },
            data: {
              balance: {
                increment: shortfall,
              },
            },
            select: {
              balance: true,
            },
          });

          customerBalance = round2(updated.balance);
        }

        return {
          sale,
          totals,
          change,
          shortfall,
          customerBalance,
          customerCreated,
          savedMethod,
        };
      });

      const {
        sale,
        totals,
        change,
        shortfall,
        customerBalance,
        customerCreated,
        savedMethod,
      } = result;

      return NextResponse.json(
        {
          sale: {
            receiptNo: sale.receiptNo,
            createdAt: sale.createdAt.toISOString(),
            subtotal: totals.subtotal,
            discount: totals.discount,
            vat: totals.vat,
            total: totals.total,
            change,
            paymentMethod: savedMethod,
          },
          creditAmount: shortfall,
          customerBalance,
          customerCreated,
        },
        { status: 201 }
      );
    } catch (e) {
      if (e instanceof SaleError) {
        return NextResponse.json(
          { error: e.message },
          { status: 400 }
        );
      }

      if ((e as { code?: string }).code === "P2002") {
        continue;
      }

      console.error(e);

      return NextResponse.json(
        { error: "Could not save the sale." },
        { status: 500 }
      );
    }
  }

  return NextResponse.json(
    { error: "Could not save the sale. Try again." },
    { status: 500 }
  );
}
