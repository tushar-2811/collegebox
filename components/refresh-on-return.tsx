"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const AWAY_MS = 30_000;

// An installed app on iPhone has no reload button or pull-to-refresh, and phones keep apps in the background for
// hours. When CollegeBox comes back to the screen after more than 30 seconds away (or is restored from the back/
// forward cache), the page's data is fetched again. Only server data refreshes; anything typed on screen stays.
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let hiddenAt = document.visibilityState === "hidden" ? Date.now() : 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) router.refresh();
      hiddenAt = 0;
    };
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) router.refresh(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => { document.removeEventListener("visibilitychange", onVisibility); window.removeEventListener("pageshow", onPageShow); };
  }, [router]);
  return null;
}
