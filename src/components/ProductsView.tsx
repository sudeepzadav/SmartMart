"use client";
import { useEffect, useState } from "react";
import PageHeader from "@/components/PageHeader";
import AddProductModal from "@/components/AddProductModal";
import type {
  CategoryOption,
  NewProduct,
  ProductRecord,
} from "@/components/AddProductModal";

const th = "px-4 py-3 text-left text-sm font-medium text-[#6b4455]";
const td = "px-4 py-3 text-sm";

export default function ProductsView({ isAdmin }: { isAdmin: boolean }) {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ProductRecord | null>(null);

  // Load the saved products and categories from the database.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/products");
        if (!res.ok) throw new Error("load failed");
        const data: { products: ProductRecord[]; categories: CategoryOption[] } =
          await res.json();
        if (!cancelled) {
          setProducts(data.products);
          setCategories(data.categories);
        }
      } catch {
        if (!cancelled) setLoadError("Could not load products. Please refresh.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Add a new product. Returns an error message for the form, or nothing when saved.
  async function handleCreate(p: NewProduct): Promise<string | void> {
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return data.error ?? "Could not save the product.";
      setProducts((list) => [...list, data as ProductRecord]);
      setAdding(false);
    } catch {
      return "Network error. Please try again.";
    }
  }

  // Save changes to an existing product.
  async function handleUpdate(p: NewProduct): Promise<string | void> {
    if (!editing) return;
    try {
      const res = await fetch(`/api/products/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return data.error ?? "Could not save the changes.";
      const saved = data as ProductRecord;
      setProducts((list) => list.map((x) => (x.id === saved.id ? saved : x)));
      setEditing(null);
    } catch {
      return "Network error. Please try again.";
    }
  }

  return (
    <div className="text-[#7d0e41]">
      <PageHeader
        title="Products"
        subtitle="Everything you sell, with prices and stock."
        action={isAdmin ? "Add product" : undefined}
        onAction={isAdmin ? () => setAdding(true) : undefined}
      />

      <div className="overflow-x-auto rounded-xl border border-[#d49b9a] bg-white p-2 text-[#7d0e41] shadow-sm">
        <table className="w-full">
          <thead className="border-b border-[#f4d9cd]">
            <tr>
              <th className={th}>Barcode</th>
              <th className={th}>Name</th>
              <th className={th}>Category</th>
              <th className={th}>Price (Rs)</th>
              {isAdmin && <th className={th}>Cost (Rs)</th>}
              <th className={th}>Stock</th>
              {isAdmin && (
                <th className={th}>
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className="border-b border-[#f4d9cd] last:border-0">
                <td className={td}>{p.barcode || "-"}</td>
                <td className={td}>{p.name}</td>
                <td className={td}>{p.categoryName || "-"}</td>
                <td className={td}>{p.price}</td>
                {isAdmin && <td className={td}>{p.costPrice}</td>}
                <td className={td}>{p.stock}</td>
                {isAdmin && (
                <td className={`${td} text-right`}>
                  <button
                    onClick={() => setEditing(p)}
                    aria-label={`Edit ${p.name}`}
                    className="rounded-md border border-[#aa5e78] px-3 py-1 text-xs font-medium text-[#7d0e41] hover:border-[#7d0e41] hover:bg-[#f4d9cd] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7d0e41]"
                  >
                    Edit
                  </button>
                </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <p className="p-3 text-sm">Loading products...</p>}
        {!loading && !loadError && products.length === 0 && (
          <p className="p-3 text-sm">No products yet. Click Add product to start.</p>
        )}
        {loadError && (
          <p role="alert" className="p-3 text-sm font-medium text-red-700">
            {loadError}
          </p>
        )}
      </div>

      {isAdmin && (adding || editing) && (
        <AddProductModal
          key={editing?.id ?? "new"}
          product={editing ?? undefined}
          existing={products}
          categories={categories}
          onSave={editing ? handleUpdate : handleCreate}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}