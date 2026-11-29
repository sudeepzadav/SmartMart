"use client";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

type Props = {
  customerName: string;
  owed: number; // what the customer owes now
  // Return an error message to show in the form, or nothing when the save worked.
  onSave: (amount: string, note: string) => Promise<string | void>;
  onClose: () => void;
};

const fieldClass =
  "w-full rounded-md border border-[#d49b9a] bg-white px-3 py-2 text-[#7d0e41] placeholder:text-[#aa5e78]/70 focus:border-[#7d0e41] focus:outline-2 focus:outline-offset-1 focus:outline-[#aa5e78]";

export default function ReceivePaymentModal({ customerName, owed, onSave, onClose }: Props) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    amountRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const n = parseFloat(amount);
    if (!(n > 0)) return setError("Enter an amount greater than 0.");
    if (n > owed) return setError(`This is more than the customer owes (Rs ${owed}).`);

    setError("");
    setSaving(true);
    const message = await onSave(amount, note.trim());
    setSaving(false);
    if (message) setError(message);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receive-payment-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={submit}
        noValidate
        className="w-full max-w-sm space-y-4 rounded-xl bg-[#fcf6f2] p-6 text-[#7d0e41] shadow-lg"
      >
        <h2 id="receive-payment-title" className="text-xl font-bold">
          Receive payment
        </h2>
        <p className="text-sm">
          <strong>{customerName}</strong> owes{" "}
          <strong>Rs {owed.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</strong>.
        </p>

        <div>
          <label htmlFor="pay-amount" className="mb-1 block text-sm font-medium">
            Amount received (Rs)
          </label>
          <div className="flex gap-2">
            <input
              id="pay-amount"
              ref={amountRef}
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={fieldClass}
            />
            <button
              type="button"
              onClick={() => setAmount(String(owed))}
              className="whitespace-nowrap rounded-md border border-[#aa5e78] bg-white px-3 text-sm font-medium hover:border-[#7d0e41]"
            >
              Full amount
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="pay-note" className="mb-1 block text-sm font-medium">
            Note (optional)
          </label>
          <input
            id="pay-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Paid in cash"
            className={fieldClass}
          />
        </div>

        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#aa5e78] bg-white px-4 py-2 font-medium hover:border-[#7d0e41] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7d0e41]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-[#7d0e41] px-4 py-2 font-semibold text-white hover:bg-[#aa5e78] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7d0e41] disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save payment"}
          </button>
        </div>
      </form>
    </div>
  );
}