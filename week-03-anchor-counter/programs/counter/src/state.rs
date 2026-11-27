use anchor_lang::prelude::*;

/// Состояние аккаунта Counter в Anchor.
///
/// #[account] генерирует 8-байтовый дискриминатор Anchor, реализует
/// сериализацию/десериализацию Borsh, а также привязку к программе (owner check).
#[account]
#[derive(InitSpace)]
pub struct Counter {
    /// Публичный ключ владельца счётчика.
    /// Используется для проверки прав через constraint `has_one = authority`.
    pub authority: Pubkey,

    /// Текущее неотрицательное значение счётчика (u64).
    pub count: u64,
}

impl Counter {
    /// Полный размер аккаунта:
    /// 8 байт (дискриминатор Anchor) + 32 байта (authority Pubkey) + 8 байт (count u64) = 48 байт.
    pub const MAXIMUM_SIZE: usize = 8 + 32 + 8;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_counter_space_calculation() {
        assert_eq!(Counter::MAXIMUM_SIZE, 48);
    }
}
