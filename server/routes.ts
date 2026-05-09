import type { Express, Request, Response } from "express";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { z } from "zod";
import { storage } from "./storage";
import { chatRequestSchema, type ChatResponse } from "@shared/schema";
import { getSolBalance, getRecentTxs, isValidPubkey, SOLANA_RPC } from "./solana";
import { parseIntent, computeSafety, explainTransfer } from "./llm";

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  // Public config — frontend reads RPC URL and feature flags here.
  app.get("/api/config", (_req, res) => {
    res.json({
      rpcUrl: SOLANA_RPC,
      llmEnabled: Boolean(process.env.ANTHROPIC_API_KEY),
      privyAppId: process.env.PRIVY_APP_ID || null,
    });
  });

  // Read passport (local mirror of on-chain UserPassport).
  app.get("/api/passport/:wallet", async (req, res) => {
    const wallet = req.params.wallet;
    if (!isValidPubkey(wallet)) {
      return res.status(400).json({ error: "Invalid wallet pubkey" });
    }
    const passport = await storage.getPassport(wallet);
    res.json({ passport: passport ?? null });
  });

  // Initialize passport — analogous to the `init_passport` instruction on-chain.
  app.post("/api/passport/:wallet/init", async (req, res) => {
    const wallet = req.params.wallet;
    if (!isValidPubkey(wallet)) {
      return res.status(400).json({ error: "Invalid wallet pubkey" });
    }
    const passport = await storage.upsertPassport({
      walletPubkey: wallet,
      createdAt: Math.floor(Date.now() / 1000),
      lastAction: "Passport initialized",
      safetyScore: 100,
      recentRecipients: "",
    });
    res.json({ passport });
  });

  // Record a completed action — analogous to `update_last_action` on-chain.
  app.post("/api/passport/:wallet/record", async (req, res) => {
    const wallet = req.params.wallet;
    if (!isValidPubkey(wallet)) {
      return res.status(400).json({ error: "Invalid wallet pubkey" });
    }
    const body = z
      .object({
        action: z.string().min(1).max(120),
        safetyScore: z.number().int().min(0).max(100),
        recipient: z.string().optional(),
      })
      .safeParse(req.body);
    if (!body.success) {
      return res.status(400).json({ error: body.error.flatten() });
    }
    const passport = await storage.recordAction(
      wallet,
      body.data.action,
      body.data.safetyScore,
      body.data.recipient
    );
    res.json({ passport });
  });

  // Read-only Solana RPC proxies.
  app.get("/api/wallet/:wallet/balance", async (req, res) => {
    if (!isValidPubkey(req.params.wallet)) {
      return res.status(400).json({ error: "Invalid wallet pubkey" });
    }
    try {
      const balance = await getSolBalance(req.params.wallet);
      res.json({ balanceSol: balance });
    } catch (err) {
      console.error("[balance]", err);
      res.status(502).json({ error: "RPC error fetching balance" });
    }
  });

  app.get("/api/wallet/:wallet/txs", async (req, res) => {
    if (!isValidPubkey(req.params.wallet)) {
      return res.status(400).json({ error: "Invalid wallet pubkey" });
    }
    const limit = Math.min(20, Math.max(1, parseInt(String(req.query.limit ?? "5"), 10) || 5));
    try {
      const txs = await getRecentTxs(req.params.wallet, limit);
      res.json({ txs });
    } catch (err) {
      console.error("[txs]", err);
      res.status(502).json({ error: "RPC error fetching transactions" });
    }
  });

  // Main chat endpoint — translates NL → intent and runs read actions, or returns
  // a pending transfer with a safety report for write actions (the user signs client-side).
  app.post("/api/chat", async (req: Request, res: Response) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    const { message, walletPubkey, lang: rawLang } = parsed.data;
    const lang: "en" | "es" = rawLang === "es" ? "es" : "en";

    if (!isValidPubkey(walletPubkey)) {
      return res.status(400).json({ error: "Invalid wallet pubkey" });
    }

    try {
      const intent = await parseIntent(message, lang);

      if (intent.type === "check_balance") {
        const balanceSol = await getSolBalance(walletPubkey);
        const reply =
          lang === "es"
            ? `Tu saldo en devnet es ${balanceSol.toFixed(4)} SOL.`
            : `Your devnet balance is ${balanceSol.toFixed(4)} SOL.`;
        const response: ChatResponse = {
          intent,
          reply,
          data: { balanceSol },
        };
        return res.json(response);
      }

      if (intent.type === "show_recent_txs") {
        const txs = await getRecentTxs(walletPubkey, intent.limit);
        const reply =
          lang === "es"
            ? txs.length === 0
              ? "Aún no veo transacciones para esta wallet en devnet."
              : `Aquí están tus últimas ${txs.length} transacción${txs.length === 1 ? "" : "es"}.`
            : txs.length === 0
            ? "I don't see any transactions yet for this wallet on devnet."
            : `Here are your last ${txs.length} transaction${txs.length === 1 ? "" : "s"}.`;
        const response: ChatResponse = { intent, reply, data: { recentTxs: txs } };
        return res.json(response);
      }

      if (intent.type === "explain_passport") {
        const passport = await storage.getPassport(walletPubkey);
        const reply = passport
          ? lang === "es"
            ? `Tu pasaporte fue creado el ${new Date(
                passport.createdAt * 1000
              ).toLocaleDateString("es")}. Última acción: "${passport.lastAction || "—"}". Último puntaje de seguridad: ${
                passport.safetyScore
              }/100.`
            : `Your passport was created on ${new Date(
                passport.createdAt * 1000
              ).toLocaleDateString()}. Last action: "${passport.lastAction || "—"}". Latest safety score: ${
                passport.safetyScore
              }/100.`
          : lang === "es"
          ? `Aún no tienes pasaporte. Haz clic en "Inicializar pasaporte" en el panel lateral para crearlo.`
          : `You don't have a passport yet. Click "Initialize Passport" in the side panel to create one.`;
        const response: ChatResponse = { intent, reply };
        return res.json(response);
      }

      if (intent.type === "send_sol") {
        const balanceSol = await getSolBalance(walletPubkey);
        const passport = await storage.getPassport(walletPubkey);
        const recents = passport?.recentRecipients?.split(",").filter(Boolean) ?? [];
        const recipientIsKnown = recents.includes(intent.to);

        const safetyBase = computeSafety({
          amount: intent.amount,
          balanceSol,
          recipientIsKnown,
        });
        const explanation = await explainTransfer({
          amount: intent.amount,
          to: intent.to,
          balanceSol,
          shareOfBalance: balanceSol > 0 ? intent.amount / balanceSol : 1,
          recipientIsKnown,
          lang,
        });
        const safety = { ...safetyBase, explanation };

        const response: ChatResponse = {
          intent,
          reply: explanation,
          data: { pendingTransfer: { amount: intent.amount, to: intent.to, safety } },
        };
        return res.json(response);
      }

      // smalltalk
      const response: ChatResponse = { intent, reply: intent.reply };
      return res.json(response);
    } catch (err) {
      console.error("[chat]", err);
      res.status(500).json({ error: "Chat handler failed" });
    }
  });

  return httpServer;
}
