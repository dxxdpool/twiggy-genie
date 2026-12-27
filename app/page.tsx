import { redirect } from "next/navigation";
import { currentUser } from "@/lib/current-user";
import { Chat } from "./ui/chat";
import { Header } from "./ui/header";

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <div className="app">
      <Header deliverTo={user.address.includes(user.city) ? user.address : `${user.address}, ${user.city}`} />
      <Chat diet={user.diet} allergens={user.allergens} />
    </div>
  );
}
