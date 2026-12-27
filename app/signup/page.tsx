import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/current-user";
import { ProfileForm } from "../ui/profile-form";

export default async function SignUpPage() {
  if (await currentUser()) redirect("/");
  return (
    <>
      <div className="bar"><span className="brand">Twiggy Genie</span></div>
      <main className="page">
        <h1>Create your account</h1>
        <p>We use your diet and allergies to hide food you can&apos;t eat.</p>
        <ProfileForm />
        <p>Already have an account? <Link href="/login">Log in</Link></p>
      </main>
    </>
  );
}
