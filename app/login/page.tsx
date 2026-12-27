import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/current-user";
import { LoginForm } from "../ui/login-form";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  return (
    <>
      <div className="bar"><span className="brand">Twiggy Genie</span></div>
      <main className="page">
        <h1>Log in to Twiggy Genie</h1>
        <LoginForm />
        <p>New here? <Link href="/signup">Create an account</Link></p>
      </main>
    </>
  );
}
