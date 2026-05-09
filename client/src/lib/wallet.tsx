import { useEffect, useMemo, useRef, useState } from "react";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { WalletContext, useWallet, type WalletContextValue } from "./walletContext";

export { useWallet };
export type { WalletContextValue };

/**
 * Wallet provider for the demo.
 *
 * Privy-style auth normally:
 *   - User logs in with email/Google
 *   - Privy issues an embedded Solana keypair you can sign with
 *
 * For the hackathon scaffold we generate a fresh devnet Keypair in-memory and expose
 * the same shape you'd get from Privy's `useSolanaWallets()` hook. To plug in real
 * Privy later, replace `useDevWallet()` with their hook and keep the surface identical.
 *
 * The keypair is intentionally kept ONLY in React state — no localStorage (sandboxed
 * iframes block it). On reload you get a fresh wallet, which is fine for demoing.
 */

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [rpcUrl, setRpcUrl] = useState<string>("https://api.devnet.solana.com");
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const keypairRef = useRef<Keypair | null>(null);
  const [pubkey, setPubkey] = useState<string | null>(null);

  // Pull RPC URL from backend so frontend and backend stay in sync.
  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((cfg) => {
        if (cfg?.rpcUrl) setRpcUrl(cfg.rpcUrl);
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const connection = useMemo(() => new Connection(rpcUrl, "confirmed"), [rpcUrl]);

  function login(emailInput?: string) {
    const kp = Keypair.generate();
    keypairRef.current = kp;
    setPubkey(kp.publicKey.toBase58());
    setEmail(emailInput ?? "demo@dev3pack.xyz");
  }

  function logout() {
    keypairRef.current = null;
    setPubkey(null);
    setEmail(null);
  }

  async function sendSol(to: string, amountSol: number): Promise<string> {
    const kp = keypairRef.current;
    if (!kp) throw new Error("Not logged in");
    const lamports = Math.round(amountSol * LAMPORTS_PER_SOL);
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: kp.publicKey,
        toPubkey: new PublicKey(to),
        lamports,
      })
    );
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
    tx.recentBlockhash = blockhash;
    tx.feePayer = kp.publicKey;
    tx.sign(kp);
    const sig = await connection.sendRawTransaction(tx.serialize(), {
      skipPreflight: false,
      preflightCommitment: "confirmed",
    });
    await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
    return sig;
  }

  async function airdrop(): Promise<string> {
    const kp = keypairRef.current;
    if (!kp) throw new Error("Not logged in");
    try {
      const sig = await connection.requestAirdrop(kp.publicKey, LAMPORTS_PER_SOL);
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
      await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      return sig;
    } catch (err: any) {
      const msg = String(err?.message ?? err ?? "");
      // The public devnet RPC frequently returns 429 (rate limit) on weekends.
      // We tag the error so the UI can offer a friendly fallback (faucet.solana.com).
      if (msg.includes("429") || /rate.?limit|too many requests/i.test(msg)) {
        const e: any = new Error("RATE_LIMITED");
        e.code = "RATE_LIMITED";
        throw e;
      }
      throw err;
    }
  }

  const value: WalletContextValue = {
    ready,
    pubkey,
    email,
    connection,
    rpcUrl,
    login,
    logout,
    sendSol,
    airdrop,
  };

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}
