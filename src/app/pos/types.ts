// A product as the POS needs it (loaded from /api/products).
export type Product = {
  id: string;
  barcode: string;
  name: string;
  price: number;
  stock: number;
};
export type CartLine = Product & { qty: number };

export type PayMethod = "Cash" | "Card" | "QR" | "Credit";
export type DiscountType = "amount" | "percent";

export type Totals = {
  subtotal: number;
  discount: number;
  vat: number;
  total: number;
};

export type Bill = {
  billNo: string;
  date: string;
  customer: string;
  lines: CartLine[];
  totals: Totals;
  method: PayMethod;
  tendered: number | null;
  change: number;
  creditAmount?: number; // the unpaid part of the bill, put on the customer's credit (udhar)
  customerBalance?: number; // what the customer owes in total after this sale
};

// A saved customer, offered in the customer picker.
export type CustomerOption = {
  id: string;
  name: string;
  phone: string | null;
  balance: number; // credit (udhar) owed now
};

export type ScanStatus = { ok: boolean; text: string } | null;