use crate::instructions::increment::UpdateCounter;
use anchor_lang::prelude::*;

pub fn handle_reset(ctx: Context<UpdateCounter>) -> Result<()> {
    let counter = &mut ctx.accounts.counter;
    counter.count = 0;

    msg!("Счётчик успешно сброшен в 0");
    Ok(())
}
