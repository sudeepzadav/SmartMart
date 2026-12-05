
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

export type Cashier = {
  id: string;
  name: string;
};

export async function getCashier(): Promise<Cashier | null> {
  // Get the currently logged-in user's session.
  const session = await getSession();

  if (!session?.userId) {
    return null;
  }

  // Find that specific user in the database.
  const user = await db.user.findFirst({
    where: {
      id: session.userId,
      active: true,
    },
    select: {
      id: true,
      name: true,
    },
  });

  if (!user) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
  };
}
