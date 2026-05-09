// Run with `anchor test` after `anchor build`. Requires a local validator or
// devnet config in Anchor.toml. The program ID below must match the one
// produced by `anchor build` (in target/idl/action_passport.json).

import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { ActionPassport } from "../target/types/action_passport";
import { expect } from "chai";

describe("action_passport", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.ActionPassport as Program<ActionPassport>;

  const owner = provider.wallet.publicKey;
  const [passportPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("passport"), owner.toBuffer()],
    program.programId
  );

  it("initializes a passport", async () => {
    await program.methods.initPassport().accountsPartial({ passport: passportPda, owner }).rpc();
    const acc = await program.account.userPassport.fetch(passportPda);
    expect(acc.owner.equals(owner)).to.be.true;
    expect(acc.safetyScore).to.equal(100);
    expect(acc.lastAction).to.equal("");
  });

  it("records a new action", async () => {
    await program.methods
      .updateLastAction("Sent 0.01 SOL on devnet", 85)
      .accountsPartial({ passport: passportPda, owner })
      .rpc();
    const acc = await program.account.userPassport.fetch(passportPda);
    expect(acc.lastAction).to.equal("Sent 0.01 SOL on devnet");
    expect(acc.safetyScore).to.equal(85);
  });

  it("rejects oversize actions", async () => {
    const tooLong = "x".repeat(121);
    let threw = false;
    try {
      await program.methods
        .updateLastAction(tooLong, 50)
        .accountsPartial({ passport: passportPda, owner })
        .rpc();
    } catch {
      threw = true;
    }
    expect(threw).to.equal(true);
  });
});
