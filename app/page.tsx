import { redirect } from "next/navigation";
import { currentUser } from "@/lib/current-user";
import { Chat } from "./ui/chat";
import { Header } from "./ui/header";

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <>
      <Header />
      <main className="wide">
        <h1>What would you like to eat?</h1>
        <p className="muted">Delivering to {user.address}, {user.city}.</p>
        <Chat />
      </main>
    </>
  );
}
