import { passports } from '@shared/schema';
import type { Passport, InsertPassport } from '@shared/schema';
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { eq, sql } from "drizzle-orm";

const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");

// Bootstrap the table so the dev server runs without `drizzle-kit push`.
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS passports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    wallet_pubkey TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    last_action TEXT NOT NULL DEFAULT '',
    safety_score INTEGER NOT NULL DEFAULT 100,
    recent_recipients TEXT NOT NULL DEFAULT ''
  );
`);

export const db = drizzle(sqlite);

export interface IStorage {
  getPassport(walletPubkey: string): Promise<Passport | undefined>;
  upsertPassport(data: InsertPassport): Promise<Passport>;
  recordAction(walletPubkey: string, action: string, safetyScore: number, recipient?: string): Promise<Passport>;
}

const MAX_RECENT = 10;

export class DatabaseStorage implements IStorage {
  async getPassport(walletPubkey: string): Promise<Passport | undefined> {
    return db.select().from(passports).where(eq(passports.walletPubkey, walletPubkey)).get();
  }

  async upsertPassport(data: InsertPassport): Promise<Passport> {
    const existing = await this.getPassport(data.walletPubkey);
    if (existing) return existing;
    return db.insert(passports).values(data).returning().get();
  }

  async recordAction(
    walletPubkey: string,
    action: string,
    safetyScore: number,
    recipient?: string
  ): Promise<Passport> {
    const existing = await this.upsertPassport({
      walletPubkey,
      createdAt: Math.floor(Date.now() / 1000),
      lastAction: action,
      safetyScore,
      recentRecipients: "",
    });

    const recipients = existing.recentRecipients
      ? existing.recentRecipients.split(",").filter(Boolean)
      : [];
    if (recipient) {
      // Move-to-front + cap at MAX_RECENT.
      const filtered = recipients.filter((r) => r !== recipient);
      filtered.unshift(recipient);
      if (filtered.length > MAX_RECENT) filtered.length = MAX_RECENT;
      const updated = filtered.join(",");
      return db
        .update(passports)
        .set({ lastAction: action, safetyScore, recentRecipients: updated })
        .where(eq(passports.walletPubkey, walletPubkey))
        .returning()
        .get();
    }

    return db
      .update(passports)
      .set({ lastAction: action, safetyScore })
      .where(eq(passports.walletPubkey, walletPubkey))
      .returning()
      .get();
  }
}

export const storage = new DatabaseStorage();
