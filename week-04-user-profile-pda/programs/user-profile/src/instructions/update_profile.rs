use crate::errors::ProfileError;
use crate::state::UserProfile;
use anchor_lang::prelude::*;

/// Аккаунты для обновления профиля.
///
/// Anchor constraints:
/// - `mut`: аккаунт доступен для записи.
/// - `seeds = [UserProfile::SEED_PREFIX, authority.key().as_ref()]`: гарантирует, что обновляется именно PDA этого пользователя.
/// - `bump = user_profile.bump`: использует сохранённый bump без повторного вычисления в рантайме (экономия compute units).
/// - `has_one = authority @ ProfileError::Unauthorized`: подтверждает владение аккаунтом.
/// - `authority: Signer`: требует подписи транзакции владельцем.
#[derive(Accounts)]
pub struct UpdateProfile<'info> {
    #[account(
        mut,
        seeds = [UserProfile::SEED_PREFIX, authority.key().as_ref()],
        bump = user_profile.bump,
        has_one = authority @ ProfileError::Unauthorized
    )]
    pub user_profile: Account<'info, UserProfile>,

    pub authority: Signer<'info>,
}

pub fn handle_update_profile(
    ctx: Context<UpdateProfile>,
    new_username: String,
    new_bio: String,
) -> Result<()> {
    require!(!new_username.trim().is_empty(), ProfileError::EmptyUsername);
    require!(
        new_username.len() <= UserProfile::MAX_USERNAME_LEN,
        ProfileError::UsernameTooLong
    );
    require!(
        new_bio.len() <= UserProfile::MAX_BIO_LEN,
        ProfileError::BioTooLong
    );

    let clock = Clock::get()?;
    let user_profile = &mut ctx.accounts.user_profile;

    user_profile.username = new_username;
    user_profile.bio = new_bio;
    user_profile.updated_at = clock.unix_timestamp;

    msg!("Профиль пользователя успешно обновлен!");
    msg!("Username: {}", user_profile.username);
    msg!("Updated at: {}", user_profile.updated_at);
    Ok(())
}
