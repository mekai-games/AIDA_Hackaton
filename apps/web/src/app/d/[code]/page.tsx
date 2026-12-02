import type { Metadata } from "next";
import { LinkPage } from "@/components/public/LinkPage";

export const metadata: Metadata = { title: "Appuntamento della persona che aiuta", robots: { index: false } };

export default async function DelegateLink(props: PageProps<"/d/[code]">) {
  const { code } = await props.params;
  return <LinkPage code={code} kind="delegate" />;
}
