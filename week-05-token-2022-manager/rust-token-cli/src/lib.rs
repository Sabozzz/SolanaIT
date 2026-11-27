// =============================================================================
// token-2022-helper — Rust утилиты для работы с Token Extensions
// =============================================================================

use solana_pubkey::Pubkey;
use spl_token_2022::extension::ExtensionType;
use spl_token_2022::state::Mint;
use thiserror::Error;

#[derive(Error, Debug, PartialEq)]
pub enum TokenError {
    #[error("Количество десятичных знаков ({0}) превышает максимально допустимое (18).")]
    InvalidDecimals(u8),

    #[error("Некорректный формат строки числа: {0}")]
    InvalidNumberFormat(String),

    #[error("Количество дробных знаков превышает decimals: {0} > {1}")]
    TooManyDecimals(usize, u8),

    #[error("Целочисленное переполнение при конвертации количества токенов.")]
    Overflow,
}

/// Конфигурация создаваемого токена стандарта Token-2022.
#[derive(Debug, Clone)]
pub struct TokenConfig {
    pub name: String,
    pub symbol: String,
    pub uri: String,
    pub decimals: u8,
    pub mint_authority: Pubkey,
    pub update_authority: Pubkey,
}

impl TokenConfig {
    pub fn new(
        name: String,
        symbol: String,
        uri: String,
        decimals: u8,
        mint_authority: Pubkey,
        update_authority: Pubkey,
    ) -> Result<Self, TokenError> {
        if decimals > 18 {
            return Err(TokenError::InvalidDecimals(decimals));
        }
        Ok(Self {
            name,
            symbol,
            uri,
            decimals,
            mint_authority,
            update_authority,
        })
    }

    /// Рассчитывает минимально необходимый размер Mint аккаунта (в байтах)
    /// с учетом расширения MetadataPointer и встроенных метаданных.
    pub fn calculate_mint_account_size(&self) -> usize {
        // Базовый размер минта (82 байта) + MetadataPointer (расширение)
        let base_len =
            ExtensionType::try_calculate_account_len::<Mint>(&[ExtensionType::MetadataPointer])
                .unwrap_or(234);

        // Размер сериализованной структуры TokenMetadata:
        // UpdateAuthority (32) + Mint (32) + 4+name + 4+symbol + 4+uri + 4(additional)
        let metadata_raw_len =
            32 + 32 + 4 + self.name.len() + 4 + self.symbol.len() + 4 + self.uri.len() + 4;

        // Расширение переменной длины: 2 байта Type + 2 байта Length + тело метаданных
        let extension_overhead = 4;

        base_len + extension_overhead + metadata_raw_len
    }
}

/// Математический модуль для работы с дробными суммами токенов без потерь точности.
pub struct TokenMath;

impl TokenMath {
    /// Парсит строку "123.456" в неделимые единицы u64 с учетом decimals.
    pub fn parse_amount(amount_str: &str, decimals: u8) -> Result<u64, TokenError> {
        if decimals > 18 {
            return Err(TokenError::InvalidDecimals(decimals));
        }

        let clean = amount_str.trim();
        if clean.is_empty() {
            return Err(TokenError::InvalidNumberFormat("Пустая строка".to_string()));
        }

        let parts: Vec<&str> = clean.split('.').collect();
        match parts.len() {
            1 => {
                let int_part: u64 = parts[0]
                    .parse()
                    .map_err(|_| TokenError::InvalidNumberFormat(clean.to_string()))?;
                let factor = 10u64
                    .checked_pow(decimals as u32)
                    .ok_or(TokenError::Overflow)?;
                int_part.checked_mul(factor).ok_or(TokenError::Overflow)
            }
            2 => {
                let int_part: u64 = if parts[0].is_empty() {
                    0
                } else {
                    parts[0]
                        .parse()
                        .map_err(|_| TokenError::InvalidNumberFormat(clean.to_string()))?
                };

                let frac_str = parts[1];
                if frac_str.len() > decimals as usize {
                    return Err(TokenError::TooManyDecimals(frac_str.len(), decimals));
                }

                // Дополняем нулями справа до decimals
                let padded_frac = format!("{:0<width$}", frac_str, width = decimals as usize);
                let frac_part: u64 = padded_frac
                    .parse()
                    .map_err(|_| TokenError::InvalidNumberFormat(clean.to_string()))?;

                let factor = 10u64
                    .checked_pow(decimals as u32)
                    .ok_or(TokenError::Overflow)?;
                let scaled_int = int_part.checked_mul(factor).ok_or(TokenError::Overflow)?;

                scaled_int
                    .checked_add(frac_part)
                    .ok_or(TokenError::Overflow)
            }
            _ => Err(TokenError::InvalidNumberFormat(clean.to_string())),
        }
    }

    /// Форматирует u64 неделимых единиц в читаемую строку.
    pub fn format_amount(raw_amount: u64, decimals: u8) -> String {
        if decimals == 0 {
            return raw_amount.to_string();
        }

        let factor = 10u64.pow(decimals as u32);
        let int_part = raw_amount / factor;
        let frac_part = raw_amount % factor;

        if frac_part == 0 {
            int_part.to_string()
        } else {
            let frac_str = format!("{:0width$}", frac_part, width = decimals as usize);
            let trimmed = frac_str.trim_end_matches('0');
            format!("{}.{}", int_part, trimmed)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_token_amount() {
        assert_eq!(TokenMath::parse_amount("100", 6).unwrap(), 100_000_000);
        assert_eq!(TokenMath::parse_amount("10.5", 6).unwrap(), 10_500_000);
        assert_eq!(TokenMath::parse_amount("0.000001", 6).unwrap(), 1);
        assert_eq!(TokenMath::parse_amount("42", 0).unwrap(), 42);
    }

    #[test]
    fn test_format_token_amount() {
        assert_eq!(TokenMath::format_amount(100_000_000, 6), "100");
        assert_eq!(TokenMath::format_amount(10_500_000, 6), "10.5");
        assert_eq!(TokenMath::format_amount(1, 6), "0.000001");
        assert_eq!(TokenMath::format_amount(42, 0), "42");
    }

    #[test]
    fn test_too_many_decimals_error() {
        let err = TokenMath::parse_amount("1.1234567", 6).unwrap_err();
        assert_eq!(err, TokenError::TooManyDecimals(7, 6));
    }

    #[test]
    fn test_calculate_mint_size() {
        let dummy = Pubkey::new_unique();
        let config = TokenConfig::new(
            "Skillora".to_string(),
            "SKILL".to_string(),
            "https://skillora.io/meta.json".to_string(),
            6,
            dummy,
            dummy,
        )
        .unwrap();

        let size = config.calculate_mint_account_size();
        assert!(
            size >= 234,
            "Размер должен быть больше базового MetadataPointer"
        );
    }
}
