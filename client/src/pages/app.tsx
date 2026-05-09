import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useWallet } from "@/lib/walletContext";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import {
  AlertTriangle,
  Check,
  Copy,
  Droplets,
  ExternalLink,
  Loader2,
  LogOut,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { ChatResponse, Passport, SafetyReport } from "@shared/schema";

type Bubble = {
  id: string;
  role: "user" | "assistant";
  text: string;
  payload?: ChatResponse["data"];
  pendingId?: string; // links to a write action awaiting confirmation
  status?: "pending" | "approved" | "rejected" | "sent";
  signature?: string;
};

export default function AppPage() {
  const wallet = useWallet();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { t, lang } = useT();
  const qc = useQueryClient();
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const samplePrompts = useMemo(
    () => [
      t("app.chat.suggest.balance"),
      t("app.chat.suggest.recent"),
      t("app.chat.suggest.passport"),
    ],
    [t, lang]
  );

  // Redirect to landing if not logged in
  useEffect(() => {
    if (wallet.ready && !wallet.pubkey) setLocation("/");
  }, [wallet.ready, wallet.pubkey, setLocation]);

  // Initial greeting (re-renders when language changes if it's still the only bubble)
  useEffect(() => {
    if (!wallet.pubkey) return;
    setBubbles((prev) => {
      if (prev.length === 0) {
        return [{ id: "welcome", role: "assistant", text: t("app.welcome") }];
      }
      // If the only bubble is the welcome one, swap its text on language change
      if (prev.length === 1 && prev[0].id === "welcome") {
        return [{ ...prev[0], text: t("app.welcome") }];
      }
      return prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet.pubkey, lang]);

  // Always-on side panel data
  const balanceQ = useQuery<{ balanceSol: number }>({
    queryKey: ["/api/wallet", wallet.pubkey, "balance"],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/wallet/${wallet.pubkey}/balance`);
      return r.json();
    },
    enabled: !!wallet.pubkey,
    refetchInterval: 15000,
  });

  const passportQ = useQuery<{ passport: Passport | null }>({
    queryKey: ["/api/passport", wallet.pubkey],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/passport/${wallet.pubkey}`);
      return r.json();
    },
    enabled: !!wallet.pubkey,
  });

  const initPassport = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", `/api/passport/${wallet.pubkey}/init`, {});
      return r.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/passport", wallet.pubkey] });
      toast({
        title: t("app.side.passport.toast.title"),
        description: t("app.side.passport.toast.body"),
      });
    },
  });

  const recordAction = useMutation({
    mutationFn: async (vars: { action: string; safetyScore: number; recipient?: string }) => {
      const r = await apiRequest("POST", `/api/passport/${wallet.pubkey}/record`, vars);
      return r.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/passport", wallet.pubkey] });
    },
  });

  // Send chat message
  const chatMut = useMutation({
    mutationFn: async (message: string): Promise<ChatResponse> => {
      const r = await apiRequest("POST", "/api/chat", {
        message,
        walletPubkey: wallet.pubkey,
        balanceSol: balanceQ.data?.balanceSol ?? 0,
        lang,
      });
      return r.json();
    },
    onSuccess: (data) => {
      const id = crypto.randomUUID();
      const bubble: Bubble = {
        id,
        role: "assistant",
        text: data.reply,
        payload: data.data,
        pendingId: data.intent.type === "send_sol" ? id : undefined,
        status: data.intent.type === "send_sol" ? "pending" : undefined,
      };
      setBubbles((prev) => [...prev, bubble]);
    },
    onError: (err: any) => {
      toast({
        title: t("app.chat.error.title"),
        description: String(err?.message || err),
        variant: "destructive",
      });
    },
  });

  // Auto-scroll
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [bubbles]);

  function submit(text?: string) {
    const value = (text ?? input).trim();
    if (!value || chatMut.isPending) return;
    setBubbles((prev) => [...prev, { id: crypto.randomUUID(), role: "user", text: value }]);
    setInput("");
    chatMut.mutate(value);
  }

  async function approveTransfer(b: Bubble) {
    const transfer = b.payload?.pendingTransfer;
    if (!transfer) return;
    setBubbles((prev) => prev.map((x) => (x.id === b.id ? { ...x, status: "approved" } : x)));
    try {
      const sig = await wallet.sendSol(transfer.to, transfer.amount);
      await recordAction.mutateAsync({
        action: `Sent ${transfer.amount} SOL to ${transfer.to.slice(0, 6)}…`,
        safetyScore: transfer.safety.score,
        recipient: transfer.to,
      });
      qc.invalidateQueries({ queryKey: ["/api/wallet", wallet.pubkey, "balance"] });
      setBubbles((prev) =>
        prev.map((x) =>
          x.id === b.id ? { ...x, status: "sent", signature: sig } : x
        )
      );
      setBubbles((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: t("app.chat.done").replace("{sig}", sig.slice(0, 12)),
        },
      ]);
    } catch (err: any) {
      setBubbles((prev) => prev.map((x) => (x.id === b.id ? { ...x, status: "rejected" } : x)));
      toast({
        title: t("app.transfer.failed.title"),
        description: String(err?.message || err),
        variant: "destructive",
      });
    }
  }

  function rejectTransfer(b: Bubble) {
    setBubbles((prev) => prev.map((x) => (x.id === b.id ? { ...x, status: "rejected" } : x)));
    setBubbles((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "assistant", text: t("app.chat.cancelled") },
    ]);
  }

  if (!wallet.pubkey) return null;
  const short = `${wallet.pubkey.slice(0, 6)}…${wallet.pubkey.slice(-4)}`;

  return (
    <div className="app-shell min-h-dvh bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border bg-background/70 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3">
          <a href="#/" className="flex items-center gap-2">
            <Logo size={24} />
            <span className="font-semibold tracking-tight">Solot Chat</span>
          </a>
          <div className="flex items-center gap-3">
            <Badge variant="secondary" className="pill-glow gap-1.5">
              <span
                className="h-1.5 w-1.5 rounded-full bg-primary"
                style={{ boxShadow: "0 0 8px hsl(var(--primary))" }}
              />
              devnet
            </Badge>
            <button
              className="hidden items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1 text-xs sm:flex hover-elevate"
              onClick={() => {
                navigator.clipboard?.writeText(wallet.pubkey!);
                toast({
                  title: t("app.header.copied.title"),
                  description: t("app.header.copied.body"),
                });
              }}
              data-testid="button-copy-pubkey"
            >
              <span className="font-mono">{short}</span>
              <Copy className="h-3 w-3 text-muted-foreground" />
            </button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                wallet.logout();
                setLocation("/");
              }}
              data-testid="button-logout"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-[1fr_320px]">
        {/* Chat column */}
        <section className="picnic-card flex min-h-[70dvh] flex-col rounded-lg border border-card-border">
          <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5" data-testid="container-chat">
            {bubbles.map((b) => (
              <ChatBubble
                key={b.id}
                bubble={b}
                onApprove={() => approveTransfer(b)}
                onReject={() => rejectTransfer(b)}
              />
            ))}
            {chatMut.isPending && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> {t("app.chat.thinking")}
              </div>
            )}
          </div>

          <div className="border-t border-card-border p-4">
            {bubbles.length <= 1 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {samplePrompts.map((p, i) => (
                  <button
                    key={`${lang}-${i}`}
                    onClick={() => submit(p)}
                    className="rounded-full border border-border bg-background px-3 py-1 text-xs text-muted-foreground hover-elevate"
                    data-testid={`button-suggest-${i}`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
              className="flex items-center gap-2"
            >
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t("app.chat.placeholder")}
                className="h-11"
                data-testid="input-chat"
                autoFocus
              />
              <Button
                type="submit"
                size="lg"
                className="h-11 gap-2"
                disabled={!input.trim() || chatMut.isPending}
                data-testid="button-send"
              >
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </section>

        {/* Side panel */}
        <aside className="space-y-4">
          <div className="picnic-card rounded-lg border border-card-border p-5">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">{t("app.side.balance.label")}</div>
            <div className="mt-2 flex items-baseline gap-2">
              {balanceQ.isLoading ? (
                <Skeleton className="h-8 w-24" />
              ) : (
                <span className="text-2xl font-semibold tabular-nums" data-testid="text-balance">
                  {(balanceQ.data?.balanceSol ?? 0).toFixed(4)}
                </span>
              )}
              <span className="text-sm text-muted-foreground">SOL</span>
            </div>
            <Separator className="my-4" />
            <div className="flex flex-col gap-2">
              <Button
                variant="secondary"
                size="sm"
                className="justify-start gap-2"
                onClick={async () => {
                  try {
                    await wallet.airdrop();
                    qc.invalidateQueries({ queryKey: ["/api/wallet", wallet.pubkey, "balance"] });
                    toast({
                      title: t("airdrop.confirmed.title"),
                      description: t("airdrop.confirmed.body"),
                    });
                  } catch (e: any) {
                    if (e?.code === "RATE_LIMITED") {
                      const faucetUrl = wallet.pubkey
                        ? `https://faucet.solana.com/?address=${wallet.pubkey}&amount=1&cluster=devnet`
                        : "https://faucet.solana.com";
                      toast({
                        title: t("airdrop.ratelimit.title"),
                        description: t("airdrop.ratelimit.body"),
                        action: (
                          <ToastAction
                            altText={t("airdrop.ratelimit.cta")}
                            onClick={() => window.open(faucetUrl, "_blank", "noopener,noreferrer")}
                            data-testid="button-open-faucet"
                          >
                            {t("airdrop.ratelimit.cta")}
                          </ToastAction>
                        ),
                      });
                    } else {
                      toast({
                        title: t("airdrop.failed.title"),
                        description: e?.message || t("airdrop.failed.body"),
                        variant: "destructive",
                      });
                    }
                  }
                }}
                data-testid="button-airdrop"
              >
                <Droplets className="h-4 w-4" />
                {t("app.side.airdrop.cta")}
              </Button>
              <a
                href={`https://explorer.solana.com/address/${wallet.pubkey}?cluster=devnet`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-xs text-muted-foreground underline-offset-4 hover:underline"
                data-testid="link-explorer"
              >
                <ExternalLink className="h-3 w-3" />
                {t("app.side.explorer")}
              </a>
            </div>
          </div>

          <div className="picnic-card rounded-lg border border-card-border p-5">
            <div className="flex items-center justify-between">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">{t("app.side.passport.label")}</div>
              {passportQ.data?.passport && (
                <Badge variant="outline" className="gap-1">
                  <ShieldCheck className="h-3 w-3 text-primary" />
                  {passportQ.data.passport.safetyScore}/100
                </Badge>
              )}
            </div>
            {passportQ.isLoading ? (
              <Skeleton className="mt-3 h-16 w-full" />
            ) : passportQ.data?.passport ? (
              <div className="mt-3 space-y-2 text-sm">
                <div className="text-muted-foreground">{t("app.side.passport.lastAction")}</div>
                <div className="font-medium" data-testid="text-passport-last-action">
                  {passportQ.data.passport.lastAction || "—"}
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <p className="text-sm text-muted-foreground">
                  {t("app.side.passport.intro")} <span className="font-mono">init_passport</span>.
                </p>
                <Button
                  size="sm"
                  className="w-full gap-2"
                  onClick={() => initPassport.mutate()}
                  disabled={initPassport.isPending}
                  data-testid="button-init-passport"
                >
                  {initPassport.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {t("app.side.passport.init")}
                </Button>
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}

function ChatBubble({
  bubble,
  onApprove,
  onReject,
}: {
  bubble: Bubble;
  onApprove: () => void;
  onReject: () => void;
}) {
  const { t } = useT();
  const isUser = bubble.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-lg px-4 py-3 text-sm ${
          isUser ? "bubble-user" : "bubble-assistant"
        }`}
      >
        <p className="leading-relaxed" data-testid={`text-message-${bubble.role}`}>
          {bubble.text}
        </p>

        {bubble.payload?.balanceSol !== undefined && (
          <div className="mt-3 rounded-md bg-background/40 p-3 text-foreground">
            <div className="text-xs text-muted-foreground">{t("app.bubble.balance")}</div>
            <div className="text-lg font-semibold tabular-nums">
              {bubble.payload.balanceSol.toFixed(4)} SOL
            </div>
          </div>
        )}

        {bubble.payload?.recentTxs && bubble.payload.recentTxs.length > 0 && (
          <div className="mt-3 space-y-2">
            {bubble.payload.recentTxs.map((tx) => (
              <div
                key={tx.signature}
                className="rounded-md bg-background/40 p-3 text-xs text-foreground"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono">{tx.signature.slice(0, 8)}…{tx.signature.slice(-6)}</span>
                  <span
                    className={`tabular-nums ${
                      tx.lamportDelta < 0 ? "text-destructive" : "text-primary"
                    }`}
                  >
                    {(tx.lamportDelta / 1e9).toFixed(4)} SOL
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-muted-foreground">
                  <span>
                    {tx.counterparty
                      ? `${t("app.bubble.with")} ${tx.counterparty.slice(0, 6)}…${tx.counterparty.slice(-4)}`
                      : "—"}
                  </span>
                  <a
                    href={`https://explorer.solana.com/tx/${tx.signature}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
                  >
                    {t("app.bubble.explorer")} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}

        {bubble.payload?.pendingTransfer && bubble.status !== "rejected" && (
          <PendingTransferCard
            transfer={bubble.payload.pendingTransfer}
            status={bubble.status}
            signature={bubble.signature}
            onApprove={onApprove}
            onReject={onReject}
          />
        )}
      </div>
    </div>
  );
}

function PendingTransferCard({
  transfer,
  status,
  signature,
  onApprove,
  onReject,
}: {
  transfer: { amount: number; to: string; safety: SafetyReport };
  status?: Bubble["status"];
  signature?: string;
  onApprove: () => void;
  onReject: () => void;
}) {
  const { t } = useT();
  const safety = transfer.safety;
  const riskLabel =
    safety.level === "low"
      ? t("app.transfer.risk.low")
      : safety.level === "medium"
      ? t("app.transfer.risk.medium")
      : t("app.transfer.risk.high");
  const tone =
    safety.level === "low"
      ? "border-primary/40 bg-primary/5 text-primary"
      : safety.level === "medium"
      ? "border-chart-3/40 bg-chart-3/5 text-chart-3"
      : "border-destructive/40 bg-destructive/5 text-destructive";

  return (
    <div className="mt-4 rounded-md border border-border bg-background p-4 text-foreground">
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-wide text-muted-foreground">{t("app.transfer.pending")}</div>
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${tone}`}>
          {safety.level === "high" ? (
            <AlertTriangle className="h-3 w-3" />
          ) : (
            <ShieldCheck className="h-3 w-3" />
          )}
          {riskLabel} · {safety.score}/100
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div>
          <div className="text-xs text-muted-foreground">{t("app.transfer.amount")}</div>
          <div className="font-semibold tabular-nums">{transfer.amount} SOL</div>
        </div>
        <div className="text-right">
          <div className="text-xs text-muted-foreground">{t("app.transfer.to")}</div>
          <div className="font-mono text-xs">
            {transfer.to.slice(0, 6)}…{transfer.to.slice(-6)}
          </div>
        </div>
      </div>

      {safety.flags.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
          {safety.flags.map((f) => (
            <li key={f} className="flex items-start gap-2">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-current" />
              <span>{f}</span>
            </li>
          ))}
        </ul>
      )}

      {status === "sent" && signature ? (
        <div className="mt-4 flex items-center justify-between rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-primary">
          <span className="inline-flex items-center gap-1">
            <Check className="h-3 w-3" /> {t("app.transfer.sent")}
          </span>
          <a
            href={`https://explorer.solana.com/tx/${signature}?cluster=devnet`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
          >
            {t("app.transfer.view")} <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      ) : status === "approved" ? (
        <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> {t("app.transfer.sending")}
        </div>
      ) : (
        <div className="mt-4 flex gap-2">
          <Button size="sm" className="flex-1 gap-2" onClick={onApprove} data-testid="button-approve-transfer">
            <Check className="h-4 w-4" /> {t("app.transfer.approve")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="flex-1"
            onClick={onReject}
            data-testid="button-reject-transfer"
          >
            {t("app.transfer.cancel")}
          </Button>
        </div>
      )}
    </div>
  );
}
