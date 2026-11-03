"use client";

// Sends one funnel step to CollegeBox (never to a third party). First-time steps are sent once per phone; refusals
// and failures each time. Fire and forget: a lost event never affects the person.
const SENT_KEY = "collegebox-funnel-sent";
const ONCE = new Set(["setup_shown", "setup_done", "location_allowed", "notifications_allowed", "install_prompt_shown", "install_accepted", "invite_opened"]);

export type TrackEvent = "setup_shown" | "setup_done" | "setup_skipped" | "location_allowed" | "location_denied" | "notifications_allowed" | "notifications_denied" | "install_prompt_shown" | "install_accepted" | "install_dismissed" | "check_in_failed";

function alreadySent(key: string) {
  try {
    const sent = new Set<string>(JSON.parse(window.localStorage.getItem(SENT_KEY) ?? "[]"));
    if (sent.has(key)) return true;
    sent.add(key);
    window.localStorage.setItem(SENT_KEY, JSON.stringify([...sent]));
  } catch { /* private mode: may send again, the server keeps the first time */ }
  return false;
}

function send(body: Record<string, string>) {
  void fetch("/api/v1/funnel-events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => undefined);
}

export function track(event: TrackEvent, reason?: "location_blocked" | "location_weak" | "offline_class_closed") {
  if (ONCE.has(event) && alreadySent(event)) return;
  send(reason ? { event, reason } : { event });
}

// Opening an invitation link, before the person has an account.
export function trackInviteOpened(token: string) {
  if (alreadySent(`invite_opened:${token.slice(0, 8)}`)) return;
  send({ event: "invite_opened", token });
}
