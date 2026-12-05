"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { QRCodeSVG } from "qrcode.react";

import ProductGrid from "@/components/ProductGrid";
import CartPanel from "@/components/CartPanel";
import BillReceipt from "@/components/BillReceipt";

import { calcTotals, fmt, round2 } from "./lib";
import { DEFAULT_SETTINGS } from "@/lib/settings-types";
import type { StoreSettings } from "@/lib/settings-types";

import type {
  Bill,
  CartLine,
  CustomerOption,
  DiscountType,
  PayMethod,
  Product,
  ScanStatus,
} from "./types";

type QrPayment = {
  id: string;
  reference: string;
  total: number;
  expiresAt: string;
  payload: string;
};

export default function PosPage() {
  // Store settings.
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [status, setStatus] = useState<ScanStatus>(null);

  // Customers.
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [customerName, setCustomerName] = useState("");

  // Discount.
  const [discountType, setDiscountType] = useState<DiscountType>("amount");
  const [discountValue, setDiscountValue] = useState("");

  // Payment.
  const [method, setMethod] = useState<PayMethod>("Cash");
  const [tendered, setTendered] = useState("");

  // Bill.
  const [bill, setBill] = useState<Bill | null>(null);
  const [billCounter, setBillCounter] = useState(1);

  // Saving state.
  const [saving, setSaving] = useState(false);

  // QR payment state.
  const [qrPayment, setQrPayment] = useState<QrPayment | null>(null);
  const [qrProcessing, setQrProcessing] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const [height, setHeight] = useState("100dvh");

  // Fit the POS into the available screen space.
  useEffect(() => {
    function fit() {
      const el = rootRef.current;
      if (!el) return;

      const r = el.getBoundingClientRect();
      const top = r.top + window.scrollY;

      const below =
        document.documentElement.scrollHeight - (r.bottom + window.scrollY);

      setHeight(`${Math.max(320, window.innerHeight - top - below)}px`);
    }

    fit();

    window.addEventListener("resize", fit);
    window.addEventListener("load", fit);

    return () => {
      window.removeEventListener("resize", fit);
      window.removeEventListener("load", fit);
    };
  }, []);

  // Load store settings.
  useEffect(() => {
    let cancelled = false;

    async function loadSettings() {
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });

        if (!res.ok) return;

        const data: StoreSettings = await res.json();

        if (!cancelled) {
          setSettings(data);
        }
      } catch {
        // Keep default settings.
      }
    }

    loadSettings();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load products.
  useEffect(() => {
    let cancelled = false;

    async function loadProducts() {
      try {
        const res = await fetch("/api/products", { cache: "no-store" });

        if (!res.ok) {
          throw new Error("Could not load products");
        }

        const data = await res.json();

        const list: Product[] = (data.products ?? []).map(
          (p: Product & Record<string, unknown>) => ({
            id: p.id,
            barcode: p.barcode,
            name: p.name,
            price: p.price,
            stock: p.stock,
          })
        );

        if (!cancelled) {
          setProducts(list);
          setLoadError("");
        }
      } catch {
        if (!cancelled) {
          setLoadError(
            "Could not load products. Check the connection and refresh."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadProducts();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load saved customers.
  async function refreshCustomers() {
    try {
      const res = await fetch("/api/customers", { cache: "no-store" });

      if (!res.ok) return;

      const list: CustomerOption[] = await res.json();

      setCustomers(list);
    } catch (error) {
      console.error("Could not load customers:", error);
    }
  }

  useEffect(() => {
    refreshCustomers();
  }, []);

  // Customer matching.
  const typedName = customerName.trim();

  const nameMatches = typedName
    ? customers.filter(
        (c) => c.name.toLowerCase() === typedName.toLowerCase()
      )
    : [];

  const matchedCustomer = nameMatches.length === 1 ? nameMatches[0] : null;

  // Refresh products after a completed sale.
  async function refreshProducts() {
    try {
      const res = await fetch("/api/products", { cache: "no-store" });

      if (!res.ok) return;

      const data = await res.json();

      const list: Product[] = (data.products ?? []).map(
        (p: Product & Record<string, unknown>) => ({
          id: p.id,
          barcode: p.barcode,
          name: p.name,
          price: p.price,
          stock: p.stock,
        })
      );

      setProducts(list);
    } catch (error) {
      console.error("Could not refresh product stock:", error);
    }
  }

  // Barcode scanner keyboard listener.
  useEffect(() => {
    if (bill || qrPayment) return;

    function onKey(e: globalThis.KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;

      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key.length === 1) {
        inputRef.current?.focus();
      }
    }

    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [bill, qrPayment]);

  // Search products.
  const q = query.trim().toLowerCase();

  const shown = products.filter(
    (p) => p.name.toLowerCase().includes(q) || p.barcode === query.trim()
  );

  // Calculate totals.
  const totals = useMemo(
    () => calcTotals(cart, discountType, discountValue, settings.vatRate / 100),
    [cart, discountType, discountValue, settings.vatRate]
  );

  const tenderedNum = tendered === "" ? null : parseFloat(tendered) || 0;

  // Payment amount.
  const paid =
    method === "Cash" || method === "Credit"
      ? tenderedNum ?? 0
      : totals.total;

  const unpaid = round2(Math.max(0, totals.total - paid));
  const shortfall = method === "Credit" ? unpaid : 0;

  const change =
    method === "Cash" ? Math.max(0, round2(paid - totals.total)) : 0;

  // Validation messages.
  let blockMessage = "";

  if (cart.length > 0) {
    if (method === "Cash") {
      if (tenderedNum !== null && tenderedNum < totals.total) {
        blockMessage =
          "The cash received is lower than the total. Choose Credit if the customer will pay the rest later.";
      }
    } else if (method === "Credit" && shortfall === 0) {
      blockMessage =
        "The amount paid covers the whole bill. Choose Cash instead.";
    } else if (method === "Credit" && !typedName) {
      blockMessage = `Type the customer's name to save the remaining ${fmt(shortfall)} as credit (udhar).`;
    } else if (method === "Credit" && nameMatches.length > 1) {
      blockMessage =
        "More than one saved customer has this name. Rename one of them on the Customers page first.";
    }
  }

  const blocked =
    blockMessage !== "" || (method === "Cash" && tenderedNum === null);

  // Change payment method.
  function changeMethod(m: PayMethod) {
    setMethod(m);
    setTendered("");
  }

  // Add product to cart.
  function add(p: Product) {
    if (p.stock <= 0) {
      setStatus({ ok: false, text: `${p.name} is out of stock` });
      return;
    }

    setCart((c) => {
      const found = c.find((l) => l.id === p.id);

      if (found) {
        if (found.qty >= p.stock) {
          setStatus({
            ok: false,
            text: `Only ${p.stock} units available for ${p.name}`,
          });

          return c;
        }

        return c.map((l) =>
          l.id === p.id ? { ...l, qty: l.qty + 1 } : l
        );
      }

      return [...c, { ...p, qty: 1 }];
    });

    setStatus({ ok: true, text: `Added ${p.name}` });
  }

  // Change cart quantity.
  function changeQty(id: string, delta: number) {
    setCart((c) =>
      c
        .map((l) => {
          if (l.id !== id) return l;

          const product = products.find((p) => p.id === id);
          const newQty = l.qty + delta;

          if (newQty > (product?.stock ?? 0)) {
            setStatus({
              ok: false,
              text: `Only ${product?.stock ?? 0} units available`,
            });

            return l;
          }

          return { ...l, qty: newQty };
        })
        .filter((l) => l.qty > 0)
    );
  }

  function remove(id: string) {
    setCart((c) => c.filter((l) => l.id !== id));
  }

  // Barcode scanner.
  function onEnter(e: KeyboardEvent) {
    if (e.key !== "Enter") return;

    const code = query.trim();

    if (!code) return;

    const exact = products.find((x) => x.barcode === code);
    const match = exact ?? (shown.length === 1 ? shown[0] : undefined);

    if (match) {
      add(match);
    } else {
      setStatus({ ok: false, text: `No product found for "${code}"` });
    }

    setQuery("");
  }

  // Complete a normal sale or create a pending QR payment.
  async function completeSale() {
    if (cart.length === 0 || saving || blocked || qrPayment) {
      return;
    }

    setSaving(true);
    setStatus(null);

    try {
      // QR payment: create a pending payment request first.
      // Do not save a Sale or reduce stock at this stage.
      if (method === "QR") {
        const qrResponse = await fetch("/api/qr-payments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: cart.map((item) => ({
              productId: item.id,
              quantity: item.qty,
            })),
            discountType,
            discountValue,
            customerName: typedName,
          }),
        });

        const qrData = await qrResponse.json();

        if (!qrResponse.ok) {
          throw new Error(
            qrData.error || "Could not create QR payment."
          );
        }

        setQrPayment(qrData as QrPayment);
        return;
      }

      // Cash, Card and Credit continue through the normal sales API.
      const response = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((item) => ({
            productId: item.id,
            quantity: item.qty,
          })),

          paymentMethod:
            method === "Cash"
              ? "CASH"
              : method === "Card"
                ? "CARD"
                : "CREDIT",

          discountType,
          discountValue,
          customerName: typedName,

          tendered: method === "Cash" || method === "Credit" ? paid : null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not complete sale");
      }

      const savedSale = data.sale;

      if (!savedSale) {
        throw new Error("The server did not return the saved sale");
      }

      const newBill: Bill = {
        billNo: `INV-${String(savedSale.receiptNo).padStart(5, "0")}`,

        date: savedSale.createdAt
          ? new Date(savedSale.createdAt).toLocaleString("en-GB")
          : new Date().toLocaleString("en-GB"),

        customer: typedName,

        lines: cart,

        totals: {
          subtotal: savedSale.subtotal ?? totals.subtotal,
          discount: savedSale.discount ?? totals.discount,
          vat: savedSale.vat ?? totals.vat,
          total: savedSale.total ?? totals.total,
        },

        method: savedSale.paymentMethod === "CREDIT" ? "Credit" : method,

        tendered: method === "Cash" || method === "Credit" ? paid : null,

        change: savedSale.change,

        creditAmount: data.creditAmount,
        customerBalance: data.customerBalance,
      };

      setBill(newBill);
      setBillCounter((n) => n + 1);

      await Promise.all([refreshProducts(), refreshCustomers()]);
    } catch (error) {
      console.error("Sale error:", error);

      const message =
        error instanceof Error
          ? error.message
          : "Something went wrong while completing the sale";

      setStatus({ ok: false, text: message });
    } finally {
      setSaving(false);
    }
  }

  // Simulate QR payment and complete the sale.
  async function simulateQrPayment() {
    if (!qrPayment || qrProcessing) return;

    setQrProcessing(true);
    setStatus(null);

    try {
      // Step 1: Simulate successful payment in development.
      const simulateResponse = await fetch(
        `/api/qr-payments/${qrPayment.id}/simulate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        }
      );

      const simulateData = await simulateResponse.json();

      if (!simulateResponse.ok) {
        throw new Error(
          simulateData.error || "Could not simulate QR payment."
        );
      }

      // Step 2: Complete the payment and create the actual Sale.
      const completeResponse = await fetch(
        `/api/qr-payments/${qrPayment.id}/complete`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        }
      );

      const completeData = await completeResponse.json();

      if (!completeResponse.ok) {
        throw new Error(
          completeData.error || "Payment succeeded but sale could not be completed."
        );
      }

      // Accept either { sale: {...} } or a sale object returned directly.
      const savedSale = completeData.sale ?? completeData;

      if (
        savedSale.receiptNo === undefined ||
        savedSale.receiptNo === null
      ) {
        throw new Error("The server did not return the completed sale details.");
      }

      const newBill: Bill = {
        billNo: `INV-${String(savedSale.receiptNo).padStart(5, "0")}`,

        date: savedSale.createdAt
          ? new Date(savedSale.createdAt).toLocaleString("en-GB")
          : new Date().toLocaleString("en-GB"),

        customer: typedName,

        lines: cart,

        totals: {
          subtotal: savedSale.subtotal ?? totals.subtotal,
          discount: savedSale.discount ?? totals.discount,
          vat: savedSale.vat ?? totals.vat,
          total: savedSale.total ?? qrPayment.total,
        },

        method: "QR",

        tendered: null,

        change: savedSale.change ?? 0,
      };

      setBill(newBill);
      setBillCounter((n) => n + 1);
      setQrPayment(null);

      await Promise.all([refreshProducts(), refreshCustomers()]);
    } catch (error) {
      console.error("QR payment error:", error);

      const message =
        error instanceof Error
          ? error.message
          : "Something went wrong with the QR payment.";

      setStatus({ ok: false, text: message });
    } finally {
      setQrProcessing(false);
    }
  }

  // Start a new sale.
  function startNewSale() {
    setBill(null);
    setQrPayment(null);

    setCart([]);
    setCustomerName("");
    setDiscountValue("");
    setDiscountType("amount");

    setMethod("Cash");
    setTendered("");
    setQuery("");
    setStatus(null);

    setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  }

  return (
    <>
      <div
        ref={rootRef}
        style={{ height }}
        className="flex overflow-hidden bg-[#fcf6f2] print:hidden"
      >
        <ProductGrid
          products={shown}
          query={query}
          onQueryChange={setQuery}
          onEnter={onEnter}
          inputRef={inputRef}
          status={status}
          loading={loading}
          loadError={loadError}
          onAdd={add}
        />

        <CartPanel
          cart={cart}
          totals={totals}
          customers={customers}
          customerName={customerName}
          onCustomerNameChange={setCustomerName}
          matchedCustomer={matchedCustomer}
          discountType={discountType}
          onDiscountTypeChange={setDiscountType}
          discountValue={discountValue}
          onDiscountValueChange={setDiscountValue}
          method={method}
          onMethodChange={changeMethod}
          tendered={tendered}
          onTenderedChange={setTendered}
          paid={paid}
          shortfall={shortfall}
          blockMessage={blockMessage}
          blocked={blocked || Boolean(qrPayment)}
          change={change}
          onChangeQty={changeQty}
          onRemove={remove}
          onComplete={completeSale}
          saving={saving}
          vatPercent={settings.vatRate}
        />
      </div>

      {/* QR payment modal */}
      {qrPayment && !bill && (
        <div className="fixed inset-0 z-100 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-2xl">
            <h2 className="text-2xl font-bold text-gray-900">
              Scan QR to Pay
            </h2>

            <p className="mt-2 text-sm text-gray-500">
              Smart-Mart Test Payment
            </p>

            <div className="mt-5 flex justify-center rounded-xl border bg-white p-4">
              <QRCodeSVG
                value={qrPayment.payload}
                size={240}
                level="H"
                includeMargin
              />
            </div>

            <p className="mt-5 text-sm text-gray-500">
              Exact amount to pay
            </p>

            <p className="text-3xl font-bold text-gray-900">
              Rs. {qrPayment.total.toFixed(2)}
            </p>

            <p className="mt-3 text-xs text-gray-500">
              Reference: {qrPayment.reference}
            </p>

            <p className="mt-2 text-xs text-amber-600">
              This is a development test QR. It cannot receive real bank
              payments.
            </p>

            <button
              type="button"
              onClick={simulateQrPayment}
              disabled={qrProcessing}
              className="mt-6 w-full rounded-xl bg-green-600 px-5 py-3 font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {qrProcessing
                ? "Processing Payment..."
                : "Simulate Successful Payment"}
            </button>

            <button
              type="button"
              onClick={() => setQrPayment(null)}
              disabled={qrProcessing}
              className="mt-3 w-full rounded-xl border border-gray-300 px-5 py-3 font-semibold text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Printed bill */}
      {bill && (
        <BillReceipt
          bill={bill}
          store={settings}
          onNewSale={startNewSale}
        />
      )}
    </>
  );
}