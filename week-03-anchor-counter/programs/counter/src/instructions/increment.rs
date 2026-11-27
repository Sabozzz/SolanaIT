use crate::errors::CounterError;
use crate::state::Counter;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct UpdateCounter<'info> {
    #[account(
        mut,
        has_one = authority @ CounterError::Unauthorized
    )]
    pub counter: Account<'info, Counter>,

    pub authority: Signer<'info>,
}

pub fn handle_increment(ctx: Context<UpdateCounter>) -> Result<()> {
    let counter = &mut ctx.accounts.counter;
    counter.count = counter
        .count
        .checked_add(1)
        .ok_or(error!(CounterError::Overflow))?;

    msg!("Счётчик увеличен (+1). Новое значение: {}", counter.count);
    Ok(())
}
