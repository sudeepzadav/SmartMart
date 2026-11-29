import { NextResponse } from "next/server";
import { db } from "@/lib/db";



type Ctx = { params: Promise<{ id: string }> };

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const validId = (id: string) => /^[a-f0-9]{24}$/i.test(id);

// PATCH 
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!validId(id)) return bad("Invalid category.");

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return bad("Invalid request.");
  }
  const name = String(body.name ?? "").trim().slice(0, 100);
  if (!name) return bad("Category name is required.");

  try {
    const clash = await db.category.findFirst({
      where: { id: { not: id }, name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    if (clash) return bad("This category already exists.", 409);

    const updated = await db.category.update({
      where: { id },
      data: { name },
      select: { id: true, name: true },
    });
    return NextResponse.json(updated);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "P2002") return bad("This category already exists.", 409);
    if (code === "P2025") return bad("Category not found.", 404);
    console.error(e);
    return bad("Could not save the changes.", 500);
  }
}

// .............Delete Products..........
export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!validId(id)) return bad("Invalid category.");

  try {
    await db.$transaction([
      db.product.updateMany({ where: { categoryId: id }, data: { categoryId: null } }),
      db.category.delete({ where: { id } }),
    ]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") return bad("Category not found.", 404);
    console.error(e);
    return bad("Could not delete the category.", 500);
  }
}