import type { Metadata } from "next";
import Link from "next/link";
import styles from "./testing.module.css";

export const metadata: Metadata = { title: "Credit cards" };

export default function TestingPage() {
  return (
    <main className={styles.page}>
      <div className={styles.screen}>
        <div className={styles.statusBar}>
          <span className={styles.time}>9:41</span>
          <div className={styles.statusIcons} aria-hidden="true">
            <svg viewBox="0 0 20 14" className={styles.signal}>
              <path d="M1 13V9.5h3V13H1Zm5 0V6.5h3V13H6Zm5 0V3.5h3V13h-3Zm5 0V1h3v12h-3Z" fill="currentColor" />
            </svg>
            <svg viewBox="0 0 18 14" className={styles.wifi}>
              <path d="M1 4.5a12.1 12.1 0 0 1 16 0M4 7.5a7.6 7.6 0 0 1 10 0M7.2 10.5a2.8 2.8 0 0 1 3.6 0M9 13h.01" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <svg viewBox="0 0 28 14" className={styles.battery}>
              <rect x="1" y="1" width="23" height="12" rx="3.5" fill="none" stroke="currentColor" strokeOpacity=".35" />
              <rect x="3" y="3" width="19" height="8" rx="2" fill="currentColor" />
              <path d="M26 5v4" stroke="currentColor" strokeOpacity=".45" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        <header className={styles.topBar}>
          <Link className={styles.back} href="/student/credit" aria-label="Back">
            <svg viewBox="0 0 12 22" aria-hidden="true">
              <path d="m10 1-9 10 9 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          <h1>Credit cards</h1>
          <span className={styles.headerSpacer} aria-hidden="true" />
        </header>

        <section className={styles.content} aria-labelledby="empty-title">
          <div className={styles.emptyState}>
            <div className={styles.illustration}>
              <svg viewBox="0 0 200 200" role="img" aria-labelledby="card-art-title">
                <title id="card-art-title">Orange payment card</title>
                <path d="m21 127 31 21 126-8-17 16-125 4-20-17Z" fill="#fff6ea" />
                <g transform="rotate(-5 107 105)">
                  <rect x="26" y="47" width="164" height="119" rx="13" fill="#f46803" />
                  <rect x="32" y="45" width="158" height="114" rx="12" fill="url(#card-fill)" stroke="#ff9d28" strokeWidth="1.2" />
                  <rect x="37" y="50" width="148" height="104" rx="9" fill="url(#card-shine)" opacity=".5" />
                  <rect x="47" y="80" width="27" height="26" rx="4" fill="#ff9d28" />
                  <path d="M60.5 80v26M47 93h27M51 84h18v18H51z" fill="none" stroke="#f46803" strokeWidth="1.2" />
                  <path d="M101 66h38c-1 7-6 11-14 12 8 4 12 11 12 20 0 12-8 19-20 19h-4l24 23h-17l-26-27v-9h20c7 0 10-3 11-8h-30l3-8h26c-2-4-6-6-12-6H98Z" fill="#f46803" />
                  <rect x="151" y="61" width="22" height="10" rx="3" fill="#ff9d28" />
                  <rect x="47" y="133" width="31" height="8" rx="2" fill="#ff9d28" />
                  <rect x="84" y="133" width="25" height="8" rx="2" fill="#ff9d28" />
                </g>
                <defs>
                  <linearGradient id="card-fill" x1="60" y1="46" x2="165" y2="160" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#fffaf1" />
                    <stop offset="1" stopColor="#ffe4c2" />
                  </linearGradient>
                  <linearGradient id="card-shine" x1="55" y1="56" x2="159" y2="153" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#fff" />
                    <stop offset="1" stopColor="#ffcf96" />
                  </linearGradient>
                </defs>
              </svg>
            </div>

            <div className={styles.message}>
              <h2 id="empty-title">No cards added</h2>
              <p>Allow SMS permission to fetch cards or add cards manually</p>
            </div>

            <div className={styles.actions}>
              <button className={styles.primaryButton} type="button">Allow SMS access</button>
              <button className={styles.secondaryButton} type="button">Add card manually</button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
