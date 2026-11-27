#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod state;

pub use instructions::*;

// Базовый Program ID
declare_id!("UP11111111111111111111111111111111111111111");

#[program]
pub mod user_profile {
    use super::*;

    /// Создание нового профиля пользователя (PDA)
    pub fn create_profile(
        ctx: Context<CreateProfile>,
        username: String,
        bio: String,
    ) -> Result<()> {
        instructions::handle_create_profile(ctx, username, bio)
    }

    /// Обновление имени и описания существующего профиля
    pub fn update_profile(
        ctx: Context<UpdateProfile>,
        new_username: String,
        new_bio: String,
    ) -> Result<()> {
        instructions::handle_update_profile(ctx, new_username, new_bio)
    }

    /// Закрытие профиля с возвратом аренды владельцу (authority)
    pub fn delete_profile(ctx: Context<DeleteProfile>) -> Result<()> {
        instructions::handle_delete_profile(ctx)
    }
}
