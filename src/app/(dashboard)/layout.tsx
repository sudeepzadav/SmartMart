
import { redirect } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import { getSession } from "@/lib/session";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-screen bg-white text-black">
      <Sidebar role={session.role} />

      <main className="min-w-0 flex-1 overflow-x-auto p-8">
        {children}
      </main>
    </div>
  );
}
