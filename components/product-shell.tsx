"use client";

import {
  BarChart3,
  Building2,
  BookOpen,
  CalendarCheck,
  CalendarCheck2,
  FileBarChart,
  History,
  Home,
  Inbox,
  LoaderCircle,
  LogOut,
  Play,
  ScanLine,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { UserRole } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { Wordmark } from "@/components/wordmark";
import { useSignOut } from "@/lib/auth/use-sign-out";
import { InstallPrompt } from "@/components/install-prompt";
import { DeviceReporter } from "@/components/device-reporter";
import { OngoingSessionBar } from "@/components/ongoing-session-bar";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { FirstRunSetup } from "@/components/first-run-setup";

type NavItem = {
  label: string;
  href: string;
  icon: typeof Home;
  mobilePrimary?: boolean;
  mobileLabel?: string;
  showsPendingRequests?: boolean;
};

const navigation: Record<UserRole, NavItem[]> = {
  student: [
    { label: "Home", href: "/student", icon: Home },
    { label: "Mark attendance", mobileLabel: "Check in", href: "/student/check-in", icon: ScanLine, mobilePrimary: true },
    { label: "History", href: "/student/history", icon: History },
    { label: "Regularize", href: "/student/regularize", icon: CalendarCheck2 },
    { label: "Profile", href: "/student/profile", icon: UserRound },
  ],
  teacher: [
    { label: "Home", href: "/teacher", icon: Home },
    { label: "Start attendance", mobileLabel: "Start", href: "/teacher/start", icon: Play, mobilePrimary: true },
    { label: "Sessions", href: "/teacher/sessions", icon: CalendarCheck },
    { label: "Requests", href: "/teacher/requests", icon: Inbox, showsPendingRequests: true },
    { label: "Reports", href: "/teacher/reports", icon: FileBarChart },
  ],
  admin: [
    { label: "Home", href: "/admin", icon: Home },
    { label: "People", href: "/admin/people", icon: Users },
    { label: "Academics", href: "/admin/academics", icon: BookOpen, mobilePrimary: true },
    { label: "Reports", href: "/reports?role=admin", icon: BarChart3 },
  ],
};

function NavLink({ item, mobile = false, pending = 0 }: { item: NavItem; mobile?: boolean; pending?: number }) {
  const pathname = usePathname();
  const isActive =
    pathname === item.href.split("?")[0] ||
    (item.href !== "/student" && item.href !== "/teacher" && item.href !== "/admin" && pathname.startsWith(item.href.split("?")[0]));
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      className={cn(
        mobile ? "mobile-nav-item" : "nav-item",
        isActive && "active",
        mobile && item.mobilePrimary && "primary-mobile-action",
      )}
    >
      <span className="nav-icon">
        <Icon aria-hidden="true" size={mobile ? 20 : 19} strokeWidth={2} />
        {item.showsPendingRequests && pending > 0 ? <span className="nav-badge" aria-hidden="true">{pending > 99 ? "99+" : pending}</span> : null}
      </span>
      <span>{mobile ? item.mobileLabel ?? item.label : item.label}</span>
      <NavPendingHint />
      {item.showsPendingRequests && pending > 0 ? <span className="visually-hidden">, {pending} pending</span> : null}
    </Link>
  );
}

// Shows a thin progress line on the tapped nav item while its page is still loading.
function NavPendingHint() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={cn("nav-pending", pending && "is-pending")} />;
}

function usePendingRequests(role: UserRole) {
  const pathname = usePathname();
  const [pending, setPending] = useState(0);
  useEffect(() => {
    if (role !== "teacher") return;
    let active = true;
    fetch("/api/v1/regularization-requests", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { pending?: number } | null) => { if (active && typeof body?.pending === "number") setPending(body.pending); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [role, pathname]);
  return pending;
}

export function ProductShell({
  role,
  context,
  user,
  children,
}: {
  role: UserRole;
  context: string | null;
  // null while a route is loading: the shell renders placeholders instead of the profile.
  user: { name: string; detail: string; initials: string } | null;
  children: ReactNode;
}) {
  const pending = usePendingRequests(role);
  const { signOut, signingOut, error: signOutError } = useSignOut();

  return (
    <div className={cn("product-layout", signingOut && "is-signing-out")} aria-busy={signingOut || undefined}>
      {signingOut || signOutError ? (
        <div className={cn("sign-out-toast", signOutError && "error")} role={signOutError ? "alert" : "status"}>
          {signOutError ? signOutError : <><LoaderCircle aria-hidden="true" className="spin" size={16} /> Signing out…</>}
        </div>
      ) : null}
      <aside className="product-sidebar">
        <Wordmark />
        <nav className="nav-list" aria-label={`${role} navigation`}>
          {navigation[role].map((item) => (
            <NavLink key={item.href} item={item} pending={pending} />
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="profile-summary">
            <Link className="profile-identity" href={`/${role}/profile`}>
              <span className={cn("avatar", !user && "skeleton")}>{user?.initials}</span>
              <span className="profile-copy">
                {user ? <><strong>{user.name}</strong><span>{user.detail}</span></> : <><span className="skeleton skeleton-line" style={{ width: 110 }} /><span className="skeleton skeleton-line short" style={{ width: 80 }} /></>}
              </span>
            </Link>
            <button className="button button-secondary sidebar-signout" onClick={() => void signOut()} disabled={signingOut}>
              {signingOut ? <LoaderCircle aria-hidden="true" className="spin" size={17} /> : <LogOut aria-hidden="true" size={17} />}
              <span>{signingOut ? "Signing out…" : "Sign out"}</span>
            </button>
          </div>
        </div>
      </aside>

      <main className="product-main">
        <header className="mobile-topbar">
          <Wordmark />
          <div className="mobile-topbar-actions">
            <Link className="button button-ghost button-icon" href="/get-started" aria-label="Account and colleges" title="Account and colleges"><Building2 aria-hidden="true" size={20} /></Link>
            <Link className="button button-ghost button-icon" href={`/${role}/profile`} aria-label="Open profile">
              <UserRound aria-hidden="true" size={21} />
            </Link>
            <button className="button button-ghost button-icon" onClick={() => void signOut()} aria-label={signingOut ? "Signing out" : "Sign out"} disabled={signingOut}>
              {signingOut ? <LoaderCircle aria-hidden="true" className="spin" size={20} /> : <LogOut aria-hidden="true" size={20} />}
            </button>
          </div>
        </header>

        <header className="product-topbar">
          {context === null ? <span className="skeleton skeleton-line" style={{ width: 180 }} /> : <span className="context">{context}</span>}
          <div className="product-topbar-actions">
            <Link className="button button-ghost button-icon" href="/get-started" aria-label="Account and colleges" title="Account and colleges"><Building2 aria-hidden="true" size={20} /></Link>
            <Link className="button button-ghost button-icon" href="/docs" aria-label="Privacy and product information">
              <ShieldCheck aria-hidden="true" size={20} />
            </Link>
            <Link className="button button-ghost button-icon" href={`/${role}/settings`} aria-label="Settings">
              <Settings aria-hidden="true" size={20} />
            </Link>
          </div>
        </header>

        <div className="product-content">{role === "teacher" && user ? <OngoingSessionBar /> : null}{children}</div>
        <InstallPrompt />
        {user ? <><DeviceReporter role={role} /><RefreshOnReturn />{role !== "admin" ? <FirstRunSetup role={role} /> : null}</> : null}
      </main>

      <nav className="mobile-bottom-nav" aria-label={`${role} mobile navigation`}>
        {navigation[role].map((item) => (
          <NavLink key={item.href} item={item} mobile pending={pending} />
        ))}
      </nav>
    </div>
  );
}
