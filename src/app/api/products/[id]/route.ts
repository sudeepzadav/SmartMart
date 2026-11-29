import { NextResponse } from "next/server";
import { db } from "@/lib/db"; // change this if your db.ts exports the client under another name

// TODO: check the logged-in session here (see src/lib/session.ts) before allowing access.

type Row = {
  id: string;
  barcode: string | null;
  name: string;
  categoryId: string | null;
  category: { name: string } | null;
  price: number;
  costPrice: number;
  stock: number;
  lowStockAt: number;
};

// Same shape the Products page already uses.
const toRecord = (p: Row) => ({
  id: p.id,
  barcode: p.barcode ?? "",
  name: p.name,
  categoryId: p.categoryId ?? "",
  categoryName: p.category?.name ?? "",
  price: p.price,
  costPrice: p.costPrice,
  stock: p.stock,
  lowStockAt: p.lowStockAt,
});

// PATCH /api/products/<id>   edits one product
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const bad = (error: string, status = 400) =>
    NextResponse.json({ error }, { status });

  if (!/^[a-f0-9]{24}$/i.test(id)) return bad("Invalid product.");

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return bad("Invalid request.");
  }

  const name = String(body.name ?? "").trim();
  let barcode = String(body.barcode ?? "").trim();
  const categoryId = String(body.categoryId ?? "").trim();
  const price = Number(body.price);
  const costPrice = Number(body.costPrice ?? 0);
  const stock = Number(body.stock);
  const lowStockAt = Number(body.lowStockAt ?? 5);

  // Always validate on the server too; the form checks can be bypassed.
  if (!name) return bad("Name is required.");
  if (!(price > 0)) return bad("Price must be greater than 0.");
  if (!(costPrice >= 0)) return bad("Cost price cannot be negative.");
  if (!Number.isInteger(stock) || stock < 0)
    return bad("Stock must be a whole number, 0 or more.");
  if (!Number.isInteger(lowStockAt) || lowStockAt < 0)
    return bad("Low-stock alert must be a whole number, 0 or more.");
  if (categoryId && !/^[a-f0-9]{24}$/i.test(categoryId)) return bad("Invalid category.");

  try {
    if (categoryId) {
      const cat = await db.category.findUnique({
        where: { id: categoryId },
        select: { id: true },
      });
      if (!cat) return bad("That category no longer exists.");
    }

    // A product without a package barcode gets an internal code
    // (MongoDB needs every value in a unique field to be different).
    if (!barcode) {
      barcode = `SM${Date.now()}${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`;
    }

    const updated = await db.product.update({
      where: { id },
      data: {
        name,
        barcode,
        price: Math.round(price * 100) / 100,
        costPrice: Math.round(costPrice * 100) / 100,
        stock,
        lowStockAt,
        categoryId: categoryId || null,
      },
      include: { category: { select: { name: true } } },
    });
    return NextResponse.json(toRecord(updated));
  } catch (e) {
    const err = e as { code?: string };
    if (err.code === "P2002") return bad("This barcode already belongs to another product.", 409);
    if (err.code === "P2025") return bad("Product not found.", 404);
    console.error(e);
    return bad("Could not save the changes.", 500);
  }
}