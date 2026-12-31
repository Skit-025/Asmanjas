import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import homeVideo from "../assets/home.mp4";
import logoImg from "../assets/logo.png";
import { Button } from "../components/common/Button";
import { useAuth } from "../context/AuthContext";

const HOME_SOUND_STORAGE_KEY = "asmanjas_home_sound";

function getInitialSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(HOME_SOUND_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

const PLATFORM_FEATURES = [
  {
    title: "Calm Writing Studio",
    description:
      "Organize manuscripts into ordered chapters with a distraction-free Tiptap editor, live word count, drag-and-drop reordering, and offline-resilient autosave.",
  },
  {
    title: "Encrypted Private Diary",
    description:
      "Keep a separate personal journal encrypted at rest. Your diary is strictly private—never indexed in public search, recommendations, or admin queues.",
  },
  {
    title: "On-Device Dictation & Opt-In AI",
    description:
      "Dictate locally using an in-browser Whisper model—microphone audio never leaves your device. Toggle AI grammar and style suggestions on or off anytime.",
  },
  {
    title: "Publishing, Library & Audiobooks",
    description:
      "Submit finished works for editorial review, publish immutable snapshot editions to the public library, receive reader reviews, and generate audiobooks.",
  },
];

const WHY_CHOOSE_US = [
  {
    eyebrow: "01 · Privacy First",
    title: "Your voice & private thoughts stay yours",
    description:
      "Voice dictation runs locally in your browser via WebGPU/WASM, and diary entries are encrypted at rest before hitting PostgreSQL.",
  },
  {
    eyebrow: "02 · Author Ownership",
    title: "AI proposes, you always decide",
    description:
      "AI never silently overwrites your prose. Review word-level diffs side by side and accept, reject, or undo in a single step.",
  },
  {
    eyebrow: "03 · Immutable Publishing",
    title: "Clean separation of drafts and editions",
    description:
      "Approved books are frozen into immutable snapshots so readers always experience the finished edition while your future edits remain safe.",
  },
  {
    eyebrow: "04 · Literary Craft",
    title: "Designed for long-form focus",
    description:
      "Warm light and dark themes, self-hosted Lora serif typography, 65ch reading width, bookmarks, and persistent reading progress.",
  },
];

const SUBSCRIPTION_TIERS = [
  {
    name: "Free",
    badge: "Reader & Writer",
    price: "$0",
    period: "forever",
    description:
      "Everything you need to start writing books, journaling privately, and reading published works.",
    features: [
      "Unlimited public library reading & reviews",
      "Up to 10 book projects & chapter studio",
      "Encrypted private diary",
      "On-device local voice dictation",
      "50 AI suggestions / month",
      "1 audiobook generation / month",
    ],
    cta: "Start for free",
    featured: false,
  },
  {
    name: "Creator Pro",
    badge: "Most Popular",
    price: "$9",
    period: "per month",
    description:
      "Built for active authors drafting multiple manuscripts, refining prose, and publishing audiobooks.",
    features: [
      "Up to 200 book projects",
      "1,000 AI grammar, improve & transcript fixes / month",
      "20 audiobook generations / month",
      "EPUB, PDF & TXT manuscript exports",
      "Full reading history, bookmarks & favourites",
      "Priority editorial review queue",
    ],
    cta: "Choose Creator Pro",
    featured: true,
  },
  {
    name: "Studio Plus",
    badge: "Power Authors",
    price: "$24",
    period: "per month",
    description:
      "High-volume creative production for prolific novelists, educators, and independent imprints.",
    features: [
      "Unlimited book projects & chapters",
      "5,000 AI writing suggestions / month",
      "60 audiobook generations / month",
      "Multi-voice & multi-language TTS narration",
      "Archival exports & advanced analytics",
      "Dedicated support",
    ],
    cta: "Choose Studio Plus",
    featured: false,
  },
];

export function HomePage() {
  const { isAuthenticated } = useAuth();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    getInitialSoundEnabled
  );
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    video.muted = !soundEnabled;
    video.volume = 0.7;

    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        if (soundEnabled) {
          setAutoplayBlocked(true);
          video.muted = true;
          void video.play().catch(() => {});
        }
      });
    }
  }, [soundEnabled]);

  useEffect(() => {
    if (!autoplayBlocked || !soundEnabled) {
      return;
    }
    const resumeAudio = () => {
      const video = videoRef.current;
      if (video) {
        video.muted = false;
        void video.play().catch(() => {});
      }
      setAutoplayBlocked(false);
    };
    window.addEventListener("pointerdown", resumeAudio, { once: true });
    window.addEventListener("keydown", resumeAudio, { once: true });
    return () => {
      window.removeEventListener("pointerdown", resumeAudio);
      window.removeEventListener("keydown", resumeAudio);
    };
  }, [autoplayBlocked, soundEnabled]);

  const handleToggleSound = () => {
    if (!soundEnabled) {
      try {
        window.localStorage.setItem(HOME_SOUND_STORAGE_KEY, "true");
      } catch {
        // Ignore storage errors
      }
      window.location.reload();
      return;
    }

    try {
      window.localStorage.setItem(HOME_SOUND_STORAGE_KEY, "false");
    } catch {
      // Ignore storage errors
    }
    setSoundEnabled(false);
    setAutoplayBlocked(false);
    if (videoRef.current) {
      videoRef.current.muted = true;
    }
  };

  return (
    <div className="relative isolate min-h-screen">
      {/* Sharp, unblurred fixed background video visible behind all sections */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-black"
      >
        <video
          ref={videoRef}
          src={homeVideo}
          autoPlay
          loop
          muted={!soundEnabled}
          playsInline
          preload="auto"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/25" />
      </div>

      {/* Sound toggle (default OFF) */}
      <div className="fixed bottom-5 left-5 z-40">
        <button
          type="button"
          onClick={handleToggleSound}
          aria-pressed={soundEnabled}
          aria-label={
            soundEnabled
              ? "Mute background video"
              : "Play background video with sound"
          }
          className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/95 px-4 py-2 text-xs font-semibold text-ink shadow-lg transition-colors hover:border-accent hover:text-accent"
        >
          <span aria-hidden="true">{soundEnabled ? "🔊" : "🔇"}</span>
          <span>
            {soundEnabled
              ? autoplayBlocked
                ? "Click anywhere to unmute"
                : "Sound: On"
              : "Sound: Off"}
          </span>
        </button>
      </div>

      {/* Hero Section: top-left intro over full-bleed sharp video */}
      <section className="relative mx-auto flex max-w-6xl items-start px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-12">
        <div className="max-w-2xl">
          <div className="flex items-center gap-3">
            <img
              src={logoImg}
              alt="Asmanjas logo"
              className="h-11 w-11 rounded-xl border border-white/30 object-cover shadow-md"
            />
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">
                Asmanjas
              </p>
              <p className="text-xs text-white/85">
                A creative space for writers and readers.
              </p>
            </div>
          </div>

          <h1 className="mt-5 font-serif text-3xl font-semibold leading-tight text-white drop-shadow sm:text-5xl">
            Where manuscripts, private journals, and published books live in one
            calm sanctuary.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-white/95 drop-shadow sm:text-lg">
            Asmanjas brings together a distraction-free rich-text studio,
            encrypted private diary, on-device voice dictation, opt-in AI
            editing, editorial publishing, and an open reading &amp; audiobook
            library—under one account.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/library">
              <Button size="lg">Explore Library</Button>
            </Link>
            <Link to={isAuthenticated ? "/dashboard" : "/register"}>
              <Button variant="secondary" size="lg">
                {isAuthenticated ? "Open Studio" : "Start Writing Free"}
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Content sections below with solid high-contrast cards over the live video */}
      <div className="space-y-20 pb-20">
        {/* What Is Asmanjas */}
        <section
          aria-labelledby="what-is-asmanjas"
          className="mx-auto max-w-6xl px-4 sm:px-6"
        >
          <div className="inline-block rounded-xl border border-border bg-surface/95 px-6 py-4 shadow-md">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">
              What is Asmanjas
            </p>
            <h2
              id="what-is-asmanjas"
              className="mt-1 font-serif text-2xl font-semibold text-ink sm:text-3xl"
            >
              One complete ecosystem for writing, publishing, and reading
            </h2>
          </div>

          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PLATFORM_FEATURES.map((feat) => (
              <div
                key={feat.title}
                className="rounded-xl border border-border bg-surface/95 p-6 shadow-md"
              >
                <h3 className="font-serif text-lg font-semibold text-ink">
                  {feat.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  {feat.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Why Choose Us */}
        <section
          aria-labelledby="why-choose-us"
          className="mx-auto max-w-6xl px-4 sm:px-6"
        >
          <div className="inline-block rounded-xl border border-border bg-surface/95 px-6 py-4 shadow-md">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">
              Why Choose Us
            </p>
            <h2
              id="why-choose-us"
              className="mt-1 font-serif text-2xl font-semibold text-ink sm:text-3xl"
            >
              Built around privacy, craft, and author control
            </h2>
          </div>

          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            {WHY_CHOOSE_US.map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-border bg-surface/95 p-6 shadow-md"
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                  {item.eyebrow}
                </p>
                <h3 className="mt-1.5 font-serif text-lg font-semibold text-ink">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Standard 3-Category Subscription Plan */}
        <section
          aria-labelledby="pricing-plans"
          className="mx-auto max-w-6xl px-4 sm:px-6"
        >
          <div className="mx-auto max-w-xl rounded-2xl border border-border bg-surface/95 px-6 py-5 text-center shadow-md">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">
              Subscription Plans
            </p>
            <h2
              id="pricing-plans"
              className="mt-1 font-serif text-2xl font-semibold text-ink sm:text-3xl"
            >
              Simple, transparent tiers for every writer
            </h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              Essential privacy, encrypted journaling, and local voice dictation
              are included free—never locked behind a paywall.
            </p>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-3">
            {SUBSCRIPTION_TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`flex flex-col justify-between rounded-2xl border p-7 shadow-lg ${
                  tier.featured
                    ? "border-accent bg-surface ring-1 ring-accent/40"
                    : "border-border bg-surface/95"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-xl font-semibold text-ink">
                      {tier.name}
                    </h3>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        tier.featured
                          ? "border-accent/40 bg-accent/10 text-accent"
                          : "border-border bg-surface-muted text-ink-muted"
                      }`}
                    >
                      {tier.badge}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="font-serif text-4xl font-bold text-ink">
                      {tier.price}
                    </span>
                    <span className="text-xs text-ink-muted">{tier.period}</span>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                    {tier.description}
                  </p>

                  <ul className="mt-6 space-y-2.5 border-t border-border pt-5 text-sm text-ink">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <span className="mt-0.5 text-accent">✓</span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8">
                  <Link
                    to={isAuthenticated ? "/plans" : "/register"}
                    className="block"
                  >
                    <Button
                      variant={tier.featured ? "primary" : "secondary"}
                      className="w-full"
                      size="lg"
                    >
                      {tier.cta}
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
