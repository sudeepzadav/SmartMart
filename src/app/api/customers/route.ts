
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

// GET /api/customers
// Load all active customers.
export async function GET() {
  const session = await getSession();

  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401 }
    );
  }

  try {
    const customers = await db.customer.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        phone: true,
        balance: true,
      },
    });

    return NextResponse.json(customers);
  } catch (error) {
    console.error("GET /api/customers failed:", error);

    return NextResponse.json(
      { error: "Could not load customers." },
      { status: 500 }
    );
  }
}

// POST /api/customers
// Add a new customer.
export async function POST(req: Request) {
  const session = await getSession();

  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized." },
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

  const name = String(body.name ?? "").trim().slice(0, 100);
  const phone = String(body.phone ?? "").trim();

  const opening =
    body.creditBalance === "" || body.creditBalance == null
      ? 0
      : Number(body.creditBalance);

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

  if (
    !Number.isFinite(opening) ||
    opening < 0 ||
    opening > 100_000_000
  ) {
    return NextResponse.json(
      { error: "Opening credit must be 0 or more." },
      { status: 400 }
    );
  }

  const balance = Math.round(opening * 100) / 100;

  try {
    // Check duplicate phone numbers.
    if (phone) {
      const exists = await db.customer.findFirst({
        where: {
          active: true,
          phone,
        },
        select: { id: true },
      });

      if (exists) {
        return NextResponse.json(
          {
            error:
              "A customer with this phone number already exists.",
          },
          { status: 409 }
        );
      }
    }

    const created = await db.customer.create({
      data: {
        name,
        active: true,
        balance,
        ...(phone ? { phone } : {}),
        ...(balance > 0
          ? {
              entries: {
                create: [
                  {
                    type: "CHARGE",
                    amount: balance,
                    note: "Opening balance",
                  },
                ],
              },
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        phone: true,
        balance: true,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/customers failed:", error);

    return NextResponse.json(
      { error: "Could not save the customer." },
      { status: 500 }
    );
  }
}
