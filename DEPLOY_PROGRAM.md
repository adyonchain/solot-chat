# Deploy the `action_passport` Anchor program to devnet

The scaffold ships with a placeholder program ID
(`Pass1111111111111111111111111111111111111111`). Once you deploy the real
program, replace it in **two places** and paste the new instruction
discriminators in **one more**.

This is a 5-minute job once the toolchain is installed.

---

## 1. Install the toolchain (one time)

```bash
# Solana CLI
sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"

# Anchor (via avm)
cargo install --git https://github.com/coral-xyz/anchor avm --locked
avm install 0.30.1
avm use 0.30.1

solana --version    # 1.18+
anchor --version    # 0.30.1
```

## 2. Point the CLI at devnet and fund it

```bash
solana config set --url https://api.devnet.solana.com
solana-keygen new --outfile ~/.config/solana/id.json   # if you don't have one
solana airdrop 2
solana balance       # should show ~2 SOL
```

## 3. Build & deploy

```bash
cd anchor
anchor build
anchor deploy --provider.cluster devnet
```

The last command prints something like:

```
Program Id: 7qXk...your-real-program-id...J9Lp
Deploy success
```

**Copy that program ID — you'll paste it twice.**

## 4. Paste the program ID

### a) `anchor/programs/action_passport/src/lib.rs`

```rust
declare_id!("PASTE_YOUR_PROGRAM_ID_HERE");
```

Then re-run `anchor build` so the on-chain ID and the macro stay in sync.

### b) `client/src/lib/anchorClient.ts`

```ts
export const ACTION_PASSPORT_PROGRAM_ID = new PublicKey(
  "PASTE_YOUR_PROGRAM_ID_HERE"
);
```

## 5. Paste the real instruction discriminators

After `anchor build`, an IDL file is written to:

```
anchor/target/idl/action_passport.json
```

Open it. For each instruction you'll see something like:

```json
{
  "name": "init_passport",
  "discriminator": [123, 45, 67, 89, 10, 11, 12, 13],
  ...
}
```

Replace the `[0,0,0,0,0,0,0,0]` placeholders in `client/src/lib/anchorClient.ts`:

```ts
const DISCRIMINATOR_INIT_PASSPORT       = new Uint8Array([123, 45, 67, 89, 10, 11, 12, 13]);
const DISCRIMINATOR_UPDATE_LAST_ACTION  = new Uint8Array([/* the second one */]);
```

(Or, if you'd rather not paste numbers by hand, drop the IDL into
`client/src/lib/idl.json` and instantiate `@coral-xyz/anchor`'s `Program` —
Anchor will compute discriminators for you. The hand-rolled approach above
keeps the bundle small.)

## 6. Wire the program into the chat flow

The scaffold currently mirrors passport state in SQLite via
`/api/passport/*` so the demo runs without the Rust toolchain. To switch
to on-chain writes:

1. In `server/routes.ts`, replace `storage.upsertPassport(...)` with code
   that **builds an unsigned `Transaction`** using
   `buildInitPassportTx(...)` from `client/src/lib/anchorClient.ts` and
   returns the serialized tx to the client.
2. In `client/src/pages/app.tsx`, sign that returned transaction with the
   user's wallet (via `useWallet().sendSol`-style helper — the Privy
   `sendTransaction` API handles arbitrary `Transaction` objects, not just
   transfers).
3. Repeat for `recordAction` → `buildUpdateLastActionTx(...)`.

## 7. Verify on Solscan

After your first on-chain `init_passport`:

```
https://solscan.io/account/<USER_PUBKEY>?cluster=devnet
```

You should see the new `UserPassport` PDA and the program account owning it.
The Solscan link also makes a great demo screenshot.

---

### Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Program log: Error: incorrect program id` | You forgot to update one of the two `declare_id!` / `ACTION_PASSPORT_PROGRAM_ID` paste sites. |
| `0x65` / `InstructionFallbackNotFound` | Discriminators are still `[0,0,0,0,0,0,0,0]`. Paste them from the IDL. |
| `Insufficient funds` during deploy | `solana airdrop 2` again. Devnet limit is 2 SOL/request; you may need 2-3 requests. |
| `Account already exists` on `init_passport` | The PDA is already initialized — that's fine, the client should skip if `getAccountInfo` returns non-null. |
