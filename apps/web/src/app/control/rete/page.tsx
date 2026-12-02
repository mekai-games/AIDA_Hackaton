import { redirect } from "next/navigation";

/** Vecchio indirizzo: volontari e casi affidati ora stanno in Casi. */
export default function Vecchio() {
  redirect("/control/persone");
}
