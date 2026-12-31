import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Button } from "../components/common/Button";

interface CheckoutPlanMeta {
  code: string;
  name: string;
  badge: string;
  monthlyCents: number;
  summary: string;
  highlights: string[];
}

const PLAN_CATALOG: Record<string, CheckoutPlanMeta> = {
  free: {
    code: "free",
    name: "Free",
    badge: "Reader & Writer",
    monthlyCents: 0,
    summary: "Everything you need to read, journal privately, and draft your first books.",
    highlights: [
      "Up to 10 book projects",
      "50 AI suggestions / month",
      "1 audiobook generation / month",
      "Encrypted private diary & full library access",
    ],
  },
  pro: {
    code: "pro",
    name: "Creator Pro",
    badge: "Most Popular",
    monthlyCents: 900,
    summary: "Built for active authors drafting multiple manuscripts and publishing audiobooks.",
    highlights: [
      "Up to 200 book projects",
      "1,000 AI grammar & prose fixes / month",
      "20 audiobook generations / month",
      "EPUB, PDF & TXT manuscript exports",
    ],
  },
  studio: {
    code: "studio",
    name: "Studio Plus",
    badge: "Power Authors",
    monthlyCents: 2400,
    summary: "Maximum creative capacity for prolific writers, studios, and serialized publishers.",
    highlights: [
      "Up to 1,000 book projects",
      "5,000 AI writing suggestions / month",
      "100 audiobook generations / month",
      "Dedicated editorial review priority",
    ],
  },
};

export function CheckoutPage() {
  const [searchParams] = useSearchParams();
  const rawPlan = (searchParams.get("plan") ?? "pro").toLowerCase();
  const billingCycle = searchParams.get("cycle") === "annual" ? "annual" : "monthly";

  const plan = useMemo(
    () => PLAN_CATALOG[rawPlan] ?? PLAN_CATALOG.pro,
    [rawPlan]
  );

  const [paymentMethod, setPaymentMethod] = useState<"card" | "upi" | "netbanking">("card");
  const [cardName, setCardName] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvc, setCvc] = useState("");
  const [country, setCountry] = useState("India");

  const effectiveMonthlyCents =
    billingCycle === "annual"
      ? Math.round(plan.monthlyCents * 0.8)
      : plan.monthlyCents;
  const totalDueCents =
    billingCycle === "annual" ? effectiveMonthlyCents * 12 : effectiveMonthlyCents;

  const formatMoney = (cents: number) => `$${(cents / 100).toFixed(2)}`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      {/* Breadcrumb & Header */}
      <div className="mb-8">
        <Link
          to="/plans"
          className="text-xs font-medium text-ink-muted hover:text-ink"
        >
          ← Back to Plans
        </Link>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">
              Secure Checkout
            </p>
            <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
              Complete Your {plan.name} Plan
            </h1>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs text-ink-muted">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>256-bit TLS Encrypted</span>
          </div>
        </div>
      </div>

      {/* Prominent Free-For-Now Banner */}
      <div
        role="status"
        className="mb-8 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-5 py-4 text-sm text-ink shadow-sm"
      >
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold text-amber-700 dark:text-amber-300">
              Payments are not accepted yet — enjoy free for now!
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Asmanjas is currently open for early authors and readers at no cost. Checkout
              submission is disabled while billing is in preview.
            </p>
          </div>
          <Link to="/library" className="mt-2 shrink-0 sm:mt-0">
            <Button size="sm" variant="secondary">
              Explore Library Free →
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr]">
        {/* Left Column: Payment Details Form */}
        <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
          <h2 className="font-serif text-xl font-semibold text-ink">
            Payment Method
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Preview our checkout interface. No real charges will be made.
          </p>

          {/* Method Selector Tabs */}
          <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl border border-border bg-surface-muted p-1">
            {(
              [
                { id: "card", label: "Card" },
                { id: "upi", label: "UPI / Instant" },
                { id: "netbanking", label: "Bank Transfer" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPaymentMethod(tab.id)}
                className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  paymentMethod === tab.id
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => e.preventDefault()}
            className="mt-6 space-y-5"
          >
            {paymentMethod === "card" ? (
              <>
                <div>
                  <label
                    htmlFor="checkout-name"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Cardholder Name
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    value={cardName}
                    onChange={(e) => setCardName(e.target.value)}
                    placeholder="Aditya Prasad Barik"
                    className="w-full rounded-lg border border-border bg-bg px-3.5 py-2.5 text-sm text-ink"
                  />
                </div>

                <div>
                  <label
                    htmlFor="checkout-card"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Card Number
                  </label>
                  <input
                    id="checkout-card"
                    type="text"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    placeholder="4242 •••• •••• 4242"
                    className="w-full rounded-lg border border-border bg-bg px-3.5 py-2.5 text-sm text-ink"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="checkout-expiry"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Expiration (MM / YY)
                    </label>
                    <input
                      id="checkout-expiry"
                      type="text"
                      value={expiry}
                      onChange={(e) => setExpiry(e.target.value)}
                      placeholder="08 / 29"
                      className="w-full rounded-lg border border-border bg-bg px-3.5 py-2.5 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="checkout-cvc"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Security Code (CVC)
                    </label>
                    <input
                      id="checkout-cvc"
                      type="text"
                      value={cvc}
                      onChange={(e) => setCvc(e.target.value)}
                      placeholder="123"
                      className="w-full rounded-lg border border-border bg-bg px-3.5 py-2.5 text-sm text-ink"
                    />
                  </div>
                </div>
              </>
            ) : paymentMethod === "upi" ? (
              <div>
                <label
                  htmlFor="checkout-upi"
                  className="mb-1.5 block text-xs font-medium text-ink"
                >
                  UPI ID / VPA
                </label>
                <input
                  id="checkout-upi"
                  type="text"
                  placeholder="username@upi"
                  className="w-full rounded-lg border border-border bg-bg px-3.5 py-2.5 text-sm text-ink"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="checkout-bank"
                  className="mb-1.5 block text-xs font-medium text-ink"
                >
                  Select Bank
                </label>
                <select
                  id="checkout-bank"
                  className="w-full rounded-lg border border-border bg-bg px-3.5 py-2.5 text-sm text-ink"
                >
                  <option>State Bank of India</option>
                  <option>HDFC Bank</option>
                  <option>ICICI Bank</option>
                  <option>Axis Bank</option>
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="checkout-country"
                className="mb-1.5 block text-xs font-medium text-ink"
              >
                Billing Country / Region
              </label>
              <select
                id="checkout-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full rounded-lg border border-border bg-bg px-3.5 py-2.5 text-sm text-ink"
              >
                <option>India</option>
                <option>United States</option>
                <option>United Kingdom</option>
                <option>Canada</option>
                <option>Singapore</option>
              </select>
            </div>

            {/* Banned / Disabled Make Payment Button */}
            <div className="border-t border-border pt-5">
              <button
                type="button"
                disabled
                aria-disabled="true"
                title="Payments are not accepted yet — enjoy free for now"
                className="w-full cursor-not-allowed rounded-xl bg-accent/40 px-5 py-3.5 text-sm font-semibold text-white/80 opacity-65"
              >
                Make Payment · {formatMoney(totalDueCents)}
              </button>
              <p className="mt-2.5 text-center text-xs font-medium text-amber-700 dark:text-amber-300">
                Payments are not accepted yet — enjoy free for now.
              </p>
            </div>
          </form>
        </section>

        {/* Right Column: Order Summary */}
        <aside className="space-y-6">
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-xl font-semibold text-ink">
                Order Summary
              </h2>
              <span className="rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-[11px] font-medium text-accent">
                {plan.badge}
              </span>
            </div>

            <div className="mt-4 rounded-xl border border-border bg-surface-muted/60 p-4">
              <div className="flex items-baseline justify-between">
                <span className="font-serif text-lg font-semibold text-ink">
                  {plan.name}
                </span>
                <span className="font-serif text-lg font-bold text-ink">
                  {formatMoney(effectiveMonthlyCents)}
                  <span className="text-xs font-normal text-ink-muted">/mo</span>
                </span>
              </div>
              <p className="mt-1 text-xs text-ink-muted">{plan.summary}</p>
            </div>

            <ul className="mt-5 space-y-2 text-xs text-ink">
              {plan.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="text-accent">✓</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6 space-y-2 border-t border-border pt-4 text-sm">
              <div className="flex justify-between text-ink-muted">
                <span>Billing cycle</span>
                <span className="capitalize text-ink">{billingCycle}</span>
              </div>
              <div className="flex justify-between text-ink-muted">
                <span>Estimated taxes</span>
                <span className="text-ink">$0.00</span>
              </div>
              <div className="flex justify-between border-t border-border pt-3 font-serif text-base font-bold text-ink">
                <span>Total (Preview)</span>
                <span>{formatMoney(totalDueCents)}</span>
              </div>
              <div className="flex justify-between text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <span>Current Beta Price</span>
                <span>$0.00 (Free for now)</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5 text-xs text-ink-muted">
            <p className="font-semibold text-ink">Included Guarantee</p>
            <p className="mt-1 leading-relaxed">
              Your manuscripts, private diary entries, and published editions always
              belong to you. Export anytime in EPUB, PDF, or plain text.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
