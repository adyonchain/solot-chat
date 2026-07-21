# Solot Chat — Dev3pack Global Hackathon submission

**Track:** Web3 + AI
**Author:** adyonchain (Carla Adriana Ledezma Molina) — La Paz, Bolivia
**Repo:** https://github.com/adyonchain/solot-chat
**Live demo:** https://solot-chat.onrender.com
**Network:** Solana devnet

---

## TL;DR

Most wallets ask you to sign opaque transaction hashes. Solot Chat is a
natural-language wallet on Solana devnet where you log in with your email,
chat in English or Spanish, and every transaction is **explained in plain
words and risk-checked before you sign**.

So you understand what you're approving — instead of blind-clicking a hash.

---

## Three-line pitch (for forms with character limits)

> **Solot Chat is a natural-language wallet on Solana devnet. Email login (Privy),
> bilingual EN/ES chat, and every transaction is explained in plain words plus
> a safety score before you sign. So you understand what you're approving —
> not a hash.**

(280 characters, fits in a tweet.)

---

## Short blurb (≈100 words)

Solot Chat is a chat-first Solana wallet aimed at people who don't yet read
hex. You log in with your email — Privy mints an embedded Solana wallet — then
you talk to **Solot**, an Anthropic Claude–powered copilot, in **English or
Spanish**. Ask "what's my balance?", "show my last 5 transactions", or "send
0.05 SOL to {address}". Before any write action, Solot explains the
transaction in one human paragraph, scores its risk, and only then asks you to
sign. A tiny Anchor program (`action_passport`) records each action on-chain
as your portable safety history.

---

## Long blurb (≈250 words)

**The problem.** Onboarding the next wave of Solana users — especially in
Spanish-speaking Latin America — runs into the same wall every time: people
are asked to approve cryptographic hashes they cannot read. "Connect wallet,
sign this 0xabc123… message" is not a UX. It's a leap of faith. New users
either accept it (and get phished) or bounce.

**The idea.** Treat the wallet as a chat. The user types intent in their own
language; the AI translates it into a Solana RPC call; for any write action,
the AI also writes a one-paragraph explanation and runs a deterministic
safety check **before** the signature dialog opens. The signature step still
happens in the embedded wallet (Privy) — we don't take custody — we just put
a translation layer in front of it.

**What's built.** `Solot Chat` is a working devnet app with:

- Email login + auto-created embedded Solana wallet (Privy)
- Bilingual EN/ES UI and chat (Claude system-prompted per language)
- Natural-language intents: balance, recent transactions, send SOL, explain
  passport
- Pre-sign **safety report**: % of balance moved, "is this address new?",
  large-amount flags, 0–100 score
- A minimal Anchor program (`action_passport`) that stores last action +
  safety score per wallet — a portable "on-chain reputation" primitive

**Why it matters for Web3 + AI.** This is AI used where it actually helps:
making the cryptography explain itself **before** the irreversible action.
Not "AI generates art on-chain" — AI prevents bad signatures.

---

## Demo script (2-minute video)

1. **(0:00–0:15) Hook.** "Most wallets ask you to sign hashes. Solot Chat
   asks you to read a sentence." Open the landing page (Spanish). Show the
   tagline and the three feature cards (hover to show the glow).
2. **(0:15–0:30) Login.** Click _Continuar_ → enter email → Privy code → land
   on `/app`. Toggle the language switch from ES → EN to show bilingual chat.
3. **(0:30–0:50) Reads.** Ask: _"what's my balance?"_ then _"show my last 5
   transactions"_. The chat responds with structured cards.
4. **(0:50–1:30) The wow moment.** Type
   _"send 0.02 SOL to {known address}"_. Solot explains the transfer in
   English, shows the safety badge (low/medium/high), the share-of-balance
   metric, and the "recipient is new for this wallet" flag. Click **Approve
   & sign** → Privy signs → result links to Solana Explorer.
5. **(1:30–1:50) On-chain passport.** Show the side panel: passport now
   reflects the last action and a 0–100 safety score, written by the Anchor
   program.
6. **(1:50–2:00) Close.** "Solot Chat — a wallet that explains itself before
   you sign. Built for Dev3pack 2026 by adyonchain."

---

## Technical highlights

- **Stack:** Express + Vite + React + Tailwind + shadcn/ui (frontend),
  better-sqlite3 + Drizzle ORM (server-side mirror of on-chain state).
- **Solana:** `@solana/web3.js` for reads/writes; Privy for embedded wallets;
  optional Helius RPC for reliable demos (`SOLANA_RPC_URL` env var).
- **AI:** Anthropic Claude with two roles — (1) a **structured-output tool
  call** that turns free text into one of 5 strict intents, (2) a
  short-paragraph explainer for write actions. Both are language-aware
  (`en`/`es`).
- **Safety scoring is deterministic** (not LLM-driven) — it never hallucinates
  a "safe" verdict. The LLM only writes the human prose around it.
- **Graceful fallbacks:** regex parser if no API key; toast with one-click
  faucet link if devnet RPC rate-limits.
- **Anchor program** (`action_passport`) — tiny, ~80 lines, two instructions
  (`init_passport`, `record_action`), one PDA (`UserPassport`).

---

## What's next

- Mainnet beta with a real allowlist of "known recipients" (your contacts).
- Integrations: explain Jupiter swaps, explain Squads multisig proposals.
- A "translation only" mode: drop Solot in front of any dApp — read the
  pending transaction, explain it, sign it.
- Voice input for the chat (especially for Spanish-only users on mobile).

---

## Contact

- **Author:** adyonchain — graduate student, on-chain data pricing thesis
- **Languages:** Spanish · Português · English
- **Location:** La Paz, Bolivia

---

# Versión en español

**Track:** Web3 + IA
**Autora:** adyonchain (Carla Adriana Ledezma Molina) — La Paz, Bolivia
**Red:** Solana devnet

## Resumen corto

> **Solot Chat es una wallet de Solana en lenguaje natural sobre devnet.
> Login con email (Privy), chat bilingüe EN/ES, y cada transacción se
> explica en palabras humanas con un puntaje de riesgo antes de firmar. Para
> que entiendas qué estás aprobando — no un hash.**

## Resumen largo (~250 palabras)

**El problema.** Onboardear a la próxima ola de usuarios de Solana — en
especial en Latinoamérica hispanohablante — choca siempre con el mismo muro:
les pedimos aprobar hashes criptográficos que no pueden leer. "Conecta la
wallet, firma este mensaje 0xabc123…" no es UX. Es un acto de fe. El usuario
nuevo o lo acepta (y termina víctima de phishing), o se va.

**La idea.** Tratar la wallet como un chat. El usuario escribe su intención
en su propio idioma; la IA la traduce a una llamada RPC de Solana; antes de
cualquier acción de escritura, la IA además escribe un párrafo explicativo y
corre un chequeo de seguridad determinista **antes** de abrir el diálogo de
firma. La firma sigue ocurriendo en la wallet embebida de Privy — nosotros no
custodiamos nada — solo metemos una capa de traducción adelante.

**Lo construido.** `Solot Chat` es una app funcional sobre devnet con:

- Login con email + wallet embebida de Solana auto-creada (Privy)
- UI y chat bilingüe EN/ES (Claude con system prompt por idioma)
- Intenciones en lenguaje natural: saldo, transacciones recientes, enviar
  SOL, explicar pasaporte
- **Reporte de seguridad** previo a firmar: % del saldo, "¿esta dirección es
  nueva para ti?", alertas de monto grande, puntaje 0–100
- Programa Anchor mínimo (`action_passport`) que guarda última acción +
  puntaje por wallet — una primitiva portable de "reputación on-chain"

**Por qué encaja en Web3 + IA.** Es IA usada donde sí ayuda: lograr que la
criptografía se explique sola **antes** de la acción irreversible. No es "la
IA genera arte on-chain" — es la IA evitando malas firmas.

---

_Built for Dev3pack Global Hackathon · 2026._
