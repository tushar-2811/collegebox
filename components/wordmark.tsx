import Link from "next/link";
import { cn } from "@/lib/utils";

export function Wordmark({ className }: { className?: string }) {
  return (
    <Link className={cn("wordmark", className)} href="/" aria-label="CollegeBox home">
      CollegeBox<span className="wordmark-dot">.</span>
    </Link>
  );
}
