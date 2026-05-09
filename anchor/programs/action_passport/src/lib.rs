// action_passport — a deliberately tiny Anchor program.
//
// One PDA per wallet (UserPassport) records the user's last natural-language
// action and a safety score (0-100) computed off-chain by the copilot. It
// exists so the demo touches a real custom on-chain program without having
// to maintain DeFi math.
//
// Replace the placeholder program ID with the one printed by
// `anchor build && anchor deploy --provider.cluster devnet`.

use anchor_lang::prelude::*;

declare_id!("Pass1111111111111111111111111111111111111111");

#[program]
pub mod action_passport {
    use super::*;

    /// Create the UserPassport PDA for `owner`. Idempotent on the client side
    /// (call only when `getAccountInfo` returns null).
    pub fn init_passport(ctx: Context<InitPassport>) -> Result<()> {
        let passport = &mut ctx.accounts.passport;
        passport.owner = ctx.accounts.owner.key();
        passport.created_at = Clock::get()?.unix_timestamp;
        passport.last_action = String::new();
        passport.safety_score = 100;
        passport.bump = ctx.bumps.passport;
        Ok(())
    }

    /// Append a new action log entry. The off-chain copilot computes the
    /// safety score and a short human-readable summary, then signs+sends a
    /// transaction calling this instruction.
    pub fn update_last_action(
        ctx: Context<UpdateLastAction>,
        action: String,
        safety_score: u8,
    ) -> Result<()> {
        require!(action.len() <= MAX_ACTION_LEN, PassportError::ActionTooLong);
        require!(safety_score <= 100, PassportError::SafetyOutOfRange);

        let passport = &mut ctx.accounts.passport;
        passport.last_action = action;
        passport.safety_score = safety_score;
        Ok(())
    }
}

pub const MAX_ACTION_LEN: usize = 120;

#[account]
pub struct UserPassport {
    pub owner: Pubkey,        // 32
    pub created_at: i64,      //  8
    pub safety_score: u8,     //  1
    pub bump: u8,             //  1
    pub last_action: String,  // 4 + MAX_ACTION_LEN
}

impl UserPassport {
    // 8 (discriminator) + 32 + 8 + 1 + 1 + (4 + 120) = 174
    pub const SIZE: usize = 8 + 32 + 8 + 1 + 1 + 4 + MAX_ACTION_LEN;
}

#[derive(Accounts)]
pub struct InitPassport<'info> {
    #[account(
        init,
        payer = owner,
        space = UserPassport::SIZE,
        seeds = [b"passport", owner.key().as_ref()],
        bump,
    )]
    pub passport: Account<'info, UserPassport>,

    #[account(mut)]
    pub owner: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateLastAction<'info> {
    #[account(
        mut,
        seeds = [b"passport", owner.key().as_ref()],
        bump = passport.bump,
        has_one = owner,
    )]
    pub passport: Account<'info, UserPassport>,

    pub owner: Signer<'info>,
}

#[error_code]
pub enum PassportError {
    #[msg("Action string exceeds maximum length")]
    ActionTooLong,
    #[msg("Safety score must be 0-100")]
    SafetyOutOfRange,
}
