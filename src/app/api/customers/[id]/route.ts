
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

type Ctx = {
  params: Promise<{ id: string }>;
};

const isId = (id: string) => /^[a-f0-9]{24}$/i.test(id);

// PATCH /api/customers/[id]
// Edit customer name and phone.
export async function PATCH(req: Request, { params }: Ctx) {
  const session = await getSession();

  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401 }
    );
  }

  const { id } = await params;

  if (!isId(id)) {
    return NextResponse.json(
      { error: "Invalid customer ID." },
      { status: 400 }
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

  const name = String(body.name ?? "").trim().slice(0, 100);
  const phone = String(body.phone ?? "").trim();

  if (!name) {
    return NextResponse.json(
      { error: "Customer name is required." },
      { status: 400 }
    );
  }

  if (phone && !/^[0-9+\-() ]{5,20}$/.test(phone)) {
    return NextResponse.json(
      { error: "Enter a valid phone number." },
      { status: 400 }
    );
  }

  try {
    const customer = await db.customer.findFirst({
      where: {
        id,
        active: true,
      },
      select: { id: true },
    });

    if (!customer) {
      return NextResponse.json(
        { error: "Customer not found." },
        { status: 404 }
      );
    }

    // Check for duplicate phone numbers.
    if (phone) {
      const phoneTaken = await db.customer.findFirst({
        where: {
          active: true,
          phone,
          id: { not: id },
        },
        select: { id: true },
      });

      if (phoneTaken) {
        return NextResponse.json(
          {
            error:
              "A customer with this phone number already exists.",
          },
          { status: 409 }
        );
      }
    }

    // Check for duplicate customer names.
    const nameTaken = await db.customer.findFirst({
      where: {
        active: true,
        name: {
          equals: name,
          mode: "insensitive",
        },
        id: { not: id },
      },
      select: { id: true },
    });

    if (nameTaken) {
      return NextResponse.json(
        {
          error:
            "Another customer already has this name. Use a different name.",
        },
        { status: 409 }
      );
    }

    const updated = await db.customer.update({
      where: { id },
      data: {
        name,
        phone: phone || null,
      },
      select: {
        id: true,
        name: true,
        phone: true,
        balance: true,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("PATCH /api/customers/[id] failed:", error);

    const code = (error as { code?: string }).code;

    if (code === "P2002") {
      return NextResponse.json(
        { error: "That name or phone number is already used." },
        { status: 409 }
      );
    }

    if (code === "P2025") {
      return NextResponse.json(
        { error: "Customer not found." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { error: "Could not update the customer." },
      { status: 500 }
    );
  }
}

// DELETE /api/customers/[id]
// Archive customer without permanently deleting history.
export async function DELETE(_req: Request, { params }: Ctx) {
  const session = await getSession();

  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401 }
    );
  }

  const { id } = await params;

  if (!isId(id)) {
    return NextResponse.json(
      { error: "Invalid customer ID." },
      { status: 400 }
    );
  }

  try {
    const customer = await db.customer.findFirst({
      where: {
        id,
        active: true,
      },
      select: {
        id: true,
        balance: true,
      },
    });

    if (!customer) {
      return NextResponse.json(
        { error: "Customer not found." },
        { status: 404 }
      );
    }

    // Do not archive customers who still owe money.
    if (customer.balance > 0.009) {
      return NextResponse.json(
        {
          error:
            "This customer still owes money. Receive the payment first, then delete.",
        },
        { status: 409 }
      );
    }

    await db.customer.update({
      where: { id },
      data: {
        active: false,
      },
    });

    return NextResponse.json({
      ok: true,
      message: "Customer archived successfully.",
    });
  } catch (error) {
    console.error("DELETE /api/customers/[id] failed:", error);

    return NextResponse.json(
      { error: "Could not delete the customer." },
      { status: 500 }
    );
  }
}
