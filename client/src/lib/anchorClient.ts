// Thin client for the action_passport Anchor program.
//
// This module is intentionally NOT wired into the chat flow yet — the demo's
// "Initialize Passport" and "Record Action" flows currently mirror the program
// in SQLite via /api/passport/* so the scaffold runs without deploying Rust.
//
// To switch to the real on-chain program:
//   1. Build & deploy the Anchor program (anchor/) to devnet.
//   2. Copy the IDL from anchor/target/idl/action_passport.json into client/src/lib/idl.json.
//   3. Replace the storage.upsertPassport / storage.recordAction calls in
//      server/routes.ts with calls that build & return unsigned transactions
//      for the frontend to sign with the user's wallet.
//   4. Use the helpers below in the frontend to derive PDAs and decode account data.
//
// The shape mirrors what `@coral-xyz/anchor` would generate, but we keep the
// code dependency-free so the scaffold installs cleanly with no Anchor toolchain.

import { Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";

// PASTE the program ID printed by `anchor deploy --provider.cluster devnet`.
export const ACTION_PASSPORT_PROGRAM_ID = new PublicKey(
  "Pass1111111111111111111111111111111111111111"
);

const PASSPORT_SEED = new TextEncoder().encode("passport");

export function passportPda(owner: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [PASSPORT_SEED, owner.toBuffer()],
    ACTION_PASSPORT_PROGRAM_ID
  );
}

// Discriminators are the first 8 bytes of sha256("global:<ix_name>"). Anchor
// fills these in automatically when you generate from an IDL — paste the real
// values from `anchor build` here.
const DISCRIMINATOR_INIT_PASSPORT = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0]);
const DISCRIMINATOR_UPDATE_LAST_ACTION = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0]);

export function buildInitPassportIx(owner: PublicKey): TransactionInstruction {
  const [pda] = passportPda(owner);
  return new TransactionInstruction({
    programId: ACTION_PASSPORT_PROGRAM_ID,
    keys: [
      { pubkey: pda, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(DISCRIMINATOR_INIT_PASSPORT),
  });
}

export function buildUpdateLastActionIx(
  owner: PublicKey,
  action: string,
  safetyScore: number
): TransactionInstruction {
  const [pda] = passportPda(owner);
  // Borsh layout: [disc(8)] [actionLen(4 LE)] [actionBytes] [safety(1)]
  const actionBytes = new TextEncoder().encode(action);
  const buf = Buffer.alloc(8 + 4 + actionBytes.length + 1);
  buf.set(DISCRIMINATOR_UPDATE_LAST_ACTION, 0);
  buf.writeUInt32LE(actionBytes.length, 8);
  buf.set(actionBytes, 12);
  buf.writeUInt8(safetyScore & 0xff, 12 + actionBytes.length);

  return new TransactionInstruction({
    programId: ACTION_PASSPORT_PROGRAM_ID,
    keys: [
      { pubkey: pda, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false },
    ],
    data: buf,
  });
}

export async function fetchPassport(connection: Connection, owner: PublicKey) {
  const [pda] = passportPda(owner);
  const acc = await connection.getAccountInfo(pda);
  if (!acc) return null;
  // Skip 8-byte discriminator
  const data = acc.data.slice(8);
  const ownerKey = new PublicKey(data.slice(0, 32));
  const createdAt = Number(data.readBigInt64LE(32));
  const safetyScore = data.readUInt8(40);
  // 41 = bump
  const actionLen = data.readUInt32LE(42);
  const lastAction = data.slice(46, 46 + actionLen).toString("utf8");
  return { pda, owner: ownerKey, createdAt, safetyScore, lastAction };
}

export function buildInitPassportTx(owner: PublicKey): Transaction {
  return new Transaction().add(buildInitPassportIx(owner));
}

export function buildUpdateLastActionTx(
  owner: PublicKey,
  action: string,
  safetyScore: number
): Transaction {
  return new Transaction().add(buildUpdateLastActionIx(owner, action, safetyScore));
}
