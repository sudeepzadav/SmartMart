"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type SidebarProps = {
  role: "ADMIN" | "CASHIER";
};

// adminOnly: true means only the owner sees the link.
// Cashiers get: Dashboard, POS, Products (view only), Categories, Suppliers.
const links = [
  { label: "Dashboard", href: "/dashboard", adminOnly: false },
  { label: "Point of sale", href: "/pos", adminOnly: false },
  { label: "Products", href: "/products", adminOnly: false },
  { label: "Categories", href: "/categories", adminOnly: false },
  { label: "Inventory", href: "/inventory", adminOnly: true },
  { label: "Purchases", href: "/purchases", adminOnly: true },
  { label: "Suppliers", href: "/suppliers", adminOnly: false },
  { label: "Sales", href: "/sales", adminOnly: true },
  { label: "Customers", href: "/customers", adminOnly: true },
  { label: "Expenses", href: "/expenses", adminOnly: true },
  { label: "Reports", href: "/reports", adminOnly: true },
  { label: "Settings", href: "/settings", adminOnly: true },
];

export default function Sidebar({ role }: SidebarProps) {
  const pathname = usePathname();

  const visibleLinks = links.filter(
    (link) => !link.adminOnly || role === "ADMIN"
  );

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-stone-200 bg-[#7d0e41] p-4">
      <div className="mb-6 px-2 text-2xl font-semibold text-amber-500">
        Smart Mart
      </div>

      <nav className="flex flex-col gap-1">
        {visibleLinks.map(({ label, href }) => {
          const active =
            pathname === href ||
            pathname.startsWith(href + "/");

          return (
            <Link
              key={href}
              href={href}
              className={`rounded-md px-3 py-2 text-sm ${
                active
                  ? "bg-emerald-50 font-medium text-emerald-900"
                  : "text-white hover:bg-stone-100 hover:text-red-700"
              }`}
            >
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}