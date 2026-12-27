import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/current-user";
import { Entry } from "../ui/entry";
import { ProfileForm } from "../ui/profile-form";

export default async function SignUpPage() {
  if (await currentUser()) redirect("/");
  return (
    <Entry title={<>Create your account and <b>tell Genie what you <em>can&apos;t eat</em></b></>}>
      <ProfileForm />
      <p>Already have an account? <Link href="/login">Log in</Link></p>
    </Entry>
  );
}
