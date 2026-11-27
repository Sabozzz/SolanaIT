// =============================================================================
// error.rs — единый тип ошибок приложения
// =============================================================================
//
// Пользовательский enum `AppError` собирает все возможные ошибки в одном месте.
// Реализация `Display` даёт понятные сообщения для пользователя CLI.
// Реализация `From` позволяет использовать оператор `?` для автоматического
// преобразования ошибок.

use std::fmt;

/// Перечисление всех ошибок, которые могут возникнуть в приложении.
#[derive(Debug)]
pub enum AppError {
    /// Строка не является валидным Base58.
    InvalidBase58(String),
    /// Длина декодированных байтов не равна 32.
    InvalidKeyLength { expected: usize, got: usize },
    /// Не удалось создать Pubkey из байтов.
    PubkeyParseError(String),
}

// ─── Display ─────────────────────────────────────────────────────────────────

impl fmt::Display for AppError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            AppError::InvalidBase58(input) => {
                write!(f, "Невалидная Base58-строка: \"{input}\"")
            }
            AppError::InvalidKeyLength { expected, got } => {
                write!(
                    f,
                    "Неверная длина ключа: ожидалось {expected} байт, получено {got}"
                )
            }
            AppError::PubkeyParseError(msg) => {
                write!(f, "Не удалось разобрать публичный ключ: {msg}")
            }
        }
    }
}

// Реализуем стандартный трейт Error, чтобы AppError можно было
// использовать в цепочке ошибок (error chaining).
impl std::error::Error for AppError {}

// ─── Автоматические конвертации (From) ───────────────────────────────────────

impl From<bs58::decode::Error> for AppError {
    fn from(e: bs58::decode::Error) -> Self {
        AppError::InvalidBase58(e.to_string())
    }
}

// ─── Тесты ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn display_invalid_base58() {
        let err = AppError::InvalidBase58("0OIl".into());
        let msg = format!("{err}");
        assert!(msg.contains("Невалидная Base58-строка"));
        assert!(msg.contains("0OIl"));
    }

    #[test]
    fn display_invalid_key_length() {
        let err = AppError::InvalidKeyLength {
            expected: 32,
            got: 20,
        };
        let msg = format!("{err}");
        assert!(msg.contains("32"));
        assert!(msg.contains("20"));
    }

    #[test]
    fn display_pubkey_parse_error() {
        let err = AppError::PubkeyParseError("something went wrong".into());
        let msg = format!("{err}");
        assert!(msg.contains("something went wrong"));
    }

    #[test]
    fn from_bs58_error() {
        // Попытка декодировать невалидный Base58 даст bs58::decode::Error,
        // который должен конвертироваться в AppError.
        let decode_result = bs58::decode("0OIl!!!").into_vec();
        assert!(decode_result.is_err());
        let app_err: AppError = decode_result.unwrap_err().into();
        matches!(app_err, AppError::InvalidBase58(_));
    }
}
