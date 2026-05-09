import { createContext, useContext, useEffect, useState } from "react";

/**
 * Tiny i18n provider — no external dependency. Stores the chosen language in
 * localStorage under "scc.lang" so it survives reloads.
 *
 * Usage:
 *   const { t, lang, setLang } = useT();
 *   <p>{t("landing.subtitle")}</p>
 */

export type Lang = "en" | "es";

type Dict = Record<string, string>;

const en: Dict = {
  // Header
  "header.brand": "Solot Chat",
  "header.network": "devnet",
  "header.lang": "Language",

  // Hero
  "hero.badge": "Dev3pack Global Hackathon · Web3 + AI",
  "hero.title": "Solot Chat",
  "hero.tagline": "Meet Solot, your Solana copilot.",
  "hero.subtitle":
    "Log in with your email, get a Solana devnet wallet, and ask in plain English. Every transaction is explained in human language and checked for risk before you sign — so you understand what you're signing, not just blind-click an opaque hash.",
  "hero.email.placeholder": "you@example.com",
  "hero.cta": "Log in",
  "hero.cta.hint": "Email or connect your Solana wallet",
  "hero.loggedAs": "Already logged in as",
  "hero.openApp": "Open the app",

  // Feature cards
  "feature.nl.title": "Natural-language wallet",
  "feature.nl.body":
    "“What's my balance?”, “Show my last 5 transactions”, “Send 0.01 SOL to …”. The copilot translates intent into Solana RPC calls.",
  "feature.safety.title": "Plain-English safety check",
  "feature.safety.body":
    "Before you sign, see a one-paragraph explanation, the share of your balance moving, and whether the address is new for you.",
  "feature.passport.title": "On-chain passport",
  "feature.passport.body":
    "A tiny Anchor program stores your last action and a safety score per wallet — your portable on-chain history.",

  // Footer
  "footer.left": "adyonchain  ·  Dev3pack Global Hackathon  ·  2026",
  "footer.right": "devnet · v0.1",

  // Airdrop
  "airdrop.confirmed.title": "Airdrop confirmed",
  "airdrop.confirmed.body": "+1 devnet SOL",
  "airdrop.ratelimit.title": "Devnet faucet is rate-limited",
  "airdrop.ratelimit.body": "The public devnet RPC is busy (this is common on weekends). Use the official faucet — it has its own quota.",
  "airdrop.ratelimit.cta": "Open faucet",
  "airdrop.failed.title": "Airdrop failed",
  "airdrop.failed.body": "Devnet faucet may be unavailable. Try again in a moment.",

  // App page — chat
  "app.welcome": "Welcome. I'm your Solana copilot. Ask me anything — I can read your devnet wallet and help you send SOL safely. Try one of the suggestions below.",
  "app.chat.thinking": "Thinking…",
  "app.chat.placeholder": "Ask anything — e.g., \"send 0.01 SOL to <address>\"",
  "app.chat.error.title": "Chat error",
  "app.chat.suggest.balance": "What's my balance?",
  "app.chat.suggest.recent": "Show my last 5 transactions",
  "app.chat.suggest.passport": "Explain my passport",
  "app.chat.cancelled": "Got it — I won't send anything.",
  "app.chat.done": "Done. Signature: {sig}… You can verify it on the Solana explorer.",

  // App page — header
  "app.header.copied.title": "Copied",
  "app.header.copied.body": "Wallet address copied",

  // App page — sidebar
  "app.side.balance.label": "Devnet balance",
  "app.side.airdrop.cta": "Request 1 SOL airdrop",
  "app.side.explorer": "View on Solana Explorer",
  "app.side.passport.label": "Passport",
  "app.side.passport.lastAction": "Last action",
  "app.side.passport.intro": "Initialize your on-chain action log. Calls",
  "app.side.passport.init": "Initialize passport",
  "app.side.passport.toast.title": "Passport initialized",
  "app.side.passport.toast.body": "Your on-chain action log is ready.",

  // App page — transfer card
  "app.transfer.pending": "Pending transfer",
  "app.transfer.amount": "Amount",
  "app.transfer.to": "To",
  "app.transfer.risk.low": "low risk",
  "app.transfer.risk.medium": "medium risk",
  "app.transfer.risk.high": "high risk",
  "app.transfer.sent": "Sent",
  "app.transfer.view": "view",
  "app.transfer.sending": "Sending…",
  "app.transfer.approve": "Approve & sign",
  "app.transfer.cancel": "Cancel",
  "app.transfer.failed.title": "Transaction failed",

  // App page — chat result cards
  "app.bubble.balance": "Balance",
  "app.bubble.with": "with",
  "app.bubble.explorer": "explorer",
};

const es: Dict = {
  // Header
  "header.brand": "Solot Chat",
  "header.network": "devnet",
  "header.lang": "Idioma",

  // Hero
  "hero.badge": "Dev3pack Global Hackathon · Web3 + IA",
  "hero.title": "Solot Chat",
  "hero.tagline": "Conoce a Solot, tu copiloto de Solana.",
  "hero.subtitle":
    "Inicia sesión con tu correo, recibe una wallet de Solana devnet, y pregunta en lenguaje natural. Cada transacción se explica en palabras humanas y se revisa por riesgo antes de firmar — para que entiendas qué estás firmando, no solo aprobar un hash opaco.",
  "hero.email.placeholder": "tucorreo@ejemplo.com",
  "hero.cta": "Iniciar sesión",
  "hero.cta.hint": "Correo o conecta tu wallet de Solana",
  "hero.loggedAs": "Ya tienes sesión como",
  "hero.openApp": "Abrir la app",

  // Feature cards
  "feature.nl.title": "Wallet en lenguaje natural",
  "feature.nl.body":
    "“¿Cuál es mi saldo?”, “Muéstrame mis últimas 5 transacciones”, “Envía 0.01 SOL a …”. El copiloto traduce intención a llamadas RPC de Solana.",
  "feature.safety.title": "Chequeo de seguridad en español",
  "feature.safety.body":
    "Antes de firmar, ves una explicación de un párrafo, el porcentaje de tu saldo que se mueve, y si la dirección es nueva para ti.",
  "feature.passport.title": "Pasaporte on-chain",
  "feature.passport.body":
    "Un programa pequeño de Anchor guarda tu última acción y un puntaje de seguridad por wallet — tu historia portable en cadena.",

  // Footer
  "footer.left": "adyonchain  ·  Dev3pack Global Hackathon  ·  2026",
  "footer.right": "devnet · v0.1",

  // Airdrop
  "airdrop.confirmed.title": "Airdrop recibido",
  "airdrop.confirmed.body": "+1 SOL en devnet",
  "airdrop.ratelimit.title": "El faucet de devnet está saturado",
  "airdrop.ratelimit.body": "El RPC público de devnet está ocupado (es común los fines de semana). Usa el faucet oficial — tiene su propia cuota.",
  "airdrop.ratelimit.cta": "Abrir faucet",
  "airdrop.failed.title": "No se pudo hacer el airdrop",
  "airdrop.failed.body": "El faucet de devnet puede no estar disponible. Intenta de nuevo en un momento.",

  // App page — chat
  "app.welcome": "Bienvenida. Soy tu copiloto de Solana. Pregúntame lo que quieras — puedo leer tu wallet de devnet y ayudarte a enviar SOL de forma segura. Prueba una de las sugerencias de abajo.",
  "app.chat.thinking": "Pensando…",
  "app.chat.placeholder": "Pregúntame algo — ej., \"envía 0.01 SOL a <dirección>\"",
  "app.chat.error.title": "Error en el chat",
  "app.chat.suggest.balance": "¿Cuál es mi saldo?",
  "app.chat.suggest.recent": "Muéstrame mis últimas 5 transacciones",
  "app.chat.suggest.passport": "Explícame mi pasaporte",
  "app.chat.cancelled": "Entendido — no enviaré nada.",
  "app.chat.done": "Listo. Firma: {sig}… Puedes verificarla en el Solana Explorer.",

  // App page — header
  "app.header.copied.title": "Copiada",
  "app.header.copied.body": "Dirección de wallet copiada",

  // App page — sidebar
  "app.side.balance.label": "Saldo en devnet",
  "app.side.airdrop.cta": "Solicitar airdrop de 1 SOL",
  "app.side.explorer": "Ver en Solana Explorer",
  "app.side.passport.label": "Pasaporte",
  "app.side.passport.lastAction": "Última acción",
  "app.side.passport.intro": "Inicializa tu registro de acciones on-chain. Llama a",
  "app.side.passport.init": "Inicializar pasaporte",
  "app.side.passport.toast.title": "Pasaporte inicializado",
  "app.side.passport.toast.body": "Tu registro de acciones on-chain está listo.",

  // App page — transfer card
  "app.transfer.pending": "Transferencia pendiente",
  "app.transfer.amount": "Cantidad",
  "app.transfer.to": "Para",
  "app.transfer.risk.low": "riesgo bajo",
  "app.transfer.risk.medium": "riesgo medio",
  "app.transfer.risk.high": "riesgo alto",
  "app.transfer.sent": "Enviada",
  "app.transfer.view": "ver",
  "app.transfer.sending": "Enviando…",
  "app.transfer.approve": "Aprobar y firmar",
  "app.transfer.cancel": "Cancelar",
  "app.transfer.failed.title": "La transacción falló",

  // App page — chat result cards
  "app.bubble.balance": "Saldo",
  "app.bubble.with": "con",
  "app.bubble.explorer": "explorer",
};

const dictionaries: Record<Lang, Dict> = { en, es };

type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;
};

const I18nContext = createContext<Ctx | null>(null);

const STORAGE_KEY = "scc.lang";

function detectInitial(): Lang {
  if (typeof window === "undefined") return "en";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "es") return saved;
  } catch {
    // localStorage may be blocked in some embedded contexts — fall through.
  }
  const nav = (navigator?.language ?? "en").toLowerCase();
  return nav.startsWith("es") ? "es" : "en";
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => detectInitial());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore — non-fatal
    }
    document.documentElement.lang = lang;
  }, [lang]);

  function t(key: string): string {
    return dictionaries[lang][key] ?? dictionaries.en[key] ?? key;
  }

  return (
    <I18nContext.Provider value={{ lang, setLang: setLangState, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useT(): Ctx {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useT must be used inside <I18nProvider>");
  return ctx;
}
