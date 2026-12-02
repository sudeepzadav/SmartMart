"use client";
import type { Bill } from "@/app/pos/types";
import { fmt } from "@/app/pos/lib";
import type { StoreSettings } from "@/lib/settings-types";

type Props = {
  bill: Bill;
  store: StoreSettings;
  onNewSale: () => void;
};

// On screen this is a dialog. When printing, the rest of the page is hidden
// (the POS screen has `print:hidden`) and only this bill is printed.
export default function BillReceipt({ bill, store, onNewSale }: Props) {
  const credit = bill.creditAmount ?? 0; // the unpaid part, on the customer's credit
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bill"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:block print:bg-white print:p-0"
    >
      <div className="max-h-full w-full max-w-sm overflow-y-auto rounded-xl bg-white p-6 text-black print:max-h-none print:max-w-none print:overflow-visible print:rounded-none print:p-0">
        <div className="text-center">
          <h2 className="text-lg font-bold">{store.name}</h2>
          {store.address && <p className="text-xs">{store.address}</p>}
          {store.phone && <p className="text-xs">Tel: {store.phone}</p>}
          {store.panVat && <p className="text-xs">PAN/VAT: {store.panVat}</p>}
        </div>

        <div className="my-3 border-y border-dashed border-black py-2 text-xs">
          <div className="flex justify-between">
            <span>Bill no: {bill.billNo}</span>
            <span>{bill.date}</span>
          </div>
          {bill.customer && <div>Customer: {bill.customer}</div>}
        </div>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-black text-left">
              <th className="py-1 font-semibold">Item</th>
              <th className="py-1 text-right font-semibold">Qty</th>
              <th className="py-1 text-right font-semibold">Rate</th>
              <th className="py-1 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {bill.lines.map((l) => (
              <tr key={l.id}>
                <td className="py-1">{l.name}</td>
                <td className="py-1 text-right">{l.qty}</td>
                <td className="py-1 text-right">{l.price}</td>
                <td className="py-1 text-right">{l.price * l.qty}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="mt-3 space-y-1 border-t border-dashed border-black pt-2 text-xs">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd>{fmt(bill.totals.subtotal)}</dd>
          </div>
          {bill.totals.discount > 0 && (
            <div className="flex justify-between">
              <dt>Discount</dt>
              <dd>- {fmt(bill.totals.discount)}</dd>
            </div>
          )}
          {store.vatRate > 0 && (
            <div className="flex justify-between">
              <dt>VAT ({+store.vatRate.toFixed(2)}%)</dt>
              <dd>{fmt(bill.totals.vat)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-black pt-1 text-sm font-bold">
            <dt>Total</dt>
            <dd>{fmt(bill.totals.total)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Paid by</dt>
            <dd>{bill.method === "Credit" ? "Credit (udhar)" : bill.method}</dd>
          </div>
          {bill.tendered !== null && bill.tendered > 0 && (
            <div className="flex justify-between">
              <dt>{bill.method === "Cash" ? "Cash received" : "Paid now"}</dt>
              <dd>{fmt(bill.tendered)}</dd>
            </div>
          )}
          {credit > 0 && (
            <div className="flex justify-between font-semibold">
              <dt>On credit (udhar)</dt>
              <dd>{fmt(credit)}</dd>
            </div>
          )}
          {credit > 0 && bill.customerBalance !== undefined && (
            <div className="flex justify-between">
              <dt>Total balance due</dt>
              <dd>{fmt(bill.customerBalance)}</dd>
            </div>
          )}
          {bill.method === "Cash" && credit === 0 && bill.tendered !== null && (
            <div className="flex justify-between">
              <dt>Change</dt>
              <dd>{fmt(bill.change)}</dd>
            </div>
          )}
        </dl>

        <p className="mt-4 text-center text-xs">Thank you for shopping with us.</p>

        <div className="mt-5 flex gap-3 print:hidden">
          <button
            onClick={() => window.print()}
            className="flex-1 rounded-md border border-[#7d0e41] py-2 font-semibold text-[#7d0e41] hover:bg-[#f4d9cd] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7d0e41]"
          >
            Print bill
          </button>
          <button
            autoFocus
            onClick={onNewSale}
            className="flex-1 rounded-md bg-[#7d0e41] py-2 font-semibold text-white hover:bg-[#aa5e78] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7d0e41]"
          >
            New sale
          </button>
        </div>
      </div>
    </div>
  );
}