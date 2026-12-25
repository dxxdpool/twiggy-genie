import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/current-user";
import { LoginForm } from "../ui/login-form";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  return (
    <main className="narrow">
      <h1>Log in to Twiggy Genie</h1>
      <LoginForm />
      <p>New here? <Link href="/signup">Create an account</Link></p>
    </main>
  );
}
