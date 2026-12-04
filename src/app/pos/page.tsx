"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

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

export default function PosPage() {
  // Store name, address, VAT rate... saved on the Settings page.
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [status, setStatus] = useState<ScanStatus>(null);

  // Saved customers (suggestions while typing), and the name typed for this sale.
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [discountType, setDiscountType] = useState<DiscountType>("amount");
  const [discountValue, setDiscountValue] = useState("");

  const [method, setMethod] = useState<PayMethod>("Cash");
  const [tendered, setTendered] = useState("");

  const [bill, setBill] = useState<Bill | null>(null);
  const [billCounter, setBillCounter] = useState(1);

  const [saving, setSaving] = useState(false);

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

  // Load the store settings (name, address, VAT rate).
  useEffect(() => {
    let cancelled = false;

    async function loadSettings() {
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });
        if (!res.ok) return;

        const data: StoreSettings = await res.json();
        if (!cancelled) setSettings(data);
      } catch {
        // Keep the defaults if the settings cannot be loaded.
      }
    }

    loadSettings();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load products from the database.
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
        if (!cancelled) setLoading(false);
      }
    }

    loadProducts();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load the saved customers (for the customer picker).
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

  // The typed name, and the saved customer with exactly that name (if there is one).
  const typedName = customerName.trim();
  const nameMatches = typedName
    ? customers.filter((c) => c.name.toLowerCase() === typedName.toLowerCase())
    : [];
  const matchedCustomer = nameMatches.length === 1 ? nameMatches[0] : null;

  // Refresh product stock after a completed sale.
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
    if (bill) return;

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
  }, [bill]);

  // Search products.
  const q = query.trim().toLowerCase();

  const shown = products.filter(
    (p) => p.name.toLowerCase().includes(q) || p.barcode === query.trim()
  );

  // Calculate cart totals with the VAT rate from Settings.
  const totals = useMemo(
    () => calcTotals(cart, discountType, discountValue, settings.vatRate / 100),
    [cart, discountType, discountValue, settings.vatRate]
  );

  // Left blank = nothing typed yet.
  const tenderedNum = tendered === "" ? null : parseFloat(tendered) || 0;

  // What the customer pays now:
  //  - Cash: the cash received (it must be typed)
  //  - Credit (udhar): the part paid now, 0 if nothing
  //  - Card / QR: the full bill
  const paid =
    method === "Cash" || method === "Credit" ? tenderedNum ?? 0 : totals.total;

  // Only a Credit sale can leave part of the bill unpaid (udhar).
  // For Cash, Card and QR there is never any credit.
  const unpaid = round2(Math.max(0, totals.total - paid));
  const shortfall = method === "Credit" ? unpaid : 0;

  // Cash given beyond the bill is change.
  const change =
    method === "Cash" ? Math.max(0, round2(paid - totals.total)) : 0;

  // Why the sale cannot be saved yet (empty when everything is fine).
  let blockMessage = "";
  if (cart.length > 0) {
    if (method === "Cash") {
      // Cash must cover the whole bill. To pay only part now, use Credit.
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

  // Cash also waits until an amount is typed (no message needed, the box is right there).
  const blocked =
    blockMessage !== "" || (method === "Cash" && tenderedNum === null);

  // Switching the payment method clears the typed amount, so a leftover
  // number from Credit does not carry over to Cash.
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

        return c.map((l) => (l.id === p.id ? { ...l, qty: l.qty + 1 } : l));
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

  async function completeSale() {
    if (cart.length === 0 || saving || blocked) {
      return;
    }

    setSaving(true);
    setStatus(null);

    try {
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
                : method === "QR"
                  ? "QR"
                  : "CREDIT",

          discountType,
          discountValue,
          customerName: typedName,

          // What is paid now. Less than the total puts the rest on credit (udhar).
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

        // Use the amounts the server saved, so the bill always matches
        // the database. Fall back to the on-screen totals if missing.
        totals: {
          subtotal: savedSale.subtotal ?? totals.subtotal,
          discount: savedSale.discount ?? totals.discount,
          vat: savedSale.vat ?? totals.vat,
          total: savedSale.total ?? totals.total,
        },

        // A bill with nothing paid at all is shown as a credit (udhar) sale.
        method: savedSale.paymentMethod === "CREDIT" ? "Credit" : method,

        tendered: method === "Cash" || method === "Credit" ? paid : null,

        change: savedSale.change,

        // The unpaid part, and what the customer owes in total now.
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

  function startNewSale() {
    setBill(null);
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
          blocked={blocked}
          change={change}
          onChangeQty={changeQty}
          onRemove={remove}
          onComplete={completeSale}
          saving={saving}
          vatPercent={settings.vatRate}
        />
      </div>

      {bill && (
        <BillReceipt bill={bill} store={settings} onNewSale={startNewSale} />
      )}
    </>
  );
}