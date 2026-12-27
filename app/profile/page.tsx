import { redirect } from "next/navigation";
import { currentUser } from "@/lib/current-user";
import { Header } from "../ui/header";
import { ProfileForm } from "../ui/profile-form";

export default async function ProfilePage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { address, city, diet, allergens, budget } = user;
  return (
    <>
      <Header />
      <main className="page">
        <h1>Your <b>profile</b></h1>
        <ProfileForm profile={{ address, city, diet, allergens, budget }} />
      </main>
    </>
  );
}
