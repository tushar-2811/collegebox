import type { Metadata, Viewport } from "next";
import styles from "./testing-2.module.css";

export const metadata: Metadata = { title: "Personal loan" };
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function PersonalLoanPage() {
  return (
    <main className={styles.page}>
      <div className={styles.screen}>
        <div className={styles.statusBar} aria-label="Status bar">
          <span className={styles.time}>9:41</span>
          <span className={styles.dynamicIsland} aria-hidden="true" />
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
          <span className={styles.brand}><strong>mint</strong> money</span>
        </header>

        <section className={styles.content} aria-labelledby="loan-title">
          <div className={styles.intro}>
            <div className={styles.scoreBadge}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" />
                <path d="m6.7 10 2.2 2.2 4.5-4.6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>You credit score is Good</span>
            </div>
            <h1 id="loan-title">Unlock possibilities with Personal Loan</h1>
            <p>Apply for loan in few steps</p>
          </div>

          <section className={styles.loanCard} aria-label="Personal loan benefits">
            <div className={styles.loanAmount}>
              <h2>Get instant loan up to</h2>
              <p>₹5Lakh</p>
            </div>

            <div className={styles.illustration}>
              <svg viewBox="0 0 190 132" role="img" aria-labelledby="money-art-title">
                <title id="money-art-title">Coins, cash and a money bag</title>
                <ellipse cx="95" cy="111" rx="78" ry="14" fill="#fff8ef" />
                <g fill="#ffb42b" stroke="#f58a10" strokeWidth="2">
                  <circle cx="46" cy="45" r="15" />
                  <circle cx="30" cy="61" r="10" />
                  <circle cx="62" cy="66" r="9" />
                </g>
                <g fill="#fff5d7" stroke="#f58a10" strokeWidth="1.6">
                  <circle cx="46" cy="45" r="9" />
                  <circle cx="30" cy="61" r="5.5" />
                  <circle cx="62" cy="66" r="4.5" />
                </g>
                <g fill="#f58a10" fontFamily="Arial, sans-serif" fontWeight="700" textAnchor="middle">
                  <text x="46" y="50" fontSize="14">₹</text>
                  <text x="30" y="65" fontSize="9">₹</text>
                  <text x="62" y="69" fontSize="8">₹</text>
                </g>
                <path d="m107 35 10-18 8 17 20 5-16 10 4 20-16-12-17 11 5-20-15-12Z" fill="#ffb52d" />
                <path d="m87 30 6-11 5 11 12 3-10 6 2 12-10-7-10 7 3-12-9-7Z" fill="#ffcf72" />
                <path d="M104 48c-11 3-16 18-13 36 2 17 15 29 34 29 18 0 31-11 33-28 2-17-4-32-15-37-6 7-33 7-39 0Z" fill="url(#money-bag)" stroke="#d98b1d" strokeWidth="2" />
                <path d="M101 48c7 7 37 8 46 0l-6-12c-10 5-25 5-34 0Z" fill="#ffd77f" stroke="#d98b1d" strokeWidth="2" />
                <path d="M103 40c9 6 29 6 41 0M112 39c4 4 17 5 23 1" fill="none" stroke="#f5a728" strokeWidth="2" />
                <path d="M126 65c-9 0-14 5-14 12 0 6 4 9 12 11 6 2 9 3 9 7s-3 6-9 6c-5 0-10-2-14-5" fill="none" stroke="#e98a11" strokeWidth="3" strokeLinecap="round" />
                <path d="M124 59v49" stroke="#e98a11" strokeWidth="3" strokeLinecap="round" />
                <path d="M23 88 70 70l46 22-47 23Z" fill="#f7d5a8" />
                <path d="m23 88 46 22v10L23 97Z" fill="#e8b874" />
                <path d="m69 110 47-18v10l-47 18Z" fill="#dca75d" />
                <path d="m34 84 47 22m-38-26 47 22m-38-26 47 22" stroke="#fff5dc" strokeWidth="2" />
                <path d="M56 88h23v10H56z" fill="#ff9f12" transform="rotate(25 56 88)" />
                <text x="67" y="96" fill="#fff" fontSize="8" fontFamily="Arial, sans-serif" fontWeight="700" transform="rotate(25 67 96)">₹</text>
                <path d="m170 63 2 6 6 2-6 2-2 6-2-6-6-2 6-2ZM88 104l1.5 4.5L94 110l-4.5 1.5L88 116l-1.5-4.5L82 110l4.5-1.5Z" fill="#ffb32c" />
                <defs>
                  <linearGradient id="money-bag" x1="98" y1="52" x2="158" y2="109" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#fff1ce" />
                    <stop offset=".52" stopColor="#f8d59a" />
                    <stop offset="1" stopColor="#e6ad50" />
                  </linearGradient>
                </defs>
              </svg>
            </div>

            <dl className={styles.benefits}>
              <div><dt>Digital</dt><dd>100%</dd></div>
              <div><dt>EMI tenure</dt><dd>Flexible</dd></div>
              <div><dt>Collateral</dt><dd>Not required</dd></div>
            </dl>
          </section>
        </section>

        <footer className={styles.actions}>
          <button type="button" className={styles.applyButton}>Apply Loan</button>
          <button type="button" className={styles.laterButton}>I’ll do it later</button>
        </footer>
      </div>
    </main>
  );
}
