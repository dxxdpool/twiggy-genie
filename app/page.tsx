import { redirect } from "next/navigation";
import { currentUser } from "@/lib/current-user";
import { Header } from "./ui/header";

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <>
      <Header />
      <main>
        <h1>What would you like to eat?</h1>
        <p>Delivering to {user.address}, {user.city}. The chat with Genie will be here.</p>
      </main>
    </>
  );
}
