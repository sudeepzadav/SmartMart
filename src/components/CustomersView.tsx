"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import AddCustomerModal from "@/components/AddCustomerModal";
import EditCustomerModal from "@/components/EditCustomerModal";
import DeleteCustomerModal from "@/components/DeleteCustomerModal";
import ReceivePaymentModal from "@/components/ReceivePaymentModal";
import type { NewCustomer } from "@/components/AddCustomerModal";

export type CustomerRow = {
  id: string;
  name: string;
  phone: string | null;
  balance: number; // credit (udhar) the customer owes
};

const th = "px-4 py-3 text-left text-sm font-medium text-[#6b4455]";
const td = "px-4 py-3 text-sm";
const rs = (n: number) =>
  "Rs " + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

export default function CustomersView({ customers }: { customers: CustomerRow[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<CustomerRow | null>(null);
  const [editing, setEditing] = useState<CustomerRow | null>(null);
  const [deleting, setDeleting] = useState<CustomerRow | null>(null);

  const totalOwed = customers.reduce((s, c) => s + c.balance, 0);
  const owingCount = customers.filter((c) => c.balance > 0).length;

  // Returns an error message for the form, or nothing when saved.
  async function handleSave(data: NewCustomer): Promise<string | void> {
    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) return result.error ?? "Could not save the customer.";
      setAdding(false);
      router.refresh(); // re-read the customers from the database
    } catch {
      return "Network error. Please try again.";
    }
  }

  // Change a customer's name or phone number.
  async function handleEdit(data: { name: string; phone: string }): Promise<string | void> {
    if (!editing) return;
    try {
      const res = await fetch(`/api/customers/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) return result.error ?? "Could not save the customer.";
      setEditing(null);
      router.refresh();
    } catch {
      return "Network error. Please try again.";
    }
  }

  // Remove a customer (only works when they owe nothing).
  async function handleDelete(): Promise<string | void> {
    if (!deleting) return;
    try {
      const res = await fetch(`/api/customers/${deleting.id}`, {
        method: "DELETE",
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) return result.error ?? "Could not delete the customer.";
      setDeleting(null);
      router.refresh();
    } catch {
      return "Network error. Please try again.";
    }
  }

  // Receive a full or partial payment of the credit (udhar).
  async function handlePayment(amount: string, note: string): Promise<string | void> {
    if (!paying) return;
    try {
      const res = await fetch(`/api/customers/${paying.id}/payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount, note }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) return result.error ?? "Could not record the payment.";
      setPaying(null);
      router.refresh();
    } catch {
      return "Network error. Please try again.";
    }
  }

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle="Regulars and credit (udhar) balances."
        action="Add customer"
        onAction={() => setAdding(true)}
      />

      <p className="mb-3 text-sm font-medium">
        Total owed by customers: <span className="font-bold">{rs(totalOwed)}</span>
        {owingCount > 0 && (
          <span className="font-normal">
            {" "}
            ({owingCount} customer{owingCount === 1 ? "" : "s"})
          </span>
        )}
      </p>

      <div className="overflow-x-auto rounded-lg border border-[#d49b9a] bg-white text-black">
        <table className="w-full">
          <thead className="border-b border-[#f4d9cd]">
            <tr>
              <th className={th}>Name</th>
              <th className={th}>Phone</th>
              <th className={th}>Credit balance (Rs)</th>
              <th className={th}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id} className="border-b border-[#f4d9cd] last:border-0">
                <td className={td}>{c.name}</td>
                <td className={td}>{c.phone || "—"}</td>
                <td className={`${td} ${c.balance > 0 ? "font-semibold text-[#7d0e41]" : ""}`}>
                  {c.balance}
                </td>
                <td className={`${td} text-right`}>
                  <div className="flex items-center justify-end gap-2">
                    {c.balance > 0 && (
                      <button
                        onClick={() => setPaying(c)}
                        aria-label={`Receive payment from ${c.name}`}
                        className="rounded-md bg-[#7d0e41] px-3 py-1 text-xs font-semibold text-white hover:bg-[#aa5e78] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7d0e41]"
                      >
                        Receive payment
                      </button>
                    )}
                    <button
                      onClick={() => setEditing(c)}
                      aria-label={`Edit ${c.name}`}
                      className="rounded-md border border-[#7d0e41] px-3 py-1 text-xs font-semibold text-[#7d0e41] hover:bg-[#f4d9cd] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7d0e41]"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => setDeleting(c)}
                      disabled={c.balance > 0}
                      title={
                        c.balance > 0
                          ? "Receive the payment first, then delete"
                          : undefined
                      }
                      aria-label={`Delete ${c.name}`}
                      className="rounded-md border border-red-700 px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {customers.length === 0 && (
          <p className="p-4 text-sm">No customers yet. Click Add customer to start.</p>
        )}
      </div>

      {adding && (
        <AddCustomerModal onSave={handleSave} onClose={() => setAdding(false)} />
      )}
      {editing && (
        <EditCustomerModal
          customer={editing}
          onSave={handleEdit}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <DeleteCustomerModal
          customerName={deleting.name}
          onConfirm={handleDelete}
          onClose={() => setDeleting(null)}
        />
      )}
      {paying && (
        <ReceivePaymentModal
          customerName={paying.name}
          owed={paying.balance}
          onSave={handlePayment}
          onClose={() => setPaying(null)}
        />
      )}
    </>
  );
}