"use client";
import type {
  CartLine,
  CustomerOption,
  DiscountType,
  PayMethod,
  Totals,
} from "@/app/pos/types";
import { fmt } from "@/app/pos/lib";

type Props = {
  cart: CartLine[];
  totals: Totals;

  customers: CustomerOption[]; // saved customers, suggested while typing
  customerName: string;
  onCustomerNameChange: (v: string) => void;
  matchedCustomer: CustomerOption | null; // the saved customer with the typed name
  discountType: DiscountType;
  onDiscountTypeChange: (v: DiscountType) => void;
  discountValue: string;
  onDiscountValueChange: (v: string) => void;
  method: PayMethod;
  onMethodChange: (v: PayMethod) => void;
  tendered: string;
  onTenderedChange: (v: string) => void;

  paid: number; // what the customer pays now
  shortfall: number; // the unpaid part, going on credit (udhar). 0 unless method is Credit
  blockMessage: string; // a message explaining why the sale cannot be saved yet
  blocked: boolean; // true while the sale cannot be saved
  change: number;

  onChangeQty: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
  onComplete: () => void;
  saving?: boolean;
  saleError?: string;
  vatPercent: number; // from the Settings page, for example 13
};

const fieldClass =
  "w-full rounded-md border border-[#d49b9a] bg-white px-2 py-1.5 text-sm text-[#7d0e41] placeholder:text-[#aa5e78]/70 focus:outline-2 focus:outline-[#f4d9cd]";

const METHODS: PayMethod[] = ["Cash", "Card", "QR", "Credit"];

export default function CartPanel({
  cart,
  totals,
  customers,
  customerName,
  onCustomerNameChange,
  matchedCustomer,
  discountType,
  onDiscountTypeChange,
  discountValue,
  onDiscountValueChange,
  method,
  onMethodChange,
  tendered,
  onTenderedChange,
  paid,
  shortfall,
  blockMessage,
  blocked,
  change,
  onChangeQty,
  onRemove,
  onComplete,
  saving = false,
  saleError = "",
  vatPercent,
}: Props) {
  const name = customerName.trim();
  const isCredit = method === "Credit";
  const showAmountBox = method === "Cash" || isCredit;

  // The credit box shows only for the Credit method.
  const goesOnCredit = isCredit && shortfall > 0 && !blockMessage && !!name;

  return (
    <aside className="flex w-104 flex-col overflow-y-auto bg-[#7d0e41] p-6">
      <h2 className="mb-3 text-lg font-bold text-[#f4d9cd]">Current sale</h2>

      <ul className="min-h-24 flex-1 space-y-3 overflow-y-auto">
        {cart.length === 0 && (
          <li className="text-sm text-[#d49b9a]">
            Scan a barcode or tap a product to start.
          </li>
        )}
        {cart.map((l) => (
          <li key={l.id} className="text-sm text-white">
            <div className="flex justify-between">
              <span>{l.name}</span>
              <span>{fmt(l.price * l.qty)}</span>
            </div>
            <div className="mt-1 flex items-center gap-2 text-[#f4d9cd]">
              <button
                onClick={() => onChangeQty(l.id, -1)}
                aria-label={`Decrease ${l.name}`}
                className="h-6 w-6 rounded border border-[#aa5e78] hover:bg-[#aa5e78]"
              >
                -
              </button>
              <span className="w-6 text-center text-white">{l.qty}</span>
              <button
                onClick={() => onChangeQty(l.id, 1)}
                aria-label={`Increase ${l.name}`}
                className="h-6 w-6 rounded border border-[#aa5e78] hover:bg-[#aa5e78]"
              >
                +
              </button>
              <span className="text-xs">@ Rs {l.price}</span>
              <button
                onClick={() => onRemove(l.id)}
                className="ml-auto underline hover:text-white"
              >
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>

      {/* Billing details */}
      <div className="mt-4 space-y-3 border-t border-[#aa5e78] pt-4">
        <div>
          <input
            value={customerName}
            onChange={(e) => onCustomerNameChange(e.target.value)}
            list="pos-customer-names"
            placeholder={
              isCredit
                ? "Customer name (required for credit)"
                : "Customer name (optional)"
            }
            aria-label="Customer name"
            autoComplete="off"
            className={fieldClass}
          />
          <datalist id="pos-customer-names">
            {customers.map((c) => (
              <option
                key={c.id}
                value={c.name}
                label={`${c.phone ? c.phone + " " : ""}${c.balance > 0 ? "owes " + fmt(c.balance) : ""}`.trim()}
              />
            ))}
          </datalist>
        </div>

        <div className="flex gap-2">
          <input
            type="number"
            min="0"
            value={discountValue}
            onChange={(e) => onDiscountValueChange(e.target.value)}
            placeholder="Discount"
            aria-label="Discount"
            className={fieldClass}
          />
          <select
            value={discountType}
            onChange={(e) => onDiscountTypeChange(e.target.value as DiscountType)}
            aria-label="Discount type"
            className={fieldClass + " w-24"}
          >
            <option value="amount">Rs</option>
            <option value="percent">%</option>
          </select>
        </div>

        <div className="grid grid-cols-4 gap-2" role="group" aria-label="Payment method">
          {METHODS.map((m) => (
            <button
              key={m}
              onClick={() => onMethodChange(m)}
              aria-pressed={method === m}
              className={`rounded-md border py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[#f4d9cd] ${
                method === m
                  ? "border-[#f4d9cd] bg-[#f4d9cd] text-[#7d0e41]"
                  : "border-[#aa5e78] text-[#f4d9cd] hover:bg-[#aa5e78]"
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {showAmountBox && (
          <div>
            <input
              type="number"
              min="0"
              value={tendered}
              onChange={(e) => onTenderedChange(e.target.value)}
              placeholder={
                method === "Cash"
                  ? "Cash received"
                  : "Amount paid now (0 if nothing)"
              }
              aria-label={method === "Cash" ? "Cash received" : "Amount paid now"}
              className={fieldClass}
            />
            {isCredit && (
              <p className="mt-1 text-xs text-[#d49b9a]">
                Whatever is not paid now goes on the customer&apos;s credit (udhar).
              </p>
            )}
          </div>
        )}

        {blockMessage && (
          <p
            role="status"
            className="rounded-md border border-[#f4d9cd] p-2 text-sm text-[#f4d9cd]"
          >
            {blockMessage}
          </p>
        )}

        {goesOnCredit && (
          <div className="rounded-md border border-[#aa5e78] p-3 text-sm text-[#f4d9cd]">
            <p className="font-semibold text-white">
              {fmt(shortfall)} will be added to {name}&apos;s credit (udhar)
            </p>
            {matchedCustomer ? (
              <p className="mt-1">
                Owes now {fmt(matchedCustomer.balance)}, will owe{" "}
                {fmt(Math.round((matchedCustomer.balance + shortfall) * 100) / 100)}
              </p>
            ) : (
              <p className="mt-1">
                New customer. They are added to your Customers list automatically.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Totals */}
      <dl className="mt-4 space-y-1 text-sm text-[#f4d9cd]">
        <div className="flex justify-between">
          <dt>Subtotal</dt>
          <dd>{fmt(totals.subtotal)}</dd>
        </div>
        {totals.discount > 0 && (
          <div className="flex justify-between">
            <dt>Discount</dt>
            <dd>- {fmt(totals.discount)}</dd>
          </div>
        )}
        {vatPercent > 0 && (
          <div className="flex justify-between">
            <dt>VAT ({+vatPercent.toFixed(2)}%)</dt>
            <dd>{fmt(totals.vat)}</dd>
          </div>
        )}
      </dl>
      <div className="mt-2 flex justify-between border-t border-[#aa5e78] pt-3 text-lg font-bold text-white">
        <span>Total</span>
        <span>{fmt(totals.total)}</span>
      </div>

      {/* Paid now / On credit: only for the Credit method */}
      {isCredit && shortfall > 0 && cart.length > 0 && (
        <dl className="mt-1 space-y-1 text-sm text-[#f4d9cd]">
          <div className="flex justify-between">
            <dt>Paid now</dt>
            <dd>{fmt(paid)}</dd>
          </div>
          <div className="flex justify-between font-semibold text-white">
            <dt>On credit (udhar)</dt>
            <dd>{fmt(shortfall)}</dd>
          </div>
        </dl>
      )}
      {change > 0 && (
        <div className="mt-1 flex justify-between text-sm text-[#f4d9cd]">
          <span>Change</span>
          <span>{fmt(change)}</span>
        </div>
      )}

      {saleError && (
        <p role="alert" className="mt-3 rounded-md bg-[#f4d9cd] p-2 text-sm font-medium text-red-800">
          {saleError}
        </p>
      )}

      <button
        disabled={cart.length === 0 || saving || blocked}
        onClick={onComplete}
        className="mt-4 rounded-md bg-[#f4d9cd] py-3 font-semibold text-[#7d0e41] hover:bg-[#d49b9a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f4d9cd] disabled:opacity-40 disabled:hover:bg-[#f4d9cd]"
      >
        {saving
          ? "Saving sale..."
          : isCredit
            ? "Save sale with credit (udhar) and print bill"
            : "Complete sale and print bill"}
      </button>
    </aside>
  );
}