import { ProductShell } from "@/components/product-shell";
import type { UserRole } from "@/lib/domain/types";

// "student", "cards" and "session" mirror those pages' real layouts so nothing jumps when the content arrives.
type Variant = "dashboard" | "student" | "list" | "cards" | "form" | "table" | "session";

function Line({ width, tall = false }: { width: string; tall?: boolean }) {
  return <span className={tall ? "skeleton skeleton-heading" : "skeleton skeleton-line"} style={{ width }} />;
}

function Rows({ count, avatars = false }: { count: number; avatars?: boolean }) {
  return (
    <div className="surface-body skeleton-rows">
      {Array.from({ length: count }, (_, index) => (
        <div className="skeleton-row" key={index}>
          {avatars ? <span className="skeleton skeleton-avatar" /> : null}
          <div><Line width={`${55 - (index % 3) * 10}%`} /><Line width={`${35 - (index % 2) * 8}%`} /></div>
          <span className="skeleton skeleton-chip" />
        </div>
      ))}
    </div>
  );
}

function Heading() {
  return (
    <div className="page-heading">
      <div className="skeleton-heading-group">
        <Line width="120px" />
        <Line width="min(420px, 80%)" tall />
        <Line width="min(520px, 90%)" />
      </div>
    </div>
  );
}

// The page body only, for client pages that load their own data inside an existing shell.
export function SkeletonContent({ variant = "list" }: { variant?: Variant }) {
  return (
    <div className="page-skeleton" role="status" aria-live="polite" aria-busy="true">
      <span className="visually-hidden">Loading…</span>
      <Heading />
      {variant === "dashboard" ? (
        <>
          <section className="metric-grid" aria-hidden="true">
            {Array.from({ length: 4 }, (_, index) => <div className="metric-card skeleton-card" key={index}><Line width="50%" /><Line width="40%" tall /><Line width="70%" /></div>)}
          </section>
          <div className="dashboard-grid" aria-hidden="true">
            <section className="surface"><div className="surface-header"><Line width="160px" /></div><Rows count={4} /></section>
            <section className="surface"><div className="surface-header"><Line width="140px" /></div><Rows count={4} /></section>
          </div>
        </>
      ) : variant === "student" ? (
        <>
          <section className="goal-card" aria-hidden="true">
            <div className="goal-main">
              <span className="skeleton skeleton-ring" />
              <div className="goal-copy skeleton-grow"><Line width="40%" /><Line width="75%" tall /><Line width="85%" /></div>
            </div>
          </section>
          <div className="dashboard-grid" aria-hidden="true">
            <section className="surface"><div className="surface-header"><Line width="160px" /></div><Rows count={4} /></section>
            <section className="surface"><div className="surface-header"><Line width="140px" /></div><Rows count={4} /></section>
          </div>
        </>
      ) : variant === "session" ? (
        <>
          <section className="surface skeleton-banner" aria-hidden="true">
            <span className="skeleton skeleton-qr" />
            <div className="skeleton-grow"><Line width="90px" /><Line width="180px" tall /><Line width="70%" /></div>
          </section>
          <section className="metric-grid compact-metrics" aria-hidden="true">
            {Array.from({ length: 3 }, (_, index) => <div className="metric-card skeleton-card" key={index}><Line width="60%" /><Line width="35%" tall /></div>)}
          </section>
          <section className="surface" aria-hidden="true"><div className="surface-header"><Line width="180px" /></div><Rows count={6} avatars /></section>
        </>
      ) : variant === "cards" ? (
        <section className="surface" aria-hidden="true">
          <div className="surface-header"><Line width="170px" /></div>
          <div className="surface-body request-list">
            {Array.from({ length: 3 }, (_, index) => (
              <div className="request-card" key={index}>
                <div><Line width="45%" /><Line width="70%" /></div>
                <Line width="90%" />
                <div className="skeleton-actions"><span className="skeleton skeleton-button" /><span className="skeleton skeleton-button" /></div>
              </div>
            ))}
          </div>
        </section>
      ) : variant === "form" ? (
        <section className="surface" aria-hidden="true">
          <div className="surface-body skeleton-form">
            {Array.from({ length: 4 }, (_, index) => <div key={index}><Line width="90px" /><span className="skeleton skeleton-input" /></div>)}
            <span className="skeleton skeleton-button" />
          </div>
        </section>
      ) : (
        <section className="surface" aria-hidden="true">
          <div className="surface-header"><Line width="150px" /></div>
          <Rows count={variant === "table" ? 8 : 6} />
        </section>
      )}
    </div>
  );
}

// Route-level loading UI: the real sidebar and navigation stay in place while the page content loads.
export function PageSkeleton({ role, variant = "list" }: { role: UserRole; variant?: Variant }) {
  return (
    <ProductShell role={role} context={null} user={null}>
      <SkeletonContent variant={variant} />
    </ProductShell>
  );
}
