import { redirect } from "next/navigation";

/** Vecchio indirizzo: la sezione ora si chiama diversamente. */
export default async function Vecchio(props: { searchParams: Promise<Record<string, string>> }) {
  const sp = new URLSearchParams(await props.searchParams).toString();
  redirect(`/control/dal-vivo${sp ? `?${sp}` : ""}`);
}
