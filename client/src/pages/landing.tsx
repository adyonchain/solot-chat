import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { useWallet } from "@/lib/walletContext";
import { useT } from "@/lib/i18n";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { ArrowRight, MessageSquare, Shield, Sparkles, Wallet } from "lucide-react";

export default function Landing() {
  const [, setLocation] = useLocation();
  const { login, pubkey } = useWallet();
  const { t, lang, setLang } = useT();
  // Tracks whether the user clicked "login" on this page so we navigate to
  // /app once the wallet finishes authenticating. Without this, an existing
  // Privy session would auto-redirect users who only wanted to view the
  // landing.
  const pendingLoginRef = useRef(false);

  useEffect(() => {
    if (pubkey && pendingLoginRef.current) {
      pendingLoginRef.current = false;
      setLocation("/app");
    }
  }, [pubkey, setLocation]);

  function onLogin() {
    pendingLoginRef.current = true;
    // Privy ignores the arg; the dev wallet uses it as a placeholder email.
    login();
    // Navigation happens in the useEffect above once `pubkey` materializes,
    // which works for both the synchronous dev wallet and the async Privy flow.
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            <Logo size={32} className="cat-float" />
            <span className="font-semibold tracking-tight" data-testid="text-brand">
              {t("header.brand")}
            </span>
          </div>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <LangToggle lang={lang} setLang={setLang} label={t("header.lang")} />
            <span className="hidden sm:inline">{t("header.network")}</span>
            <span
              className="inline-block h-2 w-2 rounded-full bg-primary"
              style={{ boxShadow: "0 0 12px hsl(var(--primary))" }}
            />
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              "radial-gradient(60% 50% at 20% 0%, hsl(var(--accent) / 0.30), transparent 60%), radial-gradient(50% 40% at 90% 20%, hsl(var(--primary) / 0.22), transparent 70%)",
          }}
        />
        <div className="relative mx-auto max-w-6xl px-6 py-20 lg:py-28">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1 text-xs text-muted-foreground backdrop-blur">
                <Sparkles className="h-3 w-3 text-primary" />
                <span>{t("hero.badge")}</span>
              </div>
              <h1 className="text-[clamp(2rem,1.4rem+2.5vw,3.25rem)] font-semibold leading-[1.1] tracking-tight">
                <span className="bg-gradient-to-br from-primary to-accent bg-clip-text text-transparent">
                  {t("hero.title")}
                </span>
              </h1>
              <p className="mt-2 text-sm font-medium uppercase tracking-[0.18em] text-primary/80">
                {t("hero.tagline")}
              </p>
              <p className="mt-5 max-w-xl text-base text-muted-foreground">
                {t("hero.subtitle")}
              </p>

              <div className="mt-8 flex w-full max-w-md flex-col items-start gap-2">
                <Button
                  type="button"
                  size="lg"
                  onClick={onLogin}
                  className="h-12 gap-2 px-6 text-base glow-primary"
                  data-testid="button-login"
                >
                  {t("hero.cta")}
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <p className="text-xs text-muted-foreground">
                  {t("hero.cta.hint")}
                </p>
              </div>

              {pubkey && (
                <p className="mt-4 text-xs text-muted-foreground">
                  {t("hero.loggedAs")}{" "}
                  <span className="font-mono text-foreground">
                    {pubkey.slice(0, 6)}…{pubkey.slice(-4)}
                  </span>
                  . <a className="underline" href="#/app">{t("hero.openApp")} →</a>
                </p>
              )}
            </div>

            {/* Feature cards */}
            <div className="grid gap-4">
              <FeatureCard
                icon={<MessageSquare className="h-5 w-5" />}
                title={t("feature.nl.title")}
                body={t("feature.nl.body")}
              />
              <FeatureCard
                icon={<Shield className="h-5 w-5" />}
                title={t("feature.safety.title")}
                body={t("feature.safety.body")}
              />
              <FeatureCard
                icon={<Wallet className="h-5 w-5" />}
                title={t("feature.passport.title")}
                body={t("feature.passport.body")}
              />
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-6 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <div className="font-medium tracking-wide">{t("footer.left")}</div>
          <div className="font-mono">{t("footer.right")}</div>
        </div>
      </footer>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="feature-card rounded-xl border border-card-border p-5">
      <div className="mb-3 flex items-center">
        <span className="icon-bubble">{icon}</span>
      </div>
      <div className="text-base font-semibold">{title}</div>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
    </div>
  );
}

function LangToggle({
  lang,
  setLang,
  label,
}: {
  lang: "en" | "es";
  setLang: (l: "en" | "es") => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex items-center rounded-full border border-border bg-card/60 p-0.5 text-xs backdrop-blur"
    >
      <button
        type="button"
        onClick={() => setLang("en")}
        className={`rounded-full px-2.5 py-1 transition ${
          lang === "en"
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground"
        }`}
        aria-pressed={lang === "en"}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang("es")}
        className={`rounded-full px-2.5 py-1 transition ${
          lang === "es"
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground"
        }`}
        aria-pressed={lang === "es"}
      >
        ES
      </button>
    </div>
  );
}
