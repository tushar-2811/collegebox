import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, IBM_Plex_Mono, Inter } from "next/font/google";
import "./globals.css";
import { ConfirmProvider } from "@/components/confirm-dialog";
import { ToastProvider } from "@/components/toast";
import { ErrorReporter } from "@/components/error-reporter";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-interface",
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  weight: ["600", "700", "800"],
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: {
    default: "CollegeBox — Attendance without the roll call",
    template: "%s · CollegeBox",
  },
  description:
    "Fast, transparent, location-assisted attendance for colleges, teachers, and students.",
  // Opened from the Home Screen, CollegeBox runs full screen like an app.
  appleWebApp: { capable: true, title: "CollegeBox", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#162033" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        className={`${inter.variable} ${barlowCondensed.variable} ${ibmPlexMono.variable}`}
      >
        <ToastProvider><ConfirmProvider>{children}</ConfirmProvider></ToastProvider>
        <ErrorReporter />
      </body>
    </html>
  );
}
