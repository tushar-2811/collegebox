import { redirect } from "next/navigation";
import { CreditWaitlistCard } from "@/components/credit-waitlist-card";
import { ProductShell } from "@/components/product-shell";
import { requireRole } from "@/lib/auth/session";
import { getUserContext, shellUser } from "@/lib/data/live";
import { moneyBasicsOpenTo, waitlistOpenTo } from "@/lib/student-money/config";
import { getStudentMoneyConfig, onCreditWaitlist, studentAudience } from "@/lib/student-money/load";
import { MoneyBasics } from "./money-basics";

export const metadata = { title: "Money basics" };

export default async function StudentMoneyPage() {
  const user = await requireRole("student");
  const [config, audience, context] = await Promise.all([getStudentMoneyConfig(), studentAudience(user), getUserContext(user)]);
  const basics = moneyBasicsOpenTo(config.moneyBasics, audience) ? config.moneyBasics : null;
  const waitlist = config.creditWaitlist.rules.showOn.includes("money") && waitlistOpenTo(config.creditWaitlist, audience) ? config.creditWaitlist : null;
  if (!basics && !waitlist) redirect("/student");
  const joined = waitlist ? await onCreditWaitlist(user.id) : false;

  return (
    <ProductShell role="student" context={context.context} user={shellUser(user, context.detail)}>
      <div className="page-heading money-heading">
        <div>
          <span className="eyebrow">{basics?.copy.eyebrow ?? "Money"}</span>
          <h1>{basics?.copy.title ?? config.creditWaitlist.copy.title}</h1>
          {basics ? <p>{basics.copy.intro}</p> : null}
        </div>
      </div>
      {basics ? <MoneyBasics userId={user.id} config={{ lessons: basics.lessons, coinsPerCorrect: basics.coinsPerCorrect, levels: basics.levels }} /> : null}
      {waitlist ? <div className="money-waitlist"><CreditWaitlistCard copy={waitlist.copy} joined={joined} /></div> : null}
    </ProductShell>
  );
}
