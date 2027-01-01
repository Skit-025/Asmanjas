import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { apiClient, getErrorMessage } from "../api/client";
import { Button } from "../components/common/Button";
import { EmptyState } from "../components/common/EmptyState";
import { Spinner } from "../components/common/Spinner";
import { useAuth } from "../context/AuthContext";

interface PlanItem {
  id: string;
  code: string;
  name: string;
  price_cents: number;
  ai_monthly_limit: number;
  audiobook_monthly_limit: number;
  max_books: number;
}

interface MySubscription {
  status: string;
  plan: PlanItem;
  current_period_end: string | null;
}

interface PlanPresentation {
  badge: string;
  tagline: string;
  featured: boolean;
  cta: string;
  features: string[];
}

const PLAN_DETAILS: Record<string, PlanPresentation> = {
  free: {
    badge: "Reader & Writer",
    tagline: "Everything you need to read, journal privately, and start writing.",
    featured: false,
    cta: "Select Free Plan",
    features: [
      "Unlimited public library reading & reviews",
      "Encrypted private diary",
      "On-device local voice dictation",
      "Distraction-free Tiptap chapter studio",
      "2-page book reader with fullscreen mode",
    ],
  },
  pro: {
    badge: "Most Popular",
    tagline: "Built for active authors drafting multiple manuscripts and audiobooks.",
    featured: true,
    cta: "Choose Creator Pro",
    features: [
      "Everything in Free, plus expanded studio limits",
      "Side-by-side AI diff suggestions & grammar polish",
      "EPUB, PDF & TXT manuscript exports",
      "Full reading history, bookmarks & favourites",
      "Priority editorial review queue",
    ],
  },
  studio: {
    badge: "Power Authors",
    tagline: "Maximum capacity for prolific writers, studios, and serialized publishers.",
    featured: false,
    cta: "Choose Studio Plus",
    features: [
      "Everything in Creator Pro",
      "High-volume AI prose & transcript editing",
      "Batch multi-chapter audiobook generation",
      "Dedicated editorial review priority",
      "Early access to custom cover & theme tools",
    ],
  },
};

const COMPARISON_ROWS = [
  { label: "Book projects", free: "Up to 10", pro: "Up to 200", studio: "Up to 1,000" },
  { label: "AI suggestions / month", free: "50", pro: "1,000", studio: "5,000" },
  { label: "Audiobooks / month", free: "1", pro: "20", studio: "100" },
  { label: "Public library & 2-page reader", free: "Unlimited", pro: "Unlimited", studio: "Unlimited" },
  { label: "Encrypted private diary", free: "Included", pro: "Included", studio: "Included" },
  { label: "EPUB / PDF / TXT exports", free: "Standard", pro: "Full suite", studio: "Full suite" },
  { label: "Editorial review queue", free: "Standard", pro: "Priority", studio: "Dedicated" },
];

const FAQS = [
  {
    q: "Do I need to pay right now to write or read on Asmanjas?",
    a: "No. Payments are not accepted yet, so all readers and authors can enjoy Asmanjas free during this release.",
  },
  {
    q: "Do I keep ownership of my manuscripts and diary?",
    a: "Yes. Every chapter, private encrypted diary entry, and published edition remains yours, and you can export your work anytime.",
  },
  {
    q: "What happens when I click a plan?",
    a: "You can preview the full checkout summary for that plan. Payment submission is currently paused so you can explore freely without being charged.",
  },
];

export function SubscriptionsPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [current, setCurrent] = useState<MySubscription | null>(null);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const plansRes = await apiClient.get<PlanItem[]>("/subscriptions/plans");
      setPlans(plansRes.data);
      if (isAuthenticated) {
        const subRes = await apiClient.get<MySubscription>("/subscriptions/me");
        setCurrent(subRes.data);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isAuthenticated]);

  const handleSelectPlan = (planCode: string) => {
    navigate(`/plans/checkout?plan=${encodeURIComponent(planCode)}&cycle=${billingCycle}`);
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="lg" label="Loading plans..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <EmptyState
          title="Could not load plans"
          description={error}
          action={<Button onClick={() => void load()}>Retry</Button>}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-14 px-4 py-10 sm:px-6">
      {/* Header & Billing Toggle */}
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">
            Membership
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink sm:text-4xl">
            Plans Built for Readers & Authors
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted">
            Start writing, journaling, and publishing for free. Choose a tier below to
            preview its limits and checkout summary.
          </p>
          {current ? (
            <p className="mt-2 text-xs text-ink-muted">
              Current plan: <strong className="text-ink">{current.plan.name}</strong> (
              {current.status})
            </p>
          ) : null}
        </div>

        <div className="inline-flex items-center self-start rounded-xl border border-border bg-surface p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setBillingCycle("monthly")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              billingCycle === "monthly"
                ? "bg-accent text-white"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle("annual")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              billingCycle === "annual"
                ? "bg-accent text-white"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Annual (Save 20%)
          </button>
        </div>
      </div>

      {/* 3 Plan Cards */}
      <div className="grid gap-6 lg:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = current?.plan.code === plan.code;
          const meta = PLAN_DETAILS[plan.code] ?? {
            badge: "Plan",
            tagline: "Full access to the Asmanjas creative suite.",
            featured: false,
            cta: `Choose ${plan.name}`,
            features: [],
          };
          const displayCents =
            billingCycle === "annual"
              ? Math.round(plan.price_cents * 0.8)
              : plan.price_cents;

          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-7 shadow-sm transition-all ${
                meta.featured
                  ? "border-accent bg-surface ring-1 ring-accent/40 shadow-md"
                  : "border-border bg-surface"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-serif text-2xl font-semibold text-ink">
                    {plan.name}
                  </h2>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      meta.featured
                        ? "border-accent/40 bg-accent/10 text-accent"
                        : "border-border bg-surface-muted text-ink-muted"
                    }`}
                  >
                    {meta.badge}
                  </span>
                </div>

                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-serif text-4xl font-bold text-ink">
                    ${(displayCents / 100).toFixed(0)}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {plan.price_cents === 0
                      ? "forever"
                      : billingCycle === "annual"
                      ? "/ month, billed yearly"
                      : "/ month"}
                  </span>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                  {meta.tagline}
                </p>

                <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl border border-border bg-surface-muted/60 p-3 text-center text-xs">
                  <div>
                    <p className="font-semibold text-ink">{plan.max_books}</p>
                    <p className="text-[11px] text-ink-muted">Books</p>
                  </div>
                  <div>
                    <p className="font-semibold text-ink">{plan.ai_monthly_limit}</p>
                    <p className="text-[11px] text-ink-muted">AI / mo</p>
                  </div>
                  <div>
                    <p className="font-semibold text-ink">
                      {plan.audiobook_monthly_limit}
                    </p>
                    <p className="text-[11px] text-ink-muted">Audio / mo</p>
                  </div>
                </div>

                <ul className="mt-6 space-y-2.5 border-t border-border pt-5 text-sm text-ink">
                  {meta.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <span className="mt-0.5 text-accent">✓</span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8">
                <Button
                  className="w-full"
                  size="lg"
                  variant={meta.featured ? "primary" : "secondary"}
                  onClick={() => handleSelectPlan(plan.code)}
                >
                  {isCurrent ? `${meta.cta} (Current)` : meta.cta}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Feature Comparison Table */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
        <h2 className="font-serif text-2xl font-semibold text-ink">
          Compare Plan Capabilities
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Every tier includes our distraction-free writing studio, 2-page book reader, and
          encrypted private diary.
        </p>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs uppercase tracking-wider text-ink-muted">
                <th className="py-3 pr-4 font-semibold">Capability</th>
                <th className="px-4 py-3 font-semibold">Free</th>
                <th className="px-4 py-3 font-semibold text-accent">Creator Pro</th>
                <th className="pl-4 py-3 font-semibold">Studio Plus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.label}>
                  <td className="py-3.5 pr-4 font-medium text-ink">{row.label}</td>
                  <td className="px-4 py-3.5 text-ink-muted">{row.free}</td>
                  <td className="px-4 py-3.5 font-medium text-ink">{row.pro}</td>
                  <td className="pl-4 py-3.5 text-ink-muted">{row.studio}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* FAQ Section */}
      <section className="grid gap-4 sm:grid-cols-3">
        {FAQS.map((item) => (
          <div
            key={item.q}
            className="rounded-2xl border border-border bg-surface p-6 shadow-sm"
          >
            <h3 className="font-serif text-base font-semibold text-ink">{item.q}</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{item.a}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
