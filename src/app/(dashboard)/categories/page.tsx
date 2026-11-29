"use client";
import { useEffect, useState } from "react";
import PageHeader from "@/components/PageHeader";
import AddCategoryModal from "@/components/AddCategoryModal";

type Category = { id: string; name: string; productCount: number };

const th = "px-4 py-3 text-left text-sm font-medium text-[#6b4455]";
const td = "px-4 py-3 text-sm";
const sortByName = (list: Category[]) =>
  [...list].sort((a, b) => a.name.localeCompare(b.name));

export default function Page() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [busyId, setBusyId] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/categories");
        if (!res.ok) throw new Error("load failed");
        const data: Category[] = await res.json();
        if (!cancelled) setCategories(data);
      } catch {
        if (!cancelled) setLoadError("Could not load categories. Please refresh.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Add a category. Returns an error message for the form, or nothing when saved.
  async function handleCreate(name: string): Promise<string | void> {
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return data.error ?? "Could not save the category.";
      setCategories((list) => sortByName([...list, data as Category]));
      setAdding(false);
    } catch {
      return "Network error. Please try again.";
    }
  }

  // Rename a category.
  async function handleUpdate(name: string): Promise<string | void> {
    if (!editing) return;
    try {
      const res = await fetch(`/api/categories/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return data.error ?? "Could not save the changes.";
      setCategories((list) =>
        sortByName(list.map((c) => (c.id === editing.id ? { ...c, name: data.name } : c)))
      );
      setEditing(null);
    } catch {
      return "Network error. Please try again.";
    }
  }

  // Delete a category (its products are kept, with no category).
  async function handleDelete(c: Category) {
    const extra =
      c.productCount > 0
        ? `\n\n${c.productCount} product${c.productCount === 1 ? "" : "s"} use it and will have no category.`
        : "";
    if (!window.confirm(`Delete the category "${c.name}"?${extra}`)) return;

    setBusyId(c.id);
    setActionError("");
    try {
      const res = await fetch(`/api/categories/${c.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setActionError(data.error ?? "Could not delete the category.");
      else setCategories((list) => list.filter((x) => x.id !== c.id));
    } catch {
      setActionError("Network error. Please try again.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="text-[#7d0e41]">
      <PageHeader
        title="Categories"
        subtitle="Groups for your products, like Grocery or Dairy."
        action="Add category"
        onAction={() => setAdding(true)}
      />

      {actionError && (
        <p role="alert" className="mb-3 text-sm font-medium text-red-700">
          {actionError}
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-[#d49b9a] bg-white p-2 text-[#7d0e41] shadow-sm">
        <table className="w-full">
          <thead className="border-b border-[#f4d9cd]">
            <tr>
              <th className={th}>Category</th>
              <th className={th}>Products</th>
              <th className={th}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => (
              <tr key={c.id} className="border-b border-[#f4d9cd] last:border-0">
                <td className={td}>{c.name}</td>
                <td className={td}>{c.productCount}</td>
                <td className={`${td} whitespace-nowrap text-right`}>
                  <span className="flex justify-end gap-2">
                    <button
                      onClick={() => setEditing(c)}
                      disabled={busyId === c.id}
                      aria-label={`Edit ${c.name}`}
                      className="rounded-md border border-[#aa5e78] px-3 py-1 text-xs font-medium text-[#7d0e41] hover:border-[#7d0e41] hover:bg-[#f4d9cd] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7d0e41] disabled:opacity-50"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDelete(c)}
                      disabled={busyId === c.id}
                      aria-label={`Delete ${c.name}`}
                      className="rounded-md border border-red-700 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <p className="p-3 text-sm">Loading categories...</p>}
        {!loading && !loadError && categories.length === 0 && (
          <p className="p-3 text-sm">No categories yet. Click Add category to start.</p>
        )}
        {loadError && (
          <p role="alert" className="p-3 text-sm font-medium text-red-700">
            {loadError}
          </p>
        )}
      </div>

      {(adding || editing) && (
        <AddCategoryModal
          key={editing?.id ?? "new"}
          category={editing ?? undefined}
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