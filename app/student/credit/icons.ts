import { BadgeCheck, BellRing, CarTaxiFront, Cpu, Eye, Fingerprint, Gauge, Landmark, Languages, LockKeyhole, MessagesSquare, QrCode, ReceiptIndianRupee, Scale, ScanFace, ShieldCheck, Smartphone, Snowflake, Sparkles, Store, Hand, Ticket, TrainFront, TrendingUp, Wallet, Zap, type LucideIcon } from "lucide-react";
import type { CreditIcon } from "@/lib/student-money/config";

// The icons the credit and Magic Pay pages can show, by the names the config uses.
export const ICONS: Record<CreditIcon, LucideIcon> = {
  qr: QrCode, receipt: ReceiptIndianRupee, bell: BellRing, trending: TrendingUp, sparkles: Sparkles, languages: Languages, wallet: Wallet,
  shield: ShieldCheck, lock: LockKeyhole, check: BadgeCheck, message: MessagesSquare, scale: Scale, eye: Eye, landmark: Landmark,
  gauge: Gauge, fingerprint: Fingerprint, cpu: Cpu, store: Store, car: CarTaxiFront, train: TrainFront, ticket: Ticket,
  smartphone: Smartphone, scanface: ScanFace, hand: Hand, snowflake: Snowflake, zap: Zap,
};
