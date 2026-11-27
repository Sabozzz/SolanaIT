use anchor_lang::prelude::*;

/// Аккаунт профиля пользователя, хранящийся в уникальном PDA.
///
/// PDA вычисляется детерминированно:
/// `Pubkey::find_program_address(&[b"user-profile", authority.as_ref()], program_id)`
#[account]
pub struct UserProfile {
    /// Публичный ключ владельца профиля
    pub authority: Pubkey,

    /// Имя пользователя (до 32 байт)
    pub username: String,

    /// Биография / описание профиля (до 256 байт)
    pub bio: String,

    /// Unix timestamp времени создания (из Clock sysvar)
    pub created_at: i64,

    /// Unix timestamp последнего обновления (из Clock sysvar)
    pub updated_at: i64,

    /// Канонический bump seed вычисленного PDA
    pub bump: u8,
}

impl UserProfile {
    /// Фиксированный строковый префикс для вычисления PDA профиля:
    pub const SEED_PREFIX: &'static [u8] = b"user-profile";

    /// Максимально допустимая длина username в байтах/символах
    pub const MAX_USERNAME_LEN: usize = 32;

    /// Максимально допустимая длина bio в байтах/символах
    pub const MAX_BIO_LEN: usize = 256;

    /// Полный размер аккаунта при аллокации:
    /// 8 (Anchor discriminator)
    /// + 32 (authority Pubkey)
    /// + 4 + 32 (String username: 4 байта длины Borsh + 32 байта данных)
    /// + 4 + 256 (String bio: 4 байта длины Borsh + 256 байт данных)
    /// + 8 (created_at i64)
    /// + 8 (updated_at i64)
    /// + 1 (bump u8)
    /// = 353 байта.
    pub const MAXIMUM_SIZE: usize =
        8 + 32 + (4 + Self::MAX_USERNAME_LEN) + (4 + Self::MAX_BIO_LEN) + 8 + 8 + 1;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_maximum_size_calculation() {
        assert_eq!(UserProfile::MAXIMUM_SIZE, 353);
    }

    #[test]
    fn test_seed_prefix() {
        assert_eq!(UserProfile::SEED_PREFIX, b"user-profile");
    }
}
