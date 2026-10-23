import { ProductShell } from "@/components/product-shell";
import type { UserRole } from "@/lib/domain/types";

type Variant = "dashboard" | "list" | "form" | "table";

function Line({ width, tall = false }: { width: string; tall?: boolean }) {
  return <span className={tall ? "skeleton skeleton-heading" : "skeleton skeleton-line"} style={{ width }} />;
}

function Rows({ count }: { count: number }) {
  return (
    <div className="surface-body skeleton-rows">
      {Array.from({ length: count }, (_, index) => (
        <div className="skeleton-row" key={index}>
          <div><Line width={`${55 - (index % 3) * 10}%`} /><Line width={`${35 - (index % 2) * 8}%`} /></div>
          <span className="skeleton skeleton-chip" />
        </div>
      ))}
    </div>
  );
}

// Route-level loading UI: the real sidebar and navigation stay in place while the page content loads.
export function PageSkeleton({ role, variant = "list" }: { role: UserRole; variant?: Variant }) {
  return (
    <ProductShell role={role} context={null} user={null}>
      <div className="page-skeleton" role="status" aria-live="polite" aria-busy="true">
        <span className="visually-hidden">Loading…</span>
        <div className="page-heading">
          <div className="skeleton-heading-group">
            <Line width="120px" />
            <Line width="min(420px, 80%)" tall />
            <Line width="min(520px, 90%)" />
          </div>
        </div>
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
    </ProductShell>
  );
}
