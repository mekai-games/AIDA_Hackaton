import { redirect } from "next/navigation";

/** Vecchio indirizzo: ogni campagna ora ha la sua agenda. */
export default function Vecchio() {
  redirect("/control/campagne");
}
