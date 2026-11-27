use crate::errors::CounterError;
use crate::instructions::increment::UpdateCounter;
use anchor_lang::prelude::*;

pub fn handle_decrement(ctx: Context<UpdateCounter>) -> Result<()> {
    let counter = &mut ctx.accounts.counter;
    require!(counter.count > 0, CounterError::Underflow);

    counter.count = counter
        .count
        .checked_sub(1)
        .ok_or(error!(CounterError::Underflow))?;

    msg!("Счётчик уменьшен (-1). Новое значение: {}", counter.count);
    Ok(())
}
