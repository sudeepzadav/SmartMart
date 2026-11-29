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
    return NextResponse.json({ error: "You are not signed in." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

  // ---- Validate the request (never trust the browser) ----
  const rawItems = Array.isArray(body.items) ? body.items : [];
  const qtyById = new Map<string, number>();
  for (const it of rawItems as Record<string, unknown>[]) {
    const id = String(it?.productId ?? "");
    const qty = Number(it?.quantity);
    if (!/^[a-f0-9]{24}$/i.test(id)) return bad("Invalid product in the cart.");
    if (!Number.isInteger(qty) || qty < 1 || qty > 10000) return bad("Invalid quantity.");
    qtyById.set(id, (qtyById.get(id) ?? 0) + qty);
  }
  if (qtyById.size === 0) return bad("The cart is empty.");

  const method = String(body.paymentMethod ?? "") as Method;
  if (!METHODS.includes(method)) return bad("Invalid payment method.");
  const discountType = String(body.discountType ?? "amount") as DiscountType;
  if (!DISCOUNTS.includes(discountType)) return bad("Invalid discount type.");
  const discountValue = String(body.discountValue ?? "");

  const customerId = String(body.customerId ?? "").trim();
  if (customerId && !/^[a-f0-9]{24}$/i.test(customerId)) return bad("Invalid customer.");
  if (method === "CREDIT" && !customerId)
    return bad("Choose the customer who is taking credit (udhar).");

  const tenderedRaw = body.tendered;
  const settings = await getSettings();

  // Retry a few times in case two sales ask for the same receipt number at once.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await db.$transaction(async (tx) => {
        const customer = customerId
          ? await tx.customer.findFirst({
              where: { id: customerId, active: true },
              select: { id: true, name: true },
            })
          : null;
        if (customerId && !customer) throw new SaleError("Customer not found.");

        const ids = Array.from(qtyById.keys());
        const products = await tx.product.findMany({
          where: { id: { in: ids }, active: true },
        });
        if (products.length !== ids.length)
          throw new SaleError("A product in the cart no longer exists. Refresh and try again.");

        // Prices come from the database, not from the browser.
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

        const totals = calcTotals(lines, discountType, discountValue, settings.vatRate / 100);

        // Money received now: none for credit, the cash handed over for cash.
        let amountPaid = totals.total;
        let change = 0;
        if (method === "CREDIT") {
          amountPaid = 0;
        } else if (method === "CASH" && tenderedRaw != null && tenderedRaw !== "") {
          const tendered = Number(tenderedRaw);
          if (!(tendered >= totals.total))
            throw new SaleError("Cash received is less than the total.");
          amountPaid = tendered;
          change = round2(tendered - totals.total);
        }

        // Reduce stock; refuse the sale if there is not enough.
        for (const l of lines) {
          const r = await tx.product.updateMany({
            where: { id: l.id, stock: { gte: l.qty } },
            data: { stock: { decrement: l.qty } },
          });
          if (r.count !== 1)
            throw new SaleError(`Not enough stock for ${l.name} (${l.stock} left).`);
        }

        const last = await tx.sale.findFirst({
          orderBy: { receiptNo: "desc" },
          select: { receiptNo: true },
        });
        const receiptNo = (last?.receiptNo ?? 0) + 1 + attempt;

        const sale = await tx.sale.create({
          data: {
            receiptNo,
            cashierId: cashier.id,
            cashierName: cashier.name,
            customerId: customer?.id ?? null,
            customerName: customer?.name ?? null,
            items: lines.map((l) => ({
              productId: l.id,
              name: l.name,
              price: l.price,
              costPrice: products.find((x) => x.id === l.id)!.costPrice,
              quantity: l.qty,
            })),
            subtotal: totals.subtotal,
            discount: totals.discount,
            vat: totals.vat,
            total: totals.total,
            paymentMethod: method,
            amountPaid,
            change,
          },
          select: { id: true, receiptNo: true, createdAt: true },
        });

        // Credit (udhar): add the bill to what the customer owes, and write the ledger.
        let customerBalance: number | undefined;
        if (method === "CREDIT" && customer) {
          await tx.creditEntry.create({
            data: {
              customerId: customer.id,
              type: "CHARGE",
              amount: totals.total,
              saleId: sale.id,
              note: `Sale INV-${String(receiptNo).padStart(5, "0")}`,
            },
          });
          const updated = await tx.customer.update({
            where: { id: customer.id },
            data: { balance: { increment: totals.total } },
            select: { balance: true },
          });
          customerBalance = round2(updated.balance);
        }

        return { sale, totals, change, customerBalance };
      });

      const { sale, totals, change, customerBalance } = result;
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
            paymentMethod: method,
          },
          customerBalance,
        },
        { status: 201 }
      );
    } catch (e) {
      if (e instanceof SaleError) {
        return NextResponse.json({ error: e.message }, { status: 400 });
      }
      if ((e as { code?: string }).code === "P2002") continue; // receipt number clash, retry
      console.error(e);
      return NextResponse.json({ error: "Could not save the sale." }, { status: 500 });
    }
  }
  return NextResponse.json({ error: "Could not save the sale. Try again." }, { status: 500 });
}