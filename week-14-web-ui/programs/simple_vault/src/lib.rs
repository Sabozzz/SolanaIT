use anchor_lang::prelude::*;
use anchor_lang::AccountsClose;
use anchor_spl::token::{self, Burn, Mint, MintTo, Token, TokenAccount, Transfer};

pub mod raydium;
use raydium::*;

declare_id!("26n5Bgya1Etz8GAuAyGBXASfwPEwzpwyPsDSFepfnLjj");

pub const DEPOSIT_FEE_BPS: u64 = 100; // 1% = 100 / 10_000
pub const BPS_DENOMINATOR: u64 = 10_000;

/// Считает комиссию 1% с депозита, чистую сумму для vault и количество shares.
pub fn calc_deposit_amounts(
    amount: u64,
    total_tokens: u64,
    total_shares: u64,
) -> Result<(u64, u64, u64)> {
    let fee = (amount as u128)
        .checked_mul(DEPOSIT_FEE_BPS as u128)
        .and_then(|v| v.checked_div(BPS_DENOMINATOR as u128))
        .and_then(|v| u64::try_from(v).ok())
        .ok_or(VaultError::MathOverflow)?;
    let net_amount = amount.checked_sub(fee).ok_or(VaultError::MathOverflow)?;
    let shares = if total_shares == 0 || total_tokens == 0 {
        net_amount
    } else {
        (net_amount as u128)
            .checked_mul(total_shares as u128)
            .and_then(|v| v.checked_div(total_tokens as u128))
            .and_then(|v| u64::try_from(v).ok())
            .ok_or(VaultError::MathOverflow)?
    };
    Ok((fee, net_amount, shares))
}

/// Считает сколько токенов положено при сжигании `shares_amount`.
pub fn calc_withdraw_tokens(
    shares_amount: u64,
    total_tokens: u64,
    total_shares: u64,
) -> Result<u64> {
    require!(total_shares > 0, VaultError::VaultEmpty);
    (shares_amount as u128)
        .checked_mul(total_tokens as u128)
        .and_then(|v| v.checked_div(total_shares as u128))
        .and_then(|v| u64::try_from(v).ok())
        .ok_or_else(|| error!(VaultError::MathOverflow))
}

fn execute_withdraw<'info>(
    ctx: Context<Withdraw<'info>>,
    shares_amount: u64,
    label: &str,
) -> Result<()> {
    require!(shares_amount > 0, VaultError::ZeroAmount);
    require!(!ctx.accounts.vault_state.in_market, VaultError::InMarket);

    let tokens_out = {
        let vault = &ctx.accounts.vault_state;
        calc_withdraw_tokens(shares_amount, vault.total_tokens, vault.total_shares)?
    };
    require!(tokens_out > 0, VaultError::WithdrawTooSmall);

    // 1. Сжигаем shares пользователя (подписывает сам пользователь)
    token::burn(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Burn {
                mint: ctx.accounts.share_mint.to_account_info(),
                from: ctx.accounts.user_share_account.to_account_info(),
                authority: ctx.accounts.user.to_account_info(),
            },
        ),
        shares_amount,
    )?;

    // 2. Отправляем токены: vault → пользователь (подписывает vault PDA)
    let token_mint_key = ctx.accounts.vault_state.token_mint;
    let seeds = &[
        b"vault".as_ref(),
        token_mint_key.as_ref(),
        &[ctx.accounts.vault_state.bump],
    ];
    let signer = &[&seeds[..]];

    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.vault_token_account.to_account_info(),
                to: ctx.accounts.user_token_account.to_account_info(),
                authority: ctx.accounts.vault_state.to_account_info(),
            },
            signer,
        ),
        tokens_out,
    )?;

    // 3. Обновляем vault и карточку пользователя
    let vault = &mut ctx.accounts.vault_state;
    vault.total_tokens = vault
        .total_tokens
        .checked_sub(tokens_out)
        .ok_or(VaultError::MathOverflow)?;
    vault.total_shares = vault
        .total_shares
        .checked_sub(shares_amount)
        .ok_or(VaultError::MathOverflow)?;

    // saturating: shares можно передать другому кошельку, тогда в карточке их может быть меньше
    let card = &mut ctx.accounts.user_card;
    card.deposited = card.deposited.saturating_sub(tokens_out);
    card.shares = card.shares.saturating_sub(shares_amount);

    msg!(
        "{}: {} shares -> {} tokens (total_tokens={}, total_shares={})",
        label,
        shares_amount,
        tokens_out,
        vault.total_tokens,
        vault.total_shares
    );

    // 4. Если у пользователя не осталось shares, закрываем карточку и возвращаем ренту
    ctx.accounts.user_share_account.reload()?;
    if ctx.accounts.user_share_account.amount == 0 {
        ctx.accounts
            .user_card
            .close(ctx.accounts.user.to_account_info())?;
        msg!("User card closed for: {}", ctx.accounts.user.key());
    }

    Ok(())
}

#[program]
pub mod simple_vault {
    use super::*;

    /// Создать vault для конкретного SPL-токена.
    /// Создаёт: VaultState PDA, vault_token_account PDA, share_mint PDA.
    pub fn initialize_vault(ctx: Context<InitializeVault>) -> Result<()> {
        let min_deposit = 10u64
            .checked_pow(ctx.accounts.token_mint.decimals as u32)
            .ok_or(VaultError::MathOverflow)?;

        let vault = &mut ctx.accounts.vault_state;
        vault.admin = ctx.accounts.admin.key();
        vault.token_mint = ctx.accounts.token_mint.key();
        vault.vault_token_account = ctx.accounts.vault_token_account.key();
        vault.share_mint = ctx.accounts.share_mint.key();
        vault.total_tokens = 0;
        vault.total_shares = 0;
        vault.bump = ctx.bumps.vault_state;
        vault.fee_wallet = ctx.accounts.fee_wallet.key();
        vault.min_deposit = min_deposit;
        vault.paused = false;
        vault.total_fees_a = 0;
        vault.total_fees_b = 0;

        msg!(
            "Vault initialized for mint: {} (fee_wallet={}, min_deposit={})",
            vault.token_mint,
            vault.fee_wallet,
            vault.min_deposit
        );
        Ok(())
    }

    /// Админ может приостановить или возобновить депозиты.
    pub fn set_paused(ctx: Context<SetPaused>, paused: bool) -> Result<()> {
        ctx.accounts.vault_state.paused = paused;
        msg!("Vault paused set to: {}", paused);
        Ok(())
    }

    /// Создать личную «карточку» пользователя в vault.
    /// У каждого пользователя ровно одна карточка (PDA от vault + user).
    pub fn create_user_card(ctx: Context<CreateUserCard>) -> Result<()> {
        let card = &mut ctx.accounts.user_card;
        card.vault = ctx.accounts.vault_state.key();
        card.owner = ctx.accounts.user.key();
        card.bump = ctx.bumps.user_card;

        msg!("User card created for: {}", card.owner);
        Ok(())
    }

    /// Закрыть карточку и вернуть ренту, если на карточке не осталось shares.
    pub fn close_user_card(ctx: Context<CloseUserCard>) -> Result<()> {
        msg!("User card closed for: {}", ctx.accounts.user.key());
        Ok(())
    }

    /// Пользователь вносит `amount` токенов → 1% комиссия уходит на fee_wallet,
    /// остаток зачисляется в vault, пользователь получает share-токены.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::ZeroAmount);
        require!(!ctx.accounts.vault_state.paused, VaultError::VaultPaused);
        require!(!ctx.accounts.vault_state.in_market, VaultError::InMarket);
        require!(
            amount >= ctx.accounts.vault_state.min_deposit,
            VaultError::DepositTooSmall
        );

        let (fee, net_amount, shares) = {
            let vault = &ctx.accounts.vault_state;
            calc_deposit_amounts(amount, vault.total_tokens, vault.total_shares)?
        };
        require!(shares > 0, VaultError::SharesTooSmall);

        // 1. Переводим чистую сумму: пользователь → vault
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.user_token_account.to_account_info(),
                    to: ctx.accounts.vault_token_account.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            net_amount,
        )?;

        // 2. Переводим комиссию 1%: пользователь → fee_wallet
        if fee > 0 {
            token::transfer(
                CpiContext::new(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.user_token_account.to_account_info(),
                        to: ctx.accounts.fee_wallet.to_account_info(),
                        authority: ctx.accounts.user.to_account_info(),
                    },
                ),
                fee,
            )?;
        }

        // 3. Печатаем shares пользователю (подписывает vault PDA)
        let token_mint_key = ctx.accounts.vault_state.token_mint;
        let seeds = &[
            b"vault".as_ref(),
            token_mint_key.as_ref(),
            &[ctx.accounts.vault_state.bump],
        ];
        let signer = &[&seeds[..]];

        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    to: ctx.accounts.user_share_account.to_account_info(),
                    authority: ctx.accounts.vault_state.to_account_info(),
                },
                signer,
            ),
            shares,
        )?;

        // 4. Обновляем vault и карточку пользователя
        let vault = &mut ctx.accounts.vault_state;
        vault.total_tokens = vault
            .total_tokens
            .checked_add(net_amount)
            .ok_or(VaultError::MathOverflow)?;
        vault.total_shares = vault
            .total_shares
            .checked_add(shares)
            .ok_or(VaultError::MathOverflow)?;

        let card = &mut ctx.accounts.user_card;
        card.deposited = card
            .deposited
            .checked_add(net_amount)
            .ok_or(VaultError::MathOverflow)?;
        card.shares = card
            .shares
            .checked_add(shares)
            .ok_or(VaultError::MathOverflow)?;

        msg!(
            "Deposit: {} tokens (fee={}, net={}) -> {} shares (total_tokens={}, total_shares={})",
            amount,
            fee,
            net_amount,
            shares,
            vault.total_tokens,
            vault.total_shares
        );
        Ok(())
    }

    /// Пользователь возвращает `shares_amount` share-токенов → забирает свои токены.
    /// Если после вывода у пользователя не осталось shares, карточка закрывается.
    pub fn withdraw(ctx: Context<Withdraw>, shares_amount: u64) -> Result<()> {
        execute_withdraw(ctx, shares_amount, "Withdraw")
    }

    /// Сжигает все shares пользователя за один вызов, выводит токены и закрывает карточку.
    pub fn withdraw_all(ctx: Context<Withdraw>) -> Result<()> {
        let shares_amount = ctx.accounts.user_share_account.amount;
        execute_withdraw(ctx, shares_amount, "WithdrawAll")
    }

    // ─── Недели 12–13: Raydium CLMM (код в raydium.rs) ──────────────────────

    /// Админ заводит vault второй токен пары (TOKEN_B пула).
    pub fn add_pair_token(ctx: Context<AddPairToken>) -> Result<()> {
        raydium::add_pair_token(ctx)
    }

    /// Неделя 12. Админ обменивает токены vault через пул Raydium.
    pub fn swap<'a, 'b, 'c: 'info, 'info>(
        ctx: Context<'a, 'b, 'c, 'info, VaultSwap<'info>>,
        amount_in: u64,
        min_amount_out: u64,
        a_to_b: bool,
    ) -> Result<()> {
        raydium::swap(ctx, amount_in, min_amount_out, a_to_b)
    }

    /// Неделя 13. Админ открывает позицию vault в ценовом диапазоне.
    pub fn open_position<'a, 'b, 'c: 'info, 'info>(
        ctx: Context<'a, 'b, 'c, 'info, VaultOpenPosition<'info>>,
        tick_lower_index: i32,
        tick_upper_index: i32,
        tick_array_lower_start_index: i32,
        tick_array_upper_start_index: i32,
        amount_0_max: u64,
        amount_1_max: u64,
        base_0: bool,
    ) -> Result<()> {
        raydium::open_position(
            ctx,
            tick_lower_index,
            tick_upper_index,
            tick_array_lower_start_index,
            tick_array_upper_start_index,
            amount_0_max,
            amount_1_max,
            base_0,
        )
    }

    /// Неделя 13. Админ докладывает токены в уже открытую позицию.
    pub fn increase_liquidity<'a, 'b, 'c: 'info, 'info>(
        ctx: Context<'a, 'b, 'c, 'info, VaultPosition<'info>>,
        amount_0_max: u64,
        amount_1_max: u64,
        base_0: bool,
    ) -> Result<()> {
        raydium::increase_liquidity(ctx, amount_0_max, amount_1_max, base_0)
    }

    /// Неделя 13. Админ забирает накопленные комиссии позиции в vault.
    pub fn collect_fees<'a, 'b, 'c: 'info, 'info>(
        ctx: Context<'a, 'b, 'c, 'info, VaultPosition<'info>>,
    ) -> Result<()> {
        raydium::collect_fees(ctx)
    }

    /// Неделя 13. Админ закрывает позицию: всё возвращается в vault.
    pub fn close_position<'a, 'b, 'c: 'info, 'info>(
        ctx: Context<'a, 'b, 'c, 'info, VaultPosition<'info>>,
        amount_0_min: u64,
        amount_1_min: u64,
    ) -> Result<()> {
        raydium::close_position(ctx, amount_0_min, amount_1_min)
    }

    /// Вернуть vault в обычный режим, когда всё снова в TOKEN_A.
    pub fn sync_vault(ctx: Context<SyncVault>) -> Result<()> {
        raydium::sync_vault(ctx)
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Accounts
// ─────────────────────────────────────────────────────────────────────────────

#[derive(Accounts)]
pub struct InitializeVault<'info> {
    /// VaultState PDA — seeds: ["vault", token_mint]
    #[account(
        init,
        payer = admin,
        space = VaultState::LEN,
        seeds = [b"vault", token_mint.key().as_ref()],
        bump,
    )]
    pub vault_state: Account<'info, VaultState>,

    /// Token account, принадлежащий vault PDA
    #[account(
        init,
        payer = admin,
        token::mint = token_mint,
        token::authority = vault_state,
        seeds = [b"vault_tokens", token_mint.key().as_ref()],
        bump,
    )]
    pub vault_token_account: Account<'info, TokenAccount>,

    /// Mint для shares — выпускается vault PDA
    #[account(
        init,
        payer = admin,
        mint::decimals = 6,
        mint::authority = vault_state,
        seeds = [b"share_mint", token_mint.key().as_ref()],
        bump,
    )]
    pub share_mint: Account<'info, Mint>,

    /// SPL-токен, который принимает vault
    pub token_mint: Account<'info, Mint>,

    /// Токен-аккаунт для комиссии 1% с депозитов
    #[account(
        token::mint = token_mint,
    )]
    pub fee_wallet: Account<'info, TokenAccount>,

    #[account(mut)]
    pub admin: Signer<'info>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct SetPaused<'info> {
    #[account(
        mut,
        has_one = admin @ VaultError::Unauthorized,
        seeds = [b"vault", vault_state.token_mint.as_ref()],
        bump = vault_state.bump,
    )]
    pub vault_state: Account<'info, VaultState>,

    pub admin: Signer<'info>,
}

#[derive(Accounts)]
pub struct CreateUserCard<'info> {
    #[account(
        seeds = [b"vault", vault_state.token_mint.as_ref()],
        bump = vault_state.bump,
    )]
    pub vault_state: Account<'info, VaultState>,

    /// UserCard PDA — seeds: ["user_card", vault_state, user]
    #[account(
        init,
        payer = user,
        space = UserCard::LEN,
        seeds = [b"user_card", vault_state.key().as_ref(), user.key().as_ref()],
        bump,
    )]
    pub user_card: Account<'info, UserCard>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CloseUserCard<'info> {
    #[account(
        seeds = [b"vault", vault_state.token_mint.as_ref()],
        bump = vault_state.bump,
    )]
    pub vault_state: Account<'info, VaultState>,

    #[account(
        mut,
        close = user,
        constraint = user_card.shares == 0 @ VaultError::SharesRemaining,
        seeds = [b"user_card", vault_state.key().as_ref(), user.key().as_ref()],
        bump = user_card.bump,
    )]
    pub user_card: Account<'info, UserCard>,

    #[account(mut)]
    pub user: Signer<'info>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(
        mut,
        seeds = [b"vault", vault_state.token_mint.as_ref()],
        bump = vault_state.bump,
    )]
    pub vault_state: Account<'info, VaultState>,

    /// Карточка пользователя — депозит возможен только после create_user_card
    #[account(
        mut,
        seeds = [b"user_card", vault_state.key().as_ref(), user.key().as_ref()],
        bump = user_card.bump,
    )]
    pub user_card: Account<'info, UserCard>,

    /// Токен-аккаунт vault — принимает чистый депозит
    #[account(
        mut,
        seeds = [b"vault_tokens", vault_state.token_mint.as_ref()],
        bump,
        token::mint = vault_state.token_mint,
        token::authority = vault_state,
    )]
    pub vault_token_account: Account<'info, TokenAccount>,

    /// Токен-аккаунт для комиссии 1%
    #[account(
        mut,
        address = vault_state.fee_wallet @ VaultError::InvalidFeeWallet,
        token::mint = vault_state.token_mint,
    )]
    pub fee_wallet: Account<'info, TokenAccount>,

    /// Share mint — vault печатает shares
    #[account(
        mut,
        seeds = [b"share_mint", vault_state.token_mint.as_ref()],
        bump,
        mint::authority = vault_state,
    )]
    pub share_mint: Account<'info, Mint>,

    /// Токен-аккаунт пользователя (откуда списываем токены)
    #[account(
        mut,
        token::mint = vault_state.token_mint,
        token::authority = user,
    )]
    pub user_token_account: Account<'info, TokenAccount>,

    /// Share-аккаунт пользователя (куда придут shares)
    #[account(
        mut,
        token::mint = share_mint,
        token::authority = user,
    )]
    pub user_share_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    #[account(
        mut,
        seeds = [b"vault", vault_state.token_mint.as_ref()],
        bump = vault_state.bump,
    )]
    pub vault_state: Account<'info, VaultState>,

    /// Карточка пользователя — вывод возможен только с карточкой
    #[account(
        mut,
        seeds = [b"user_card", vault_state.key().as_ref(), user.key().as_ref()],
        bump = user_card.bump,
    )]
    pub user_card: Account<'info, UserCard>,

    /// Токен-аккаунт vault — отправляет токены пользователю
    #[account(
        mut,
        seeds = [b"vault_tokens", vault_state.token_mint.as_ref()],
        bump,
        token::mint = vault_state.token_mint,
        token::authority = vault_state,
    )]
    pub vault_token_account: Account<'info, TokenAccount>,

    /// Share mint — тут сжигаются shares
    #[account(
        mut,
        seeds = [b"share_mint", vault_state.token_mint.as_ref()],
        bump,
        mint::authority = vault_state,
    )]
    pub share_mint: Account<'info, Mint>,

    /// Токен-аккаунт пользователя (куда придут токены)
    #[account(
        mut,
        token::mint = vault_state.token_mint,
        token::authority = user,
    )]
    pub user_token_account: Account<'info, TokenAccount>,

    /// Share-аккаунт пользователя (откуда сжигаем shares)
    #[account(
        mut,
        token::mint = share_mint,
        token::authority = user,
    )]
    pub user_share_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub token_program: Program<'info, Token>,
}

// ─────────────────────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────────────────────

#[account]
#[derive(Default)]
pub struct VaultState {
    pub admin: Pubkey,               // 32
    pub token_mint: Pubkey,          // 32 — SPL-токен vault'а
    pub vault_token_account: Pubkey, // 32 — PDA для токенов
    pub share_mint: Pubkey,          // 32 — mint для shares
    pub total_tokens: u64,           // 8  — всего токенов в vault
    pub total_shares: u64,           // 8  — всего выпущено shares
    pub bump: u8,                    // 1
    pub token_mint_b: Pubkey,        // 32 — второй токен пары (неделя 12), default = нет
    pub vault_token_account_b: Pubkey, // 32 — PDA для TOKEN_B
    pub position_nft_mint: Pubkey,   // 32 — NFT открытой позиции (неделя 13), default = нет
    pub in_market: bool,             // 1  — деньги в TOKEN_B/позиции: deposit и withdraw на паузе
    pub fee_wallet: Pubkey,          // 32 — токен-аккаунт для комиссии 1% с депозитов
    pub min_deposit: u64,            // 8  — минимальный депозит (по умолчанию 1 токен)
    pub paused: bool,                // 1  — админ приостановил депозиты
    pub total_fees_a: u64,           // 8  — всего собрано комиссий CLMM в TOKEN_A
    pub total_fees_b: u64,           // 8  — всего собрано комиссий CLMM в TOKEN_B
}

impl VaultState {
    pub const LEN: usize =
        8 + 32 + 32 + 32 + 32 + 8 + 8 + 1 + 32 + 32 + 32 + 1 + 32 + 8 + 1 + 8 + 8;
}

/// Карточка пользователя в vault.
#[account]
#[derive(Default)]
pub struct UserCard {
    pub vault: Pubkey,  // 32 — к какому vault относится
    pub owner: Pubkey,  // 32 — владелец карточки
    pub deposited: u64, // 8  — сколько токенов внёс пользователь (за вычетом комиссии)
    pub shares: u64,    // 8  — сколько shares у пользователя
    pub bump: u8,       // 1
}

impl UserCard {
    pub const LEN: usize = 8 + 32 + 32 + 8 + 8 + 1;
}

// ─────────────────────────────────────────────────────────────────────────────
// Errors
// ─────────────────────────────────────────────────────────────────────────────

#[error_code]
pub enum VaultError {
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Shares would be zero - deposit too small")]
    SharesTooSmall,
    #[msg("Vault is empty")]
    VaultEmpty,
    #[msg("Withdraw amount too small")]
    WithdrawTooSmall,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Unauthorized: only admin can call this")]
    Unauthorized,
    #[msg("Vault funds are in the market: deposit/withdraw paused until sync_vault")]
    InMarket,
    #[msg("Pair token (TOKEN_B) is not set: call add_pair_token")]
    PairNotSet,
    #[msg("Pair token must differ from vault token")]
    SameToken,
    #[msg("Pool does not match vault token pair")]
    WrongPool,
    #[msg("tick_lower must be less than tick_upper")]
    InvalidTickRange,
    #[msg("Position is already open")]
    PositionAlreadyOpen,
    #[msg("No open position")]
    NoOpenPosition,
    #[msg("Cannot sync: position is still open, call close_position first")]
    PositionOpen,
    #[msg("Cannot sync: vault still holds TOKEN_B, swap it back to TOKEN_A first")]
    TokenBNotZero,
    #[msg("Deposit amount is below minimum")]
    DepositTooSmall,
    #[msg("Vault deposits are paused")]
    VaultPaused,
    #[msg("Invalid fee wallet")]
    InvalidFeeWallet,
    #[msg("Cannot close card while shares remain")]
    SharesRemaining,
    #[msg("Swap exceeds 50% of vault TOKEN_A balance")]
    SwapLimitExceeded,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vault_state_len_matches_serialized_size() {
        let default_state = VaultState::default();
        let serialized_len = borsh::to_vec(&default_state).unwrap().len();
        assert_eq!(VaultState::LEN, 8 + serialized_len);
    }

    #[test]
    fn deposit_fee_and_shares_math() {
        // Первый депозит: 100 токенов -> fee 1, net 99, shares 99
        let (fee, net, shares) = calc_deposit_amounts(100_000_000, 0, 0).unwrap();
        assert_eq!(fee, 1_000_000);
        assert_eq!(net, 99_000_000);
        assert_eq!(shares, 99_000_000);

        // После прибыли vault (99 -> 198 токенов при 99 shares):
        // второй депозит 100 токенов -> fee 1, net 99 -> 49.5 shares -> 49_500_000
        let (fee2, net2, shares2) = calc_deposit_amounts(100_000_000, 198_000_000, 99_000_000).unwrap();
        assert_eq!(fee2, 1_000_000);
        assert_eq!(net2, 99_000_000);
        assert_eq!(shares2, 49_500_000);
    }

    #[test]
    fn withdraw_tokens_math() {
        assert_eq!(calc_withdraw_tokens(50_000_000, 100_000_000, 100_000_000).unwrap(), 50_000_000);
        assert_eq!(calc_withdraw_tokens(2, 2, 3).unwrap(), 1);
        assert!(calc_withdraw_tokens(1, 0, 0).is_err());
    }
}
