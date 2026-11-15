import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Banknote, BadgeCheck, BellRing, Check, CreditCard, ScanFace, Smartphone, Zap, ChevronDown, Cpu, Eye, Fingerprint, Gauge, Landmark, Languages, LockKeyhole, MessagesSquare, Nfc, QrCode, ReceiptIndianRupee, RotateCcw, Scale, ShieldCheck, Sparkles, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import type { CreditIcon, CreditPageCopy } from "@/lib/student-money/config";
import { AiTypingLine } from "./ai-typing-line";
import { CreditJoinProvider, JoinCta, RevealOnScroll, StickyJoin } from "./credit-join";

const ICONS: Record<CreditIcon, LucideIcon> = { qr: QrCode, receipt: ReceiptIndianRupee, bell: BellRing, trending: TrendingUp, sparkles: Sparkles, languages: Languages, wallet: Wallet, shield: ShieldCheck, lock: LockKeyhole, check: BadgeCheck, message: MessagesSquare, scale: Scale, eye: Eye, landmark: Landmark, gauge: Gauge, fingerprint: Fingerprint, cpu: Cpu };

type Props = { page: CreditPageCopy; faq: CreditPageCopy["faq"]["items"]; joined: boolean; cardName: string };

// The "first credit line" screen itself: hero with the card, the credit loop, how it works, perks, the AI-native bank
// vision (an AI core diagram and what makes it AI-native), the roadmap, promises, questions and a closing call to
// join. Pure layout; the page loads the data.
export function CreditLanding({ page, faq, joined, cardName }: Props) {
  return (
    <CreditJoinProvider joined={joined}>
      <main className="credit-page">
        <header className="credit-topbar">
          <Link href="/student" className="credit-back" aria-label="Back to CollegeBox"><ArrowLeft size={20} /></Link>
          <span className="credit-brand">CollegeBox<span className="dot">.</span> <span className="credit-brand-tag">Credit</span></span>
          <span className="credit-topbar-tag"><Sparkles size={13} aria-hidden /><span>{page.hero.topbarTag}</span></span>
        </header>

        <section className="credit-wrap credit-hero">
          <div className="credit-hero-text">
            <span className="credit-pill"><i className="pulse" aria-hidden />{page.hero.badge}</span>
            <h1><Keep text={page.hero.title} /><span className="credit-gradient-text"><Keep text={page.hero.titleAccent} /></span></h1>
            <p className="credit-lead">{page.hero.body}</p>
            <AiTypingLine label={page.hero.aiLabel} lines={page.hero.aiLines} />
            <JoinCta copy={page.join} />
          </div>
          <CardArt name={cardName} label={page.hero.cardLabel} chips={page.hero.chips} />
        </section>

        <section className="credit-wrap credit-section credit-problem reveal" aria-labelledby="credit-problem">
          <SectionHead eyebrow={page.problem.eyebrow} title={page.problem.title} id="credit-problem" />
          <p className="credit-section-body">{page.problem.body}</p>
          <ol className="credit-loop" aria-label="The credit loop">
            {page.problem.loop.map((step, index) => (
              <li key={step}>
                <span className="credit-loop-node">{step}</span>
                {index < page.problem.loop.length - 1 ? <ArrowRight className="credit-loop-arrow" size={18} aria-hidden /> : <RotateCcw className="credit-loop-arrow back" size={18} aria-hidden />}
              </li>
            ))}
          </ol>
        </section>

        <section className="credit-wrap credit-section reveal" aria-labelledby="credit-steps">
          <SectionHead eyebrow={page.steps.eyebrow} title={page.steps.title} id="credit-steps" />
          <ol className="credit-steps">
            {page.steps.items.map((step, index) => (
              <li key={step.title} className="credit-step">
                <span className="credit-step-number" aria-hidden>{String(index + 1).padStart(2, "0")}</span>
                <strong>{step.title}</strong>
                <span>{step.body}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="credit-wrap credit-section reveal" aria-labelledby="credit-perks">
          <SectionHead eyebrow={page.perks.eyebrow} title={page.perks.title} id="credit-perks" />
          <ul className="credit-perks">
            {page.perks.items.map((perk) => {
              const Icon = ICONS[perk.icon];
              return <li key={perk.title} className="credit-perk"><span className="credit-perk-icon" aria-hidden><Icon size={22} /></span><strong>{perk.title}</strong><span>{perk.body}</span></li>;
            })}
          </ul>
        </section>

        <section className="credit-wrap credit-section reveal" aria-labelledby="credit-vision">
          <div className="credit-vision">
            <div className="credit-vision-inner">
              <span className="credit-vision-orb" aria-hidden />
              <div className="credit-vision-top">
                <div className="credit-vision-copy">
                  <span className="credit-eyebrow"><Sparkles size={14} aria-hidden /> {page.vision.eyebrow}</span>
                  <h2 id="credit-vision"><Keep text={page.vision.title} /></h2>
                  <p>{page.vision.body}</p>
                </div>
                <AiCore engine={page.vision.engine} />
              </div>
              {page.vision.points.length ? (
                <div className="credit-pillars">
                  <h3>{page.vision.pillarsTitle}</h3>
                  <ul className="credit-vision-points">
                    {page.vision.points.map((point) => {
                      const Icon = ICONS[point.icon];
                      return <li key={point.title}><span className="credit-pillar-icon" aria-hidden><Icon size={20} /></span><strong>{point.title}</strong><span>{point.body}</span></li>;
                    })}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>
        </section>

        <MagicPay copy={page.magicPay} />

        <section className="credit-wrap credit-section reveal" aria-labelledby="credit-roadmap">
          <SectionHead eyebrow={page.roadmap.eyebrow} title={page.roadmap.title} id="credit-roadmap" />
          <ol className="credit-roadmap" style={{ "--stages": page.roadmap.items.length } as CSSProperties}>
            {page.roadmap.items.map((item, index) => (
              <li key={item.title} className={index === 0 ? "is-current" : undefined}>
                <span className="credit-roadmap-dot" aria-hidden>{index === 0 ? <i /> : null}</span>
                <span className="credit-roadmap-when">{item.when}</span>
                <strong>{item.title}</strong>
                <span className="credit-roadmap-body">{item.body}</span>
                {index < page.roadmap.items.length - 1 ? <RoadmapArrow index={index} /> : null}
              </li>
            ))}
          </ol>
        </section>

        {page.trust.length ? (
          <section className="credit-wrap credit-trust reveal" aria-label="Our promises">
            {page.trust.map((item) => {
              const Icon = ICONS[item.icon];
              return <div key={item.text} className="credit-trust-item"><Icon size={20} aria-hidden /><span>{item.text}</span></div>;
            })}
          </section>
        ) : null}

        {faq.length ? (
          <section className="credit-wrap credit-section credit-faq reveal" aria-labelledby="credit-faq">
            <h2 id="credit-faq" className="credit-title">{page.faq.title}</h2>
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

        <section className="credit-wrap credit-closing reveal" aria-labelledby="credit-closing">
          <h2 id="credit-closing"><Keep text={page.closing.title} /></h2>
          <p>{page.closing.body}</p>
          <JoinCta copy={page.join} align="center" />
        </section>

        <p className="credit-wrap credit-disclaimer">{page.disclaimer}</p>
      </main>
      <StickyJoin copy={page.join} />
      <RevealOnScroll />
    </CreditJoinProvider>
  );
}

// Keeps hyphenated words such as "AI-native" on one line in headings, whatever text the config holds.
function Keep({ text }: { text: string }) {
  return <>{text.split(/(\S*-\S*)/).map((part, index) => (part.includes("-") ? <span key={index} className="credit-nowrap">{part}</span> : part))}</>;
}

// "Magic Pay": paying with just your face or palm. Copy on the left; on the right a payment kiosk plays a loop (look
// here, scan, verified, paid) while phone, card and cash get crossed out below it. One 8s CSS timeline keeps every
// part in step; with reduced motion it rests on the "paid" frame.
function MagicPay({ copy }: { copy: CreditPageCopy["magicPay"] }) {
  const withoutIcons = [Smartphone, CreditCard, Banknote];
  return (
    <section className="credit-wrap credit-section reveal" aria-labelledby="credit-magic-pay">
      <div className="mp">
        <span className="mp-aurora one" aria-hidden />
        <span className="mp-aurora two" aria-hidden />
        <div className="mp-top">
          <div className="mp-copy">
            <span className="credit-eyebrow"><ScanFace size={14} aria-hidden /> {copy.eyebrow}</span>
            <h2 id="credit-magic-pay"><Keep text={copy.title} /><span className="credit-gradient-text"><Keep text={copy.titleAccent} /></span></h2>
            <p>{copy.body}</p>
            <ol className="mp-steps">
              {copy.steps.map((step, index) => (
                <li key={step.title}><span className="mp-step-number" aria-hidden>{index + 1}</span><span><strong>{step.title}</strong><span>{step.body}</span></span></li>
              ))}
            </ol>
          </div>
          <div className="mp-scene" aria-hidden>
            <div className="mp-device">
              <span className="mp-camera" />
              <div className="mp-screen">
                <span className="mp-corners"><i /><i /><i /><i /></span>
                <span className="mp-layer mp-face"><ScanFace size={88} strokeWidth={1.2} /></span>
                <span className="mp-layer mp-mesh" />
                <span className="mp-scanline" />
                <span className="mp-layer mp-check"><span><Check size={30} strokeWidth={3} /></span></span>
                <span className="mp-status"><b className="idle">{copy.screen.idle}</b><b className="scanning">{copy.screen.scanning}</b></span>
                <div className="mp-receipt">
                  <span className="mp-receipt-tick"><Check size={14} strokeWidth={3} /></span>
                  <span><strong>{copy.screen.amount}</strong> · {copy.screen.merchant}</span>
                  <em>{copy.screen.speed}</em>
                </div>
              </div>
            </div>
            <span className="mp-chip live"><span className="tick"><BadgeCheck size={14} /></span>{copy.screen.chipLive}</span>
            <span className="mp-chip speed"><Zap size={14} />{copy.screen.speed}</span>
            <div className="mp-without">
              {copy.without.map((label, index) => {
                const Icon = withoutIcons[index];
                return <span key={label} className={`mp-without-item w${index}`}><Icon size={16} />{label}<i /></span>;
              })}
              <span className="mp-with-you"><ScanFace size={16} />{copy.withYou}</span>
            </div>
          </div>
        </div>
        <div className="mp-bottom">
          {copy.promises.map((promise) => <span key={promise} className="mp-promise"><ShieldCheck size={16} aria-hidden />{promise}</span>)}
        </div>
        <p className="mp-note">{copy.note}</p>
      </div>
    </section>
  );
}

// The "AI core" diagram: one glowing core wired to every part of the bank it runs. Data flows along the wires and each
// module lights up in turn. Pure SVG and CSS; the modules come from config and are spaced evenly round the core.
function AiCore({ engine }: { engine: CreditPageCopy["vision"]["engine"] }) {
  const nodes = engine.modules.map((module, index) => {
    const angle = ((-90 + (360 / engine.modules.length) * index) * Math.PI) / 180;
    return { ...module, x: 200 + 146 * Math.cos(angle), y: 200 + 146 * Math.sin(angle) };
  });
  const cycle = engine.modules.length;
  return (
    <figure className="ai-core" style={{ "--cycle": `${cycle}s` } as CSSProperties}>
      <div className="ai-core-stage">
        <svg className="ai-core-wires" viewBox="0 0 400 400" aria-hidden>
          <circle className="ai-core-orbit" cx="200" cy="200" r="146" />
          {nodes.map((node, index) => (
            <line key={node.label} className="ai-core-wire" x1={node.x} y1={node.y} x2="200" y2="200" style={{ "--i": index } as CSSProperties} />
          ))}
        </svg>
        <div className="ai-core-hub">
          <span className="ai-core-ring one" aria-hidden />
          <span className="ai-core-ring two" aria-hidden />
          <span className="ai-core-orb" aria-hidden><Sparkles size={30} /></span>
          <strong>{engine.core}</strong>
        </div>
        <ul className="ai-core-nodes">
          {nodes.map((node, index) => {
            const Icon = ICONS[node.icon];
            return (
              <li key={node.label} className="ai-core-node" style={{ left: `${node.x / 4}%`, top: `${node.y / 4}%`, "--i": index } as CSSProperties}>
                <span className="ai-core-node-icon" aria-hidden><Icon size={20} /></span>
                <span className="ai-core-node-label">{node.label}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <figcaption>{engine.caption}</figcaption>
    </figure>
  );
}

// A hand-drawn curved arrow from one roadmap stage to the next. The arrows alternate over and under the cards (left
// and right on phones), so the plan reads like a winding path, and they draw themselves in as the section appears.
function RoadmapArrow({ index }: { index: number }) {
  const gradient = `credit-arrow-gradient-${index}`;
  return (
    <svg className={`credit-roadmap-arrow ${index % 2 ? "under" : "over"}`} viewBox="0 0 104 60" fill="none" aria-hidden>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="104" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffc23d" />
          <stop offset="0.5" stopColor="#ff8a4c" />
          <stop offset="1" stopColor="#e0528a" />
        </linearGradient>
      </defs>
      <path className="curve" d="M6 52 C 16 14, 66 2, 96 34" stroke={`url(#${gradient})`} strokeWidth="2.6" strokeLinecap="round" pathLength={1} />
      <path className="head" d="M94.6 24.1 L96 34 L86.2 31.9" stroke="#e0528a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
    </svg>
  );
}

function SectionHead({ eyebrow, title, id }: { eyebrow: string; title: string; id: string }) {
  return (
    <div className="credit-section-head">
      <span className="credit-eyebrow">{eyebrow}</span>
      <h2 id={id} className="credit-title"><Keep text={title} /></h2>
    </div>
  );
}

// The hero visual: a credit card with a sunrise rising over it, carrying the student's own name, and a few UPI
// payments floating around it. Pure CSS, so it's crisp on any screen.
function CardArt({ name, label, chips }: { name: string; label: string; chips: CreditPageCopy["hero"]["chips"] }) {
  return (
    <div className="credit-art" aria-hidden>
      <span className="credit-art-glow" />
      <div className="credit-card">
        <span className="credit-card-sun" />
        <span className="credit-card-sheen" />
        <div className="credit-card-row">
          <span className="credit-card-brand">CollegeBox<span>.</span></span>
          <span className="credit-card-upi">UPI</span>
        </div>
        <div className="credit-card-row chip-row">
          <i className="credit-card-chip" />
          <Nfc size={22} className="credit-card-nfc" />
        </div>
        <div className="credit-card-bottom">
          <span className="credit-card-label">{label}</span>
          <span className="credit-card-name">{name}</span>
        </div>
      </div>
      {chips.map((chip, index) => (
        <span key={chip} className={`credit-float c${index}`}>
          <span className="tick"><BadgeCheck size={14} /></span>{chip}
        </span>
      ))}
    </div>
  );
}
