import type { Metadata } from "next";
import { LinkPage } from "@/components/public/LinkPage";

export const metadata: Metadata = { title: "Il suo appuntamento", robots: { index: false } };

export default async function ConfirmLink(props: PageProps<"/c/[code]">) {
  const { code } = await props.params;
  return <LinkPage code={code} kind="invitee" />;
}
