use crate::errors::ProfileError;
use crate::state::UserProfile;
use anchor_lang::prelude::*;

/// Аккаунты для закрытия профиля пользователя.
///
/// Anchor constraints:
/// - `mut`: аккаунт модифицируется (очищается).
/// - `seeds = [UserProfile::SEED_PREFIX, authority.key().as_ref()]`: проверка PDA.
/// - `bump = user_profile.bump`: проверка bump.
/// - `has_one = authority @ ProfileError::Unauthorized`: проверка владельца.
/// - `close = authority`: закрывает аккаунт, обнуляет данные (защита от повторного использования)
///   и возвращает все lamports аренды (rent-exempt) на кошелёк authority!
#[derive(Accounts)]
pub struct DeleteProfile<'info> {
    #[account(
        mut,
        seeds = [UserProfile::SEED_PREFIX, authority.key().as_ref()],
        bump = user_profile.bump,
        has_one = authority @ ProfileError::Unauthorized,
        close = authority
    )]
    pub user_profile: Account<'info, UserProfile>,

    #[account(mut)]
    pub authority: Signer<'info>,
}

pub fn handle_delete_profile(ctx: Context<DeleteProfile>) -> Result<()> {
    msg!(
        "Профиль закрыт. Лампорты аренды возвращены authority: {}",
        ctx.accounts.authority.key()
    );
    Ok(())
}
