import {
  Component,
  useEffect,
  useMemo,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { WalletContext, useWallet, type WalletContextValue } from "./walletContext";

export { useWallet };
export type { WalletContextValue };
import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  PrivyProvider,
  usePrivy,
  useLogin,
  useLogout,
} from "@privy-io/react-auth";
import {
  address as toAddress,
  appendTransactionMessageInstruction,
  compileTransaction,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  getBase58Decoder,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import {
  useWallets as useSolanaWallets,
  useSignAndSendTransaction,
  useSignTransaction,
  toSolanaWalletConnectors,
} from "@privy-io/react-auth/solana";

/**
 * Real Privy wallet provider — drop-in replacement for `lib/wallet.tsx`.
 *
 * Same `useWallet()` surface as the dev wallet, so existing pages
 * (landing.tsx, app.tsx) keep working without any changes:
 *   - ready, pubkey, email, connection, rpcUrl
 *   - login(email?), logout()
 *   - sendSol(to, amount), airdrop()
 *
 * To enable, set in client/.env (or your hosting env):
 *   VITE_PRIVY_APP_ID=xxxxx
 *   VITE_PRIVY_CLIENT_ID=clt-xxxxx   (optional — only required by some configs)
 *
 * Then in App.tsx, swap the import:
 *   - import { WalletProvider } from "@/lib/wallet";
 *   + import { WalletProvider } from "@/lib/privyWallet";
 *
 * Privy dashboard setup (one-time):
 *   1. Sign in at https://dashboard.privy.io and create an app.
 *   2. Login methods → enable "Email".
 *   3. Embedded wallets → Solana → "Create on login: users without wallets".
 *   4. Allowed domains → add http://localhost:5000 and your deployed origin.
 *   5. Copy the App ID into VITE_PRIVY_APP_ID.
 */

function PrivyWalletInner({ children }: { children: React.ReactNode }) {
  const [rpcUrl, setRpcUrl] = useState<string>("https://api.devnet.solana.com");
  const [configReady, setConfigReady] = useState(false);

  const { ready: privyReady, authenticated, user } = usePrivy();
  const { login: privyLogin } = useLogin();
  const { logout: privyLogout } = useLogout();
  const { wallets } = useSolanaWallets();
  const { signAndSendTransaction } = useSignAndSendTransaction();
  const { signTransaction } = useSignTransaction();

  // Pull RPC URL from backend so frontend and backend stay in sync.
  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((cfg) => {
        if (cfg?.rpcUrl) setRpcUrl(cfg.rpcUrl);
      })
      .catch(() => {})
      .finally(() => setConfigReady(true));
  }, []);

  const connection = useMemo(
    () => new Connection(rpcUrl, "confirmed"),
    [rpcUrl]
  );

  // Privy may return multiple connected wallets. Prefer the Privy embedded
  // wallet — that's the one created automatically on email login.
  const embedded = useMemo(() => {
    return (
      wallets.find((w) => (w.standardWallet as any)?.isPrivyWallet) ??
      wallets[0]
    );
  }, [wallets]);

  const pubkey: string | null = embedded?.address ?? null;
  const email = user?.email?.address ?? null;
  const ready = privyReady && configReady;

  function login(_email?: string) {
    // Privy's modal handles email entry itself — we ignore the arg passed
    // by the dev-wallet shim's signature.
    privyLogin();
  }

  function logout() {
    void privyLogout();
  }

  async function sendSol(to: string, amountSol: number): Promise<string> {
    if (!embedded || !pubkey) throw new Error("Not logged in");

    const lamports = Math.round(amountSol * LAMPORTS_PER_SOL);
    console.log("[Solot] sendSol", { from: pubkey, to, amountSol, lamports });

    // Build the transaction using @solana/kit — this is the format Privy v3's
    // useSignAndSendTransaction expects (Wallet Standard payload). Using the
    // legacy web3.js Transaction silently fails to reach external wallets.
    const fromAddr = toAddress(pubkey);
    const toAddr = toAddress(to);

    const { blockhash, lastValidBlockHeight } =
      await connection.getLatestBlockhash();
    console.log("[Solot] got blockhash", blockhash.slice(0, 8));

    // @solana/kit accumulates type information at every step (fee payer,
    // lifetime, instructions). Reassigning over the same `let` variable
    // erases those types and fails to compile — `pipe()` threads each
    // result into the next call while keeping the types intact.
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayer(fromAddr, m),
      (m) =>
        setTransactionMessageLifetimeUsingBlockhash(
          {
            blockhash: blockhash as any,
            lastValidBlockHeight: BigInt(lastValidBlockHeight),
          },
          m
        ),
      (m) =>
        appendTransactionMessageInstruction(
          getTransferSolInstruction({
            source: fromAddr as any,
            destination: toAddr,
            amount: BigInt(lamports),
          }),
          m
        )
    );

    const compiled = compileTransaction(message);
    const serialized = getTransactionEncoder().encode(compiled);

    const chain = rpcUrl.includes("mainnet")
      ? "solana:mainnet"
      : rpcUrl.includes("testnet")
      ? "solana:testnet"
      : "solana:devnet";
    console.log(
      "[Solot] requesting signature on",
      chain,
      "via",
      (embedded as any)?.walletClientType ?? "wallet",
      "connector:",
      (embedded as any)?.connectorType ?? "unknown"
    );

    // Two paths depending on wallet type:
    //   1. EMBEDDED (email login): use Privy's `useSignTransaction` hook
    //      — sign-only — then send the signed bytes via OUR connection.
    //      This bypasses Privy's internal balance check that throws
    //      "Wallet funding is not enabled" inside `signAndSendTransaction`
    //      when the embedded wallet has 0 SOL. The user still sees the
    //      Privy in-app approval modal because `signTransaction` opens
    //      it; the only thing skipped is the broken send wrapper.
    //   2. EXTERNAL (Solflare/Phantom): call `wallet.provider.signAndSend`
    //      directly so the extension's native popup appears.
    const provider = (embedded as any)?.provider;
    const isEmbedded =
      (embedded as any)?.connectorType === "embedded" ||
      (embedded as any)?.walletClientType === "privy" ||
      (embedded as any)?.standardWallet?.isPrivyWallet === true;
    console.log(
      "[Solot] sign path:",
      isEmbedded ? "embedded(sign+send)" : "external(provider)"
    );

    // Returns the transaction signature as a base58 string.
    const doSign = async (): Promise<string> => {
      if (isEmbedded) {
        // Step 1: ask Privy to sign (opens in-app approval modal).
        const { signedTransaction } = (await signTransaction({
          transaction: serialized as Uint8Array,
          wallet: embedded,
          chain,
          options: {
            uiOptions: {
              showWalletUIs: true,
              description: `Send ${amountSol} SOL`,
              buttonText: "Approve",
            },
          },
        } as any)) as { signedTransaction: Uint8Array };
        console.log("[Solot] embedded signed, broadcasting via RPC");
        // Step 2: broadcast the signed bytes through our RPC.
        // sendRawTransaction already returns the signature as base58.
        return connection.sendRawTransaction(signedTransaction, {
          skipPreflight: false,
          maxRetries: 5,
        });
      }
      if (provider?.signAndSendTransaction) {
        const out = await provider.signAndSendTransaction({
          transaction: serialized as Uint8Array,
          chain,
        });
        const first = Array.isArray(out) ? out[0] : out;
        // Wallet-standard wallets return the signature as raw bytes.
        return getBase58Decoder().decode(first.signature as Uint8Array);
      }
      throw new Error(
        "Could not find a way to sign with the connected wallet."
      );
    };

    const signTimeout = new Promise<never>((_, reject) =>
      setTimeout(
        () =>
          reject(
            new Error(
              "Wallet did not respond within 90 seconds. Approve or close the wallet popup."
            )
          ),
        90_000
      )
    );

    let sigBase58: string;
    try {
      sigBase58 = await Promise.race([doSign(), signTimeout]);
    } catch (err: any) {
      const msg = String(err?.message ?? err ?? "");
      if (/funding is not enabled/i.test(msg)) {
        throw new Error(
          "No se pudo firmar la transacción. Tu wallet (Solflare) probablemente no tiene SOL en devnet — pide un airdrop primero (botón \"Pedir airdrop\") y vuelve a intentarlo."
        );
      }
      throw err;
    }

    console.log("[Solot] signature received", sigBase58.slice(0, 12));

    // Polling-based confirmation. The web3.js confirmTransaction with
    // lastValidBlockHeight relies on the wallet's RPC syncing with ours —
    // when they don't, it hangs until the blockhash expires (~90s).
    // Polling getSignatureStatus is more resilient.
    const startedAt = Date.now();
    const maxWaitMs = 60_000;
    while (Date.now() - startedAt < maxWaitMs) {
      const { value } = await connection.getSignatureStatuses([sigBase58]);
      const status = value?.[0];
      if (status?.err) {
        throw new Error(
          `Transaction failed on-chain: ${JSON.stringify(status.err)}`
        );
      }
      if (
        status?.confirmationStatus === "confirmed" ||
        status?.confirmationStatus === "finalized"
      ) {
        console.log("[Solot] confirmed", sigBase58.slice(0, 12));
        return sigBase58;
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    // Hit timeout but didn't see an error — the tx is in flight. Return the
    // signature so the user can verify on the explorer.
    console.warn(
      "[Solot] confirmation timed out, returning signature anyway",
      sigBase58
    );
    return sigBase58;
  }

  async function airdrop(): Promise<string> {
    if (!pubkey) throw new Error("Not logged in");
    try {
      const sig = await connection.requestAirdrop(
        new PublicKey(pubkey),
        LAMPORTS_PER_SOL
      );
      const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash();
      await connection.confirmTransaction(
        { signature: sig, blockhash, lastValidBlockHeight },
        "confirmed"
      );
      return sig;
    } catch (err: any) {
      const msg = String(err?.message ?? err ?? "");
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
    pubkey: authenticated ? pubkey : null,
    email,
    connection,
    rpcUrl,
    login,
    logout,
    sendSol,
    airdrop,
  };

  return (
    <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
  );
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const rawAppId = import.meta.env.VITE_PRIVY_APP_ID as string | undefined;
  const rawClientId = import.meta.env.VITE_PRIVY_CLIENT_ID as string | undefined;

  // Defensive cleanup: env files sometimes ship with surrounding quotes,
  // trailing whitespace, BOM, or hidden characters that break Privy's strict
  // 25-character length check.
  const appId =
    typeof rawAppId === "string"
      ? rawAppId.trim().replace(/^['"]|['"]$/g, "").replace(/^\uFEFF/, "")
      : undefined;
  const clientId =
    typeof rawClientId === "string"
      ? rawClientId.trim().replace(/^['"]|['"]$/g, "")
      : undefined;

  if (typeof window !== "undefined") {
    // eslint-disable-next-line no-console
    console.log(
      "[Solot] Privy appId length:",
      appId?.length,
      "value:",
      appId ? `${appId.slice(0, 4)}...${appId.slice(-4)}` : "(missing)"
    );
  }

  // Visible fallback instead of a blank page if the env var is missing or has
  // the wrong length (Privy rejects anything other than exactly 25 chars).
  if (!appId || appId.length !== 25) {
    if (typeof window !== "undefined") {
      // eslint-disable-next-line no-console
      console.error(
        `[Solot] VITE_PRIVY_APP_ID es inv\u00e1lido. Privy requiere exactamente 25 caracteres. Recibido: ${
          appId ? `${appId.length} caracteres` : "undefined"
        }`
      );
    }
    return (
      <PrivyMisconfiguredScreen
        reason={appId ? "runtime-error" : "missing-app-id"}
        message={
          appId
            ? `El App ID que pasaste tiene ${appId.length} caracteres. Privy requiere exactamente 25. Verifica que copiaste el "App ID" (no el "Client ID" ni el "App secret") desde dashboard.privy.io.`
            : undefined
        }
      />
    );
  }

  // Solana RPC configuration that Privy needs to sign + send transactions
  // through external wallets (Phantom, Solflare, etc). Without this, signing
  // throws "No RPC configuration found for chain solana:devnet".
  // We pull from VITE_SOLANA_RPC_URL when set so demos can use a Helius URL;
  // otherwise fall back to the public devnet endpoint.
  const devnetHttp =
    (import.meta.env.VITE_SOLANA_RPC_URL as string | undefined) ??
    "https://api.devnet.solana.com";
  const devnetWs = httpToWs(devnetHttp);

  const solanaConnectors = useMemo(
    () => ({
      rpcs: {
        "solana:devnet": {
          rpc: createSolanaRpc(devnetHttp),
          rpcSubscriptions: createSolanaRpcSubscriptions(devnetWs),
          blockExplorerUrl: "https://explorer.solana.com/?cluster=devnet",
        },
        "solana:mainnet": {
          rpc: createSolanaRpc("https://api.mainnet-beta.solana.com"),
          rpcSubscriptions: createSolanaRpcSubscriptions(
            "wss://api.mainnet-beta.solana.com"
          ),
          blockExplorerUrl: "https://explorer.solana.com",
        },
      },
    }),
    [devnetHttp, devnetWs]
  );

  // External-wallet connectors. Without these, Privy logs:
  //   "App configuration has Solana wallet login enabled, but no Solana
  //    wallet connectors have been passed to Privy"
  // and falls back to its own popup instead of opening the user's installed
  // wallet extension (Solflare, Phantom, etc.).
  const externalSolanaConnectors = useMemo(
    () => toSolanaWalletConnectors({ shouldAutoConnect: true }),
    []
  );

  return (
    <PrivyErrorBoundary>
      <PrivyProvider
        appId={appId}
        clientId={clientId}
        config={{
          // Email login (creates Privy embedded wallet) + external wallets
          // (Phantom, Solflare, Backpack are auto-detected via Wallet Standard).
          loginMethods: ["email", "wallet"],
          appearance: {
            theme: "dark",
            accentColor: "#22c58a", // matches our Solana neon green token
            walletChainType: "solana-only",
            walletList: [
              "detected_solana_wallets",
              "phantom",
              "solflare",
              "backpack",
            ],
          },
          embeddedWallets: {
            // CRITICAL: must be true so Privy renders the in-app
            // "Confirm transaction" modal when the embedded wallet
            // (email-login) signs. Without this, signAndSendTransaction
            // hangs forever waiting for an approval that never appears.
            showWalletUIs: true,
            solana: {
              createOnLogin: "users-without-wallets",
            },
          },
          // Required for signing through external Solana wallets.
          solana: solanaConnectors,
          externalWallets: {
            solana: { connectors: externalSolanaConnectors },
          },
        }}
      >
        <PrivyWalletInner>{children}</PrivyWalletInner>
      </PrivyProvider>
    </PrivyErrorBoundary>
  );
}

/** Convert a Solana HTTPS RPC URL to its websocket counterpart. */
function httpToWs(url: string): string {
  if (url.startsWith("https://")) return "wss://" + url.slice("https://".length);
  if (url.startsWith("http://")) return "ws://" + url.slice("http://".length);
  return url;
}

// --- Error boundary + fallback screens -------------------------------------

class PrivyErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error("[Solot] Privy crashed:", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <PrivyMisconfiguredScreen
          reason="runtime-error"
          message={this.state.error.message}
        />
      );
    }
    return this.props.children;
  }
}

function PrivyMisconfiguredScreen({
  reason,
  message,
}: {
  reason: "missing-app-id" | "runtime-error";
  message?: string;
}) {
  const titles = {
    "missing-app-id": "Falta VITE_PRIVY_APP_ID",
    "runtime-error": "Privy no pudo iniciar",
  };
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "#0a0a14",
        color: "#f4f4f8",
        fontFamily:
          "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
        padding: "24px",
      }}
    >
      <div
        style={{
          maxWidth: 560,
          background: "rgba(255,255,255,0.04)",
          border: "1px solid rgba(255,255,255,0.08)",
          borderRadius: 16,
          padding: 28,
        }}
      >
        <div style={{ fontSize: 12, color: "#22c58a", marginBottom: 8 }}>
          Solot · configuración
        </div>
        <h1 style={{ fontSize: 20, marginBottom: 12 }}>{titles[reason]}</h1>
        {reason === "missing-app-id" ? (
          <div style={{ fontSize: 14, lineHeight: 1.6, opacity: 0.85 }}>
            <p>
              Agrega tu App ID de Privy a{" "}
              <code
                style={{
                  background: "rgba(255,255,255,0.08)",
                  padding: "2px 6px",
                  borderRadius: 4,
                }}
              >
                client/.env
              </code>{" "}
              y reinicia el dev server:
            </p>
            <pre
              style={{
                marginTop: 12,
                background: "#000",
                padding: 12,
                borderRadius: 8,
                overflow: "auto",
                fontSize: 12,
              }}
            >
              VITE_PRIVY_APP_ID=clxxxxxxxxxxxxxxxxxxxxxx
            </pre>
          </div>
        ) : (
          <div style={{ fontSize: 14, lineHeight: 1.6, opacity: 0.85 }}>
            <p>Causas comunes:</p>
            <ul style={{ paddingLeft: 20, marginTop: 8 }}>
              <li>El App ID no es válido o pertenece a otro entorno.</li>
              <li>
                <code>http://localhost:5000</code> no está en{" "}
                <em>Allowed domains</em> en dashboard.privy.io.
              </li>
              <li>Privy aún no soporta Solana en tu app del dashboard.</li>
            </ul>
            {message && (
              <pre
                style={{
                  marginTop: 12,
                  background: "#000",
                  padding: 12,
                  borderRadius: 8,
                  overflow: "auto",
                  fontSize: 12,
                  whiteSpace: "pre-wrap",
                }}
              >
                {message}
              </pre>
            )}
          </div>
        )}
        <p style={{ marginTop: 16, fontSize: 12, opacity: 0.6 }}>
          Mientras tanto puedes volver al wallet de demo cambiando en{" "}
          <code>client/src/App.tsx</code>:{" "}
          <code>@/lib/privyWallet</code> → <code>@/lib/wallet</code>.
        </p>
      </div>
    </div>
  );
}
