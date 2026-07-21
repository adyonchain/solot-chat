import Anthropic from "@anthropic-ai/sdk";
import type { ChatIntent, SafetyReport } from "@shared/schema";
import { isValidPubkey } from "./solana";

// We keep two layers:
//   1) An LLM-backed parser (Claude) that converts free-form text into a strict ChatIntent.
//   2) A regex fallback so the demo runs end-to-end even without an API key.
// The fallback also acts as a safety net if the model returns something unparseable.

function systemPromptFor(lang: "en" | "es"): string {
  const replyLang =
    lang === "es"
      ? "For smalltalk replies, respond in natural Spanish (es-419, neutral Latin American)."
      : "For smalltalk replies, respond in natural English.";
  return `You are Solot, a chat assistant inside a Solana devnet wallet app called "Solot Chat".
The user is logged in with an embedded wallet (Solana devnet). Your job is to translate the user's
message into ONE structured action. You never invent addresses or amounts.

Allowed actions (return EXACTLY one via the structured output tool):
- check_balance — when the user wants to see their SOL balance
- show_recent_txs — when the user wants to see recent transactions (limit 1-20, default 5)
- explain_passport — when the user asks about their on-chain "passport" or last action log
- send_sol — only when the user explicitly states an amount AND a destination address (base58, 32-44 chars). Never guess.
- smalltalk — for greetings, thanks, or anything outside the scope above. Provide a short helpful reply.

If the user wants to send SOL but did not provide a valid address or amount, return smalltalk and
politely ask for the missing field.

${replyLang}`;
}

const TOOL: Anthropic.Tool = {
  name: "respond",
  description: "Return a single structured intent for the user's message.",
  input_schema: {
    type: "object",
    properties: {
      type: {
        type: "string",
        enum: ["check_balance", "show_recent_txs", "explain_passport", "send_sol", "smalltalk"],
      },
      limit: { type: "number", description: "For show_recent_txs only (1-20)." },
      amount: { type: "number", description: "For send_sol only — SOL amount." },
      to: { type: "string", description: "For send_sol only — base58 recipient pubkey." },
      reply: { type: "string", description: "For smalltalk — the assistant's short reply." },
    },
    required: ["type"],
  },
};

// Anthropic model ID. Note: real model IDs use hyphens ("claude-sonnet-4-6"),
// not underscores — an invalid ID makes every API call fail silently and the
// app permanently falls back to the regex parser.
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";

let _client: Anthropic | null = null;
function client(): Anthropic | null {
  if (_client) return _client;
  // Anthropic() reads ANTHROPIC_API_KEY from env. If missing, return null so we fallback.
  if (!process.env.ANTHROPIC_API_KEY) return null;
  _client = new Anthropic();
  return _client;
}

export async function parseIntent(message: string, lang: "en" | "es" = "en"): Promise<ChatIntent> {
  const c = client();
  if (c) {
    try {
      const resp = await c.messages.create({
        model: MODEL,
        max_tokens: 512,
        system: systemPromptFor(lang),
        tools: [TOOL],
        tool_choice: { type: "tool", name: "respond" },
        messages: [{ role: "user", content: message }],
      });
      const tool = resp.content.find((b) => b.type === "tool_use");
      if (tool && tool.type === "tool_use") {
        const parsed = normalizeIntent(tool.input as Record<string, unknown>, lang);
        if (parsed) return parsed;
      }
    } catch (err) {
      console.error("[llm] parseIntent failed, falling back:", err);
    }
  }
  return fallbackIntent(message, lang);
}

function normalizeIntent(raw: Record<string, unknown>, lang: "en" | "es" = "en"): ChatIntent | null {
  const type = raw.type as string;
  switch (type) {
    case "check_balance":
      return { type: "check_balance" };
    case "show_recent_txs": {
      const limit = Math.min(20, Math.max(1, Math.round(Number(raw.limit) || 5)));
      return { type: "show_recent_txs", limit };
    }
    case "explain_passport":
      return { type: "explain_passport" };
    case "send_sol": {
      const amount = Number(raw.amount);
      const to = String(raw.to || "");
      if (!Number.isFinite(amount) || amount <= 0 || !isValidPubkey(to)) {
        return {
          type: "smalltalk",
          reply:
            lang === "es"
              ? "Necesito una dirección de Solana válida y una cantidad positiva de SOL para enviar. Prueba: \"envía 0.05 SOL a <dirección>\"."
              : "I need both a valid Solana address and a positive SOL amount to send. Try: \"send 0.05 SOL to <address>\".",
        };
      }
      return { type: "send_sol", amount, to };
    }
    case "smalltalk": {
      const fallback = lang === "es"
        ? "¿En qué te puedo ayudar con tu wallet de Solana?"
        : "How can I help with your Solana wallet?";
      return { type: "smalltalk", reply: String(raw.reply || fallback) };
    }
    default:
      return null;
  }
}

// Lightweight regex-based parser used when no API key is present.
export function fallbackIntent(message: string, lang: "en" | "es" = "en"): ChatIntent {
  const m = message.trim().toLowerCase();

  // Balance
  if (/\b(balance|saldo|cu[aá]nto sol|how much sol|how much do i have|cu[aá]nto tengo)\b/.test(m)) {
    return { type: "check_balance" };
  }
  // Recent txs
  if (/\b(recent|last|history|transactions?|txs?|recientes?|últimas?|ultima(s)?|historial|transacci(o|ó)n(es)?)\b/.test(m)) {
    const num = m.match(/\b(\d{1,2})\b/);
    const limit = num ? Math.min(20, Math.max(1, parseInt(num[1], 10))) : 5;
    return { type: "show_recent_txs", limit };
  }
  // Passport
  if (/\b(passport|pasaporte|profile|perfil|last action|última acción|ultima acci(o|ó)n)\b/.test(m)) {
    return { type: "explain_passport" };
  }

  // send X SOL to <addr>  /  envía X SOL a <addr>
  const send = message.match(/(?:send|env[ií]a|enviar|manda|mandar)\s+([0-9]*\.?[0-9]+)\s*sol\s+(?:to|a|para)\s+([1-9A-HJ-NP-Za-km-z]{32,44})/i);
  if (send) {
    const amount = parseFloat(send[1]);
    const to = send[2];
    if (isValidPubkey(to) && amount > 0) {
      return { type: "send_sol", amount, to };
    }
  }

  return {
    type: "smalltalk",
    reply:
      lang === "es"
        ? "Puedo revisar tu saldo, mostrar transacciones recientes, explicar tu pasaporte, o enviar SOL en devnet. Prueba: \"¿cuál es mi saldo?\" o \"envía 0.01 SOL a <dirección>\"."
        : "I can check your balance, show recent transactions, explain your passport, or send SOL on devnet. Try: \"what's my balance?\" or \"send 0.01 SOL to <address>\".",
  };
}

// LLM-generated explanation for write actions. Falls back to a deterministic template.
export async function explainTransfer(args: {
  amount: number;
  to: string;
  balanceSol: number;
  shareOfBalance: number;
  recipientIsKnown: boolean;
  lang?: "en" | "es";
}): Promise<string> {
  const { amount, to, balanceSol, shareOfBalance, recipientIsKnown } = args;
  const lang: "en" | "es" = args.lang === "es" ? "es" : "en";
  const c = client();

  const facts = [
    `Action: Send ${amount} SOL on Solana devnet.`,
    `Recipient: ${to}.`,
    `Current wallet balance: ${balanceSol.toFixed(4)} SOL.`,
    `Transfer is ${(shareOfBalance * 100).toFixed(1)}% of current balance.`,
    recipientIsKnown
      ? `Recipient appears in user's recent transaction history.`
      : `Recipient has NOT appeared in user's recent transaction history.`,
  ].join("\n");

  const systemEN =
    "You write a single short paragraph (<=3 sentences) explaining a pending Solana transaction in plain English for a non-technical user. Be calm, factual, and mention any risk signals briefly. Do not invent details beyond the facts provided. Never recommend approving — describe only.";
  const systemES =
    "Escribe un solo párrafo corto (<=3 oraciones) explicando una transacción pendiente de Solana en español claro para una persona no técnica. Sé sereno, factual y menciona brevemente las señales de riesgo. No inventes detalles más allá de los hechos provistos. Nunca recomiendes aprobar — solo describe.";

  if (c) {
    try {
      const resp = await c.messages.create({
        model: MODEL,
        max_tokens: 260,
        system: lang === "es" ? systemES : systemEN,
        messages: [{ role: "user", content: facts }],
      });
      const text = resp.content
        .filter((b) => b.type === "text")
        .map((b) => (b as { text: string }).text)
        .join(" ")
        .trim();
      if (text) return text;
    } catch (err) {
      console.error("[llm] explainTransfer failed, falling back:", err);
    }
  }

  // Deterministic fallback explanation.
  const sharePct = (shareOfBalance * 100).toFixed(1);
  if (lang === "es") {
    const risk = !recipientIsKnown
      ? " El destinatario es nuevo para esta wallet."
      : " Ya has enviado a esta dirección antes.";
    return `Estás a punto de enviar ${amount} SOL en Solana devnet a ${to.slice(0, 6)}…${to.slice(-4)} — alrededor del ${sharePct}% de tu saldo actual.${risk} Revisa con calma antes de aprobar.`;
  }
  const risk = !recipientIsKnown
    ? " The recipient is new for this wallet."
    : " You have sent to this address before.";
  return `You are about to send ${amount} SOL on Solana devnet to ${to.slice(0, 6)}…${to.slice(-4)} — about ${sharePct}% of your current balance.${risk} Review carefully before approving.`;
}

export function computeSafety(args: {
  amount: number;
  balanceSol: number;
  recipientIsKnown: boolean;
}): SafetyReport {
  const { amount, balanceSol, recipientIsKnown } = args;
  const share = balanceSol > 0 ? amount / balanceSol : 1;
  const flags: string[] = [];
  let score = 100;

  if (share > 0.5) {
    flags.push(`Transfer is ${(share * 100).toFixed(0)}% of your balance`);
    score -= 35;
  } else if (share > 0.2) {
    flags.push(`Transfer is ${(share * 100).toFixed(0)}% of your balance`);
    score -= 15;
  }
  if (!recipientIsKnown) {
    flags.push("Recipient is new for this wallet");
    score -= 20;
  }
  if (amount > 1) {
    flags.push("Amount is large for devnet");
    score -= 10;
  }
  if (balanceSol === 0) {
    flags.push("Wallet has no SOL — transaction will fail");
    score -= 30;
  }

  score = Math.max(0, Math.min(100, score));
  const level: SafetyReport["level"] = score >= 75 ? "low" : score >= 45 ? "medium" : "high";

  return {
    level,
    score,
    flags,
    explanation: "", // filled in by caller after LLM call
  };
}
