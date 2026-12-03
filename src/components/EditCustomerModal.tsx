
"use client";

import { useState } from "react";

type Props = {
  customer: {
    id: string;
    name: string;
    phone: string | null;
  };
  onSave: (data: { name: string; phone: string }) => Promise<string | void>;
  onClose: () => void;
};

export default function EditCustomerModal({
  customer,
  onSave,
  onClose,
}: Props) {
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    if (!name.trim()) {
      setError("Customer name is required.");
      return;
    }

    setSaving(true);

    try {
      const result = await onSave({
        name: name.trim(),
        phone: phone.trim(),
      });

      if (result) setError(result);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
      >
        <h2 className="mb-5 text-xl font-bold text-[#7d0e41]">
          Edit customer
        </h2>

        <label className="mb-2 block text-sm font-medium text-[#6b4455]">
          Customer name
        </label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          required
          className="mb-4 w-full rounded-md border border-[#d49b9a] p-2 text-[#7d0e41] outline-none focus:ring-2 focus:ring-[#d49b9a]"
        />

        <label className="mb-2 block text-sm font-medium text-[#6b4455]">
          Phone number
        </label>
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          maxLength={20}
          placeholder="Phone number"
          className="mb-4 w-full rounded-md border border-[#d49b9a] p-2 text-[#7d0e41] outline-none focus:ring-2 focus:ring-[#d49b9a]"
        />

        {error && (
          <p role="alert" className="mb-3 text-sm text-red-600">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-md border px-4 py-2 text-sm text-gray-700"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-[#7d0e41] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
