import { redirect } from "next/navigation";

/** Old credits URL; billing is the plan page now. */
export default function CreditsRedirect() {
  redirect("/app/settings/billing");
}
