import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowLeft, BadgeCheck, ChevronDown, Hand, Landmark, ScanFace, Sparkles } from "lucide-react";
import type { CreditPageCopy, MagicPageCopy } from "@/lib/student-money/config";
import { CreditJoinProvider, JoinCta, RevealOnScroll, StickyJoin } from "../credit-join";
import { ICONS } from "../icons";

type Props = { magic: MagicPageCopy; join: CreditPageCopy["join"]; faq: MagicPageCopy["faq"]["items"]; joined: boolean };

// The Magic Pay page: a Magic Wallet linked to the student's own bank, paid with by face or palm at shops, in cabs,
// at the metro and other public places. Same look as /student/credit (white, sunrise accent) and the same waitlist.
// Pure layout; the page loads the data.
export function MagicLanding({ magic, join, faq, joined }: Props) {
  return (
    <CreditJoinProvider joined={joined}>
      <main className="credit-page magic-page">
        <header className="credit-topbar">
          <Link href="/student/credit" className="credit-back" aria-label="Back to your first credit line"><ArrowLeft size={20} /></Link>
          <span className="credit-brand">CollegeBox<span className="dot">.</span> <span className="credit-brand-tag">{magic.brandTag}</span></span>
          <span className="credit-topbar-tag"><ScanFace size={13} aria-hidden /><span>Face &amp; palm</span></span>
        </header>

        <section className="credit-wrap credit-hero magic-hero">
          <div className="credit-hero-text">
            <span className="credit-pill"><i className="pulse" aria-hidden />{magic.hero.badge}</span>
            <h1>{magic.hero.title}<span className="credit-gradient-text">{magic.hero.titleAccent}</span></h1>
            <p className="credit-lead">{magic.hero.body}</p>
            <JoinCta copy={join} />
          </div>
          <WalletArt wallet={magic.wallet} />
        </section>

        <section className="credit-wrap credit-section reveal" aria-labelledby="magic-places">
          <Head eyebrow={magic.places.eyebrow} title={magic.places.title} id="magic-places" />
          <ul className="magic-places">
            {magic.places.items.map((place, index) => {
              const Icon = ICONS[place.icon];
              return (
                <li key={place.title} className="magic-place" style={{ "--i": index } as CSSProperties}>
                  <span className="magic-place-icon" aria-hidden><span className="ring" /><Icon size={24} /></span>
                  <strong>{place.title}</strong>
                  <span className="magic-place-body">{place.body}</span>
                  <span className="magic-place-demo"><BadgeCheck size={14} aria-hidden />{place.demo}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="credit-wrap credit-section reveal" aria-labelledby="magic-steps">
          <Head eyebrow={magic.steps.eyebrow} title={magic.steps.title} id="magic-steps" />
          <ol className="credit-steps magic-steps">
            {magic.steps.items.map((step, index) => (
              <li key={step.title} className="credit-step">
                <span className="credit-step-number" aria-hidden>{String(index + 1).padStart(2, "0")}</span>
                <strong>{step.title}</strong>
                <span>{step.body}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="credit-wrap credit-section reveal" aria-labelledby="magic-reach">
          <div className="magic-reach">
            <span className="mp-aurora one" aria-hidden />
            <div className="magic-reach-copy">
              <span className="credit-eyebrow"><Sparkles size={14} aria-hidden /> {magic.reach.eyebrow}</span>
              <h2 id="magic-reach" className="credit-title">{magic.reach.title}</h2>
              <p>{magic.reach.body}</p>
            </div>
            <ul className="magic-reach-items">
              {magic.reach.items.map((item) => {
                const Icon = ICONS[item.icon];
                return <li key={item.title}><span className="credit-pillar-icon" aria-hidden><Icon size={20} /></span><strong>{item.title}</strong><span>{item.body}</span></li>;
              })}
            </ul>
          </div>
        </section>

        <section className="credit-wrap credit-section reveal" aria-labelledby="magic-security">
          <Head eyebrow={magic.security.eyebrow} title={magic.security.title} id="magic-security" />
          <ul className="magic-security">
            {magic.security.items.map((item) => {
              const Icon = ICONS[item.icon];
              return <li key={item.title} className="credit-perk"><span className="credit-perk-icon" aria-hidden><Icon size={22} /></span><strong>{item.title}</strong><span>{item.body}</span></li>;
            })}
          </ul>
        </section>

        {faq.length ? (
          <section className="credit-wrap credit-section credit-faq reveal" aria-labelledby="magic-faq">
            <h2 id="magic-faq" className="credit-title">{magic.faq.title}</h2>
            <div className="credit-faq-list">
              {faq.map((item) => (
                <details key={item.q} className="credit-faq-item">
                  <summary>{item.q}<ChevronDown size={20} aria-hidden /></summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        <section className="credit-wrap credit-closing reveal" aria-labelledby="magic-closing">
          <h2 id="magic-closing">{magic.closing.title}</h2>
          <p>{magic.closing.body}</p>
          <JoinCta copy={join} align="center" />
        </section>

        <p className="credit-wrap credit-disclaimer">{magic.disclaimer}</p>
      </main>
      <StickyJoin copy={join} />
      <RevealOnScroll />
    </CreditJoinProvider>
  );
}

function Head({ eyebrow, title, id }: { eyebrow: string; title: string; id: string }) {
  return (
    <div className="credit-section-head">
      <span className="credit-eyebrow">{eyebrow}</span>
      <h2 id={id} className="credit-title">{title}</h2>
    </div>
  );
}

// The hero visual: three bank accounts feed the Magic Wallet along flowing lines (auto top-up), the balance gets a
// "+₹500" now and then, and payments drift past one at a time. Pure SVG and CSS, positioned on a 520 × 420 canvas.
function WalletArt({ wallet }: { wallet: MagicPageCopy["wallet"] }) {
  const bankY = [92, 210, 328];
  return (
    <div className="mw" aria-hidden>
      <span className="mw-glow" />
      <svg className="mw-wires" viewBox="0 0 520 420" preserveAspectRatio="none">
        <defs>
          <linearGradient id="mw-wire" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffc23d" />
            <stop offset="0.5" stopColor="#ff8a4c" />
            <stop offset="1" stopColor="#e0528a" />
          </linearGradient>
        </defs>
        {bankY.map((y, index) => (
          <path key={y} className="mw-wire" d={`M156 ${y} C 196 ${y}, 196 210, 236 210`} stroke="url(#mw-wire)" style={{ "--i": index } as CSSProperties} />
        ))}
      </svg>
      {wallet.banks.map((bank, index) => (
        <span key={bank} className="mw-bank" style={{ top: `${(bankY[index] / 420) * 100}%`, "--i": index } as CSSProperties}><Landmark size={15} />{bank}</span>
      ))}
      <div className="mw-card">
        <span className="mw-card-label"><Sparkles size={14} />{wallet.label}</span>
        <span className="mw-balance">{wallet.balance}<em>{wallet.topUpAmount}</em></span>
        <span className="mw-topup"><i />{wallet.topUp}</span>
        <span className="mw-ready"><span><ScanFace size={15} /><Hand size={15} /></span>{wallet.ready}</span>
      </div>
      <div className="mw-payments" style={{ "--n": wallet.payments.length } as CSSProperties}>
        {wallet.payments.map((payment, index) => (
          <span key={payment} className="mw-payment" style={{ "--i": index } as CSSProperties}><BadgeCheck size={15} />{payment}</span>
        ))}
      </div>
    </div>
  );
}
