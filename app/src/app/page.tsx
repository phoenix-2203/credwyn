import { redirect } from "next/navigation";

// The landing page and judge mode come in P6; until then the app opens on the passport.
export default function Home() {
  redirect("/passport");
}
