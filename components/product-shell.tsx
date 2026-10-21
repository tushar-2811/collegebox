"use client";

import {
  BarChart3,
  Building2,
  BookOpen,
  CalendarCheck,
  FileBarChart,
  History,
  Home,
  LogOut,
  Play,
  ScanLine,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { UserRole } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { Wordmark } from "@/components/wordmark";
import { clearFirebaseIdentity } from "@/lib/firebase/client";

type NavItem = {
  label: string;
  href: string;
  icon: typeof Home;
  mobilePrimary?: boolean;
};

const navigation: Record<UserRole, NavItem[]> = {
  student: [
    { label: "Home", href: "/student", icon: Home },
    { label: "Mark attendance", href: "/student/check-in", icon: ScanLine, mobilePrimary: true },
    { label: "History", href: "/student/history", icon: History },
    { label: "Profile", href: "/student/profile", icon: UserRound },
  ],
  teacher: [
    { label: "Home", href: "/teacher", icon: Home },
    { label: "Start attendance", href: "/teacher/start", icon: Play, mobilePrimary: true },
    { label: "Sessions", href: "/teacher/sessions", icon: CalendarCheck },
    { label: "Reports", href: "/reports?role=teacher", icon: FileBarChart },
  ],
  admin: [
    { label: "Home", href: "/admin", icon: Home },
    { label: "People", href: "/admin/people", icon: Users },
    { label: "Academics", href: "/admin/academics", icon: BookOpen, mobilePrimary: true },
    { label: "Reports", href: "/reports?role=admin", icon: BarChart3 },
  ],
};

function NavLink({ item, mobile = false }: { item: NavItem; mobile?: boolean }) {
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
      <Icon aria-hidden="true" size={mobile ? 20 : 19} strokeWidth={2} />
      <span>{item.label}</span>
    </Link>
  );
}

export function ProductShell({
  role,
  context,
  user,
  children,
}: {
  role: UserRole;
  context: string;
  user: { name: string; detail: string; initials: string };
  children: ReactNode;
}) {
  const router = useRouter();

  async function signOut() {
    const response = await fetch("/api/v1/auth/session", { method: "DELETE" });
    if (!response.ok) return;
    await clearFirebaseIdentity();
    router.replace("/sign-in");
    router.refresh();
  }

  return (
    <div className="product-layout">
      <aside className="product-sidebar">
        <Wordmark />
        <nav className="nav-list" aria-label={`${role} navigation`}>
          {navigation[role].map((item) => (
            <NavLink key={item.href} item={item} />
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="profile-summary">
            <Link className="profile-identity" href={`/${role}/profile`}>
              <span className="avatar">{user.initials}</span>
              <span className="profile-copy">
                <strong>{user.name}</strong>
                <span>{user.detail}</span>
              </span>
            </Link>
            <button className="button button-secondary sidebar-signout" onClick={signOut}>
              <LogOut aria-hidden="true" size={17} />
              <span>Sign out</span>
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
            <button className="button button-ghost button-icon" onClick={signOut} aria-label="Sign out">
              <LogOut aria-hidden="true" size={20} />
            </button>
          </div>
        </header>

        <header className="product-topbar">
          <span className="context">{context}</span>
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

        <div className="product-content">{children}</div>
      </main>

      <nav className="mobile-bottom-nav" aria-label={`${role} mobile navigation`}>
        {navigation[role].map((item) => (
          <NavLink key={item.href} item={item} mobile />
        ))}
      </nav>
    </div>
  );
}
