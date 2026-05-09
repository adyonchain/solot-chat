import { createContext, useContext } from "react";
import type { Connection } from "@solana/web3.js";

/**
 * Shared wallet context.
 *
 * Both the dev wallet (`lib/wallet.tsx`) and the Privy wallet
 * (`lib/privyWallet.tsx`) write into THIS context, and all pages read from
 * THIS context via `useWallet()`. That way swapping the provider in `App.tsx`
 * does not require touching any consumer.
 */

export type WalletContextValue = {
  ready: boolean;
  pubkey: string | null;
  email: string | null;
  connection: Connection;
  rpcUrl: string;
  login: (email?: string) => void;
  logout: () => void;
  sendSol: (to: string, amountSol: number) => Promise<string>;
  airdrop: () => Promise<string>;
};

export const WalletContext = createContext<WalletContextValue | null>(null);

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error("useWallet must be used inside <WalletProvider>");
  }
  return ctx;
}
