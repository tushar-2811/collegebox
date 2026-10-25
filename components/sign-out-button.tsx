"use client";

import { LoaderCircle, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSignOut } from "@/lib/auth/use-sign-out";

export function SignOutButton() {
  const { signOut, signingOut, error } = useSignOut();
  return <>{error ? <p role="alert" className="form-error">{error}</p> : null}<Button variant="secondary" disabled={signingOut} onClick={() => void signOut()}>{signingOut ? <LoaderCircle className="spin" size={17} /> : <LogOut size={17} />} {signingOut ? "Signing out…" : "Use another Google account"}</Button></>;
}
