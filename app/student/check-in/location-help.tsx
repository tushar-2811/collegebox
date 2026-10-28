"use client";

import { useSyncExternalStore } from "react";

// Step-by-step help when a check-in can't get the phone's location. "blocked" means the browser or phone refused
// permission; "weak" means permission was given but no usable reading arrived in time.
export type LocationIssue = "blocked" | "weak";

function platform() {
  const agent = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS/.test(agent) ? "ios-chrome" : "ios-safari";
  if (/Android/.test(agent)) return "android";
  return "desktop";
}

const blockedSteps: Record<ReturnType<typeof platform>, { title: string; steps: string[] }> = {
  "ios-safari": {
    title: "Allow location in Safari on iPhone",
    steps: [
      "Open the Settings app, tap Privacy & Security, then Location Services, and make sure it is on.",
      "In the same list, tap Safari Websites and choose While Using the App.",
      "Back in Safari, tap aA in the address bar, then Website Settings, and set Location to Allow.",
      "Return here and tap Try location again.",
    ],
  },
  "ios-chrome": {
    title: "Allow location in Chrome on iPhone",
    steps: [
      "Open the Settings app, tap Privacy & Security, then Location Services, and make sure it is on.",
      "Scroll to Chrome and choose While Using the App, with Precise Location on.",
      "Return to Chrome, reload this page and tap Try location again.",
    ],
  },
  android: {
    title: "Allow location in Chrome on Android",
    steps: [
      "Swipe down from the top of the screen and make sure Location is on.",
      "In Chrome, tap the icon to the left of the web address, then Permissions, and set Location to Allow.",
      "If you are asked about precise location, choose Precise.",
      "Tap Try location again.",
    ],
  },
  desktop: {
    title: "Allow location in your browser",
    steps: [
      "Click the icon to the left of the web address and set Location to Allow.",
      "Check that location is on in your computer's privacy settings.",
      "Tap Try location again. Laptops are often imprecise, so a phone works best.",
    ],
  },
};

const weakSteps = [
  "Make sure Location (and Precise Location, if your phone offers it) is on.",
  "Turn on Wi-Fi, even without connecting; it helps the phone find itself indoors.",
  "Move closer to a window or doorway for a few seconds.",
  "Tap Try location again. If it still fails, submit for teacher review.",
];

const noSubscription = () => () => undefined;

export function LocationHelp({ issue }: { issue: LocationIssue }) {
  // The phone type is only known in the browser; the server renders the general steps.
  const device = useSyncExternalStore(noSubscription, platform, () => "desktop" as const);
  const help = issue === "blocked" ? blockedSteps[device] : { title: "Get a better location reading", steps: weakSteps };
  return (
    <div className="location-help">
      <h3>{help.title}</h3>
      <ol>{help.steps.map((step) => <li key={step}>{step}</li>)}</ol>
    </div>
  );
}
