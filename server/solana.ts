import { Connection, PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";

export const SOLANA_RPC =
  process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";

let _conn: Connection | null = null;
export function connection(): Connection {
  if (!_conn) _conn = new Connection(SOLANA_RPC, "confirmed");
  return _conn;
}

export function isValidPubkey(value: string): boolean {
  try {
    // PublicKey constructor throws on invalid base58 / wrong length.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const _ = new PublicKey(value);
    return true;
  } catch {
    return false;
  }
}

export async function getSolBalance(pubkey: string): Promise<number> {
  const lamports = await connection().getBalance(new PublicKey(pubkey));
  return lamports / LAMPORTS_PER_SOL;
}

export type RecentTx = {
  signature: string;
  slot: number;
  blockTime: number | null;
  lamportDelta: number;
  counterparty: string | null;
};

export async function getRecentTxs(pubkey: string, limit = 5): Promise<RecentTx[]> {
  const owner = new PublicKey(pubkey);
  const sigs = await connection().getSignaturesForAddress(owner, { limit });
  if (sigs.length === 0) return [];

  const txs = await connection().getParsedTransactions(
    sigs.map((s) => s.signature),
    { maxSupportedTransactionVersion: 0 }
  );

  return txs.map((tx, i) => {
    const sig = sigs[i];
    if (!tx) {
      return {
        signature: sig.signature,
        slot: sig.slot,
        blockTime: sig.blockTime ?? null,
        lamportDelta: 0,
        counterparty: null,
      };
    }
    const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58());
    const ownerIdx = keys.findIndex((k) => k === pubkey);
    const pre = tx.meta?.preBalances?.[ownerIdx] ?? 0;
    const post = tx.meta?.postBalances?.[ownerIdx] ?? 0;
    const delta = post - pre;

    // Pick the first non-self account as the counterparty (rough heuristic).
    const counterparty = keys.find((k) => k !== pubkey) ?? null;

    return {
      signature: sig.signature,
      slot: sig.slot,
      blockTime: sig.blockTime ?? null,
      lamportDelta: delta,
      counterparty,
    };
  });
}
