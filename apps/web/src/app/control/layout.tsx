import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Shell } from "@/components/control/Shell";
import { currentUser } from "@/server/auth";

export const metadata: Metadata = { title: "Control Center", robots: { index: false } };

export default async function ControlLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/accesso");
  if (!["institutional_operator", "association_operator", "administrator"].includes(user.role)) redirect("/accesso");
  return <Shell user={{ name: user.displayName, role: user.role, email: user.email }}>{children}</Shell>;
}
