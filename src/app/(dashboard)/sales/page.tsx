
import { connection } from "next/server";
import PageHeader from "@/components/PageHeader";
import DataTable from "@/components/DataTable";
import { db } from "@/lib/db";
import { formatInvoiceNo } from "@/app/pos/lib";

const SHOP_TZ = "Asia/Kathmandu";

const columns = ["Receipt", "Date", "Cashier", "Payment", "Total (Rs)"];

const paymentLabels: Record<string, string> = {
  CASH: "Cash",
  CARD: "Card",
  QR: "QR",
  CREDIT: "Credit",
};

const formatDateTime = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: SHOP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(date)
    .replace(",", "");

export default async function Page() {
  await connection();

  const sales = await db.sale.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      receiptNo: true,
      createdAt: true,
      cashierName: true,
      paymentMethod: true,
      total: true,
    },
  });

  const rows: (string | number)[][] = sales.map((sale) => [
    formatInvoiceNo(sale.receiptNo),
    formatDateTime(sale.createdAt),
    sale.cashierName,
    paymentLabels[sale.paymentMethod] ?? sale.paymentMethod,
    sale.total,
  ]);

  return (
    <>
      <PageHeader
        title="Sales"
        subtitle="Every sale made at the counter."
      />

      <div className="bg-white text-black border border-gray-200 rounded-lg overflow-hidden">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-[#6b4455]">
            No sales yet. Completed sales from the counter will show up here.
          </p>
        ) : (
          <div className="max-h-140 overflow-y-auto overflow-x-auto">
            <DataTable columns={columns} rows={rows} />
          </div>
        )}
      </div>
    </>
  );
}
