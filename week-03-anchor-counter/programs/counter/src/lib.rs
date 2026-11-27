#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod state;

pub use instructions::*;

// Базовый Program ID
declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

#[program]
pub mod counter {
    use super::*;

    /// Создание и инициализация нового счётчика с правами authority
    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        instructions::handle_initialize(ctx)
    }

    /// Увеличение значения счётчика на 1 (только authority)
    pub fn increment(ctx: Context<UpdateCounter>) -> Result<()> {
        instructions::handle_increment(ctx)
    }

    /// Уменьшение значения счётчика на 1 (только authority, с проверкой на неотрицательность)
    pub fn decrement(ctx: Context<UpdateCounter>) -> Result<()> {
        instructions::handle_decrement(ctx)
    }

    /// Сброс значения счётчика в 0 (только authority)
    pub fn reset(ctx: Context<UpdateCounter>) -> Result<()> {
        instructions::handle_reset(ctx)
    }
}
