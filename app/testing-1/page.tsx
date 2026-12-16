import type { Metadata } from "next";
import styles from "./testing-1.module.css";

export const metadata: Metadata = { title: "Personal loan" };

export default function TestingOnePage() {
  return (
    <main className={styles.page}>
      <div className={styles.screen}>
        <div className={styles.statusBar} aria-label="9:41">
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

        <header className={styles.topBar} aria-label="Mint Money">
          <span className={styles.logo}><span>mint</span> money</span>
        </header>

        <div className={styles.content}>
          <section className={styles.intro} aria-labelledby="loan-title">
            <div className={styles.scoreBadge}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="m6.5 10 2.2 2.2 4.8-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>Your credit score is Good</span>
            </div>
            <div className={styles.introCopy}>
              <h1 id="loan-title">Unlock possibilities with Personal Loan</h1>
              <p>Apply for loan in few steps</p>
            </div>
          </section>

          <section className={styles.loanCard} aria-labelledby="loan-amount">
            <div className={styles.cardHeading}>
              <h2 id="loan-amount">Get instant loan up to</h2>
              <p>₹5Lakh</p>
            </div>
            <LoanIllustration />
            <ul className={styles.benefits}>
              <li><span>Digital</span><strong>100%</strong></li>
              <li><strong>Flexible</strong><span>EMI tenure</span></li>
              <li><strong>Not required</strong><span>Collateral</span></li>
            </ul>
          </section>

          <div className={styles.actions}>
            <button className={styles.primaryButton} type="button">Apply Loan</button>
            <button className={styles.secondaryButton} type="button">I’ll do it later</button>
          </div>
        </div>
      </div>
    </main>
  );
}

function LoanIllustration() {
  return (
    <svg className={styles.illustration} viewBox="0 0 180 130" aria-hidden="true">
      <rect x="17" y="15" width="146" height="104" rx="26" fill="#FFFCF9" />
      <g transform="rotate(-7 62 84)">
        <path d="m29 83 42-16 39 17-42 18Z" fill="#f7d7aa" />
        <path d="m29 83 39 18v12L29 95Z" fill="#e8b678" />
        <path d="m68 101 42-17v12l-42 17Z" fill="#f0c58e" />
        <path d="m37 82 33-13 29 13-33 13Z" fill="#fff0d7" />
        <path d="m65 80 10-4 12 6-10 4Z" fill="#f58a10" />
        <path d="m73 78 2 9m-6-6 11-4" fill="none" stroke="#fff7e9" strokeWidth="1.5" />
        <path d="M34 88v4m5-2v4m5-2v4m5-2v4m5-2v4m5-2v4" stroke="#d8a96f" strokeWidth="1.2" />
      </g>
      <path d="M102 39c4 8 11 11 22 12-10 4-13 11-13 20v25c0 11-8 18-20 18-15 0-25-11-25-25 0-12 7-19 18-25-10-3-15-9-16-18Z" fill="#f5dfbf" />
      <path d="M102 39c4 8 11 11 22 12-10 4-13 11-13 20v25c0 11-8 18-20 18-15 0-25-11-25-25 0-12 7-19 18-25-10-3-15-9-16-18 13 6 28 6 44-1Z" fill="url(#bag-fill)" />
      <path d="M68 47c10 5 22 5 34 0m-33 6c10 4 22 4 33 0" fill="none" stroke="#c58a48" strokeWidth="2" strokeLinecap="round" />
      <path d="M88 64h17c-1 4-4 6-9 6 6 3 9 8 9 14 0 8-5 13-13 13h-3l16 15H94L77 95v-6h14c5 0 7-2 8-5H78l2-6h18c-1-3-4-5-8-5h-9Z" fill="#f58a10" />
      <circle cx="53" cy="57" r="10" fill="#f5a51b" />
      <circle cx="53" cy="57" r="7" fill="#ffca52" />
      <path d="M53 51v12m-4-8h7l-1 3h-6m6 3h-7" fill="none" stroke="#f58a10" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="43" cy="72" r="7" fill="#f1a00e" />
      <circle cx="43" cy="72" r="4.5" fill="#ffcf55" />
      <path d="M43 69v6m-2-4h4l-.5 1.5H41m4 1.5h-4" fill="none" stroke="#f58a10" strokeWidth="1" strokeLinecap="round" />
      <path d="m126 54 2 6 6 2-6 2-2 6-2-6-6-2 6-2Zm-5 39 1.5 4.5L127 99l-4.5 1.5L121 105l-1.5-4.5L115 99l4.5-1.5Z" fill="#f58a10" />
      <defs>
        <linearGradient id="bag-fill" x1="69" y1="42" x2="116" y2="115" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff9ee" />
          <stop offset="1" stopColor="#dfb77d" />
        </linearGradient>
      </defs>
    </svg>
  );
}
