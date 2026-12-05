import ProductsView from "@/components/ProductsView";
import { getSession } from "@/lib/session";

// The role decides what the page shows, so never reuse a cached copy.
export const dynamic = "force-dynamic";

export default async function Page() {
  const session = await getSession();

  // Owners can add and edit products. Cashiers can only look.
  return <ProductsView isAdmin={session?.role === "ADMIN"} />;
}