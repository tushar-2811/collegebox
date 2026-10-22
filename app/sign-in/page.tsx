import { SignInClient } from "./sign-in-client";
import { redirectSignedInUser } from "@/lib/auth/redirect-signed-in";

export default async function SignInPage() {
  await redirectSignedInUser();
  return <SignInClient />;
}
