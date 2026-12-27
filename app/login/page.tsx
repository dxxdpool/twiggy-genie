import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/current-user";
import { Entry } from "../ui/entry";
import { LoginForm } from "../ui/login-form";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  return (
    <Entry title={<>Welcome back. <b>Log in to <em>order</em></b></>}>
      <LoginForm />
      <p>New here? <Link href="/signup">Create an account</Link></p>
    </Entry>
  );
}
