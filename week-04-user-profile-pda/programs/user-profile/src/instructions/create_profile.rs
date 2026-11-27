use crate::errors::ProfileError;
use crate::state::UserProfile;
use anchor_lang::prelude::*;

/// Аккаунты для создания профиля пользователя (PDA).
///
/// Anchor constraints:
/// - `init`: инициализирует новый аккаунт с дискриминатором Anchor.
/// - `payer = authority`: authority оплачивает создание аккаунта и rent exemption.
/// - `space = UserProfile::MAXIMUM_SIZE`: выделяет 353 байта под аккаунт.
/// - `seeds = [UserProfile::SEED_PREFIX, authority.key().as_ref()]`: детерминированный PDA адрес.
/// - `bump`: Anchor находит канонический bump seed при инициализации.
#[derive(Accounts)]
pub struct CreateProfile<'info> {
    #[account(
        init,
        payer = authority,
        space = UserProfile::MAXIMUM_SIZE,
        seeds = [UserProfile::SEED_PREFIX, authority.key().as_ref()],
        bump
    )]
    pub user_profile: Account<'info, UserProfile>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handle_create_profile(
    ctx: Context<CreateProfile>,
    username: String,
    bio: String,
) -> Result<()> {
    // Валидация входных данных
    require!(!username.trim().is_empty(), ProfileError::EmptyUsername);
    require!(
        username.len() <= UserProfile::MAX_USERNAME_LEN,
        ProfileError::UsernameTooLong
    );
    require!(
        bio.len() <= UserProfile::MAX_BIO_LEN,
        ProfileError::BioTooLong
    );

    let clock = Clock::get()?;
    let user_profile = &mut ctx.accounts.user_profile;

    user_profile.authority = ctx.accounts.authority.key();
    user_profile.username = username;
    user_profile.bio = bio;
    user_profile.created_at = clock.unix_timestamp;
    user_profile.updated_at = clock.unix_timestamp;
    user_profile.bump = ctx.bumps.user_profile;

    msg!("Профиль пользователя успешно создан!");
    msg!("Authority: {}", user_profile.authority);
    msg!("Username: {}", user_profile.username);
    msg!("PDA bump: {}", user_profile.bump);
    msg!("Created at: {}", user_profile.created_at);
    Ok(())
}
