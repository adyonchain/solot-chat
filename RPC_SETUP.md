# Reliable Solana RPC for the demo

The public devnet RPC (`https://api.devnet.solana.com`) is heavily rate-limited
(HTTP 429), especially on weekends. For a hackathon demo you want a private
RPC — the free tier of any provider is more than enough.

## Recommended: Helius (free tier)

Helius gives you a personal devnet RPC URL with generous limits.

### 1. Create a free account

Go to **[dashboard.helius.dev](https://dashboard.helius.dev)** and sign up
(GitHub or email login). No credit card required for the free tier.

### 2. Grab your devnet RPC URL

Once in the dashboard:

- Click **"Endpoints"** in the sidebar.
- Pick **Devnet**.
- Copy the URL — it looks like:

  ```
  https://devnet.helius-rpc.com/?api-key=01234567-89ab-cdef-0123-456789abcdef
  ```

### 3. Add it to your `.env`

Open `.env` (copy from `.env.example` if you haven't already) and set:

```env
SOLANA_RPC_URL=https://devnet.helius-rpc.com/?api-key=YOUR_API_KEY_HERE
```

That's it. Both the backend and the frontend pick this up automatically — the
frontend reads it from `/api/config` on startup.

### 4. Restart the dev server

```cmd
npm run dev
```

You should see the same app, but RPC calls (balance, recent transactions,
airdrops) are now hitting Helius instead of the public devnet — no more 429s.

## Alternative providers

Any Solana devnet RPC works. Just paste the URL into `SOLANA_RPC_URL`:

| Provider                                                    | Free tier                  | Notes                  |
| ----------------------------------------------------------- | -------------------------- | ---------------------- |
| [Helius](https://dashboard.helius.dev)                      | ✅ generous, no card       | Easiest, recommended   |
| [QuickNode](https://www.quicknode.com)                      | ✅ small but enough        | Includes more chains   |
| [Alchemy](https://www.alchemy.com/solana)                   | ✅ free tier               | Good docs              |
| [Triton](https://triton.one)                                | ✅ small                   | Performance-focused    |

## Faucet note

Even with a private RPC, the **devnet faucet** (`solana airdrop` and
`requestAirdrop`) is a separate, public service and can still rate-limit you.

If the **"Request 1 SOL airdrop"** button hits a rate limit, the app shows a
toast with a one-click link to **[faucet.solana.com](https://faucet.solana.com)**,
which has its own quota and almost always works.

## How it's wired (for reference)

- **Backend** (`server/solana.ts`): reads `process.env.SOLANA_RPC_URL`, defaults
  to public devnet.
- **`/api/config` endpoint**: returns the resolved RPC URL to the frontend.
- **Frontend** (`client/src/lib/wallet.tsx` and `privyWallet.tsx`): calls
  `/api/config` on mount and rebuilds the `Connection` with the URL it
  receives.

So setting `SOLANA_RPC_URL` once in `.env` swaps the RPC for the entire app —
no code change required.
