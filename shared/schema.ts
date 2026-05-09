import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Local profile cache mirroring the on-chain UserPassport account.
// Keyed by Solana wallet pubkey (base58 string).
export const passports = sqliteTable("passports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  walletPubkey: text("wallet_pubkey").notNull().unique(),
  createdAt: integer("created_at").notNull(),
  lastAction: text("last_action").notNull().default(""),
  safetyScore: integer("safety_score").notNull().default(100),
  // Comma-separated list of recent recipient addresses (used for "new address" heuristic)
  recentRecipients: text("recent_recipients").notNull().default(""),
});

export const insertPassportSchema = createInsertSchema(passports).omit({ id: true });
export type InsertPassport = z.infer<typeof insertPassportSchema>;
export type Passport = typeof passports.$inferSelect;

// Chat-side types — request/response contract for /api/chat
export const chatIntentSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("check_balance") }),
  z.object({ type: z.literal("show_recent_txs"), limit: z.number().int().min(1).max(20).default(5) }),
  z.object({ type: z.literal("explain_passport") }),
  z.object({
    type: z.literal("send_sol"),
    amount: z.number().positive(),
    to: z.string().min(32).max(44),
  }),
  z.object({
    type: z.literal("smalltalk"),
    reply: z.string(),
  }),
]);
export type ChatIntent = z.infer<typeof chatIntentSchema>;

export const chatRequestSchema = z.object({
  message: z.string().min(1),
  walletPubkey: z.string().min(32).max(44),
  balanceSol: z.number().nonnegative().optional(),
  lang: z.enum(["en", "es"]).optional(),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

// Safety analysis returned for write actions before signing.
export const safetyLevelSchema = z.enum(["low", "medium", "high"]);
export type SafetyLevel = z.infer<typeof safetyLevelSchema>;

export const safetyReportSchema = z.object({
  level: safetyLevelSchema,
  score: z.number().int().min(0).max(100),
  flags: z.array(z.string()),
  explanation: z.string(),
});
export type SafetyReport = z.infer<typeof safetyReportSchema>;

export const chatResponseSchema = z.object({
  intent: chatIntentSchema,
  // Plain-language reply rendered as a chat bubble.
  reply: z.string(),
  // Optional structured payload — present for read actions or pending write confirmations.
  data: z
    .object({
      balanceSol: z.number().optional(),
      recentTxs: z
        .array(
          z.object({
            signature: z.string(),
            slot: z.number(),
            blockTime: z.number().nullable(),
            lamportDelta: z.number(),
            counterparty: z.string().nullable(),
          })
        )
        .optional(),
      pendingTransfer: z
        .object({
          amount: z.number(),
          to: z.string(),
          safety: safetyReportSchema,
        })
        .optional(),
    })
    .optional(),
});
export type ChatResponse = z.infer<typeof chatResponseSchema>;
