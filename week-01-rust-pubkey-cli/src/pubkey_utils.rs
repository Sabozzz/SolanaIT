// =============================================================================
// pubkey_utils.rs — валидация и отображение Solana Public Key
// =============================================================================
//
// Этот модуль отвечает за:
//   1. Декодирование Base58-строки в байты.
//   2. Проверку длины (ровно 32 байта для Solana-ключа).
//   3. Создание `solana_pubkey::Pubkey`.
//   4. Определение, лежит ли точка на кривой ed25519.
//
// Ключевые конструкции Rust, показанные здесь:
//   - Структуры (struct)
//   - Result и оператор ?
//   - Pattern matching (match)
//   - Преобразование массивов (try_into)

use solana_pubkey::Pubkey;

use crate::error::AppError;

/// Информация о разобранном публичном ключе.
///
/// Эта структура содержит всё, что может понадобиться при инспекции ключа:
/// сам `Pubkey`, его байтовое представление и флаг «на кривой».
#[derive(Debug, Clone)]
pub struct PubkeyInfo {
    /// Публичный ключ Solana (обёртка над [u8; 32]).
    pub pubkey: Pubkey,
    /// Байтовое представление ключа — массив из 32 байтов.
    pub bytes: [u8; 32],
    /// `true`, если ключ лежит на кривой ed25519.
    /// PDA-адреса НЕ лежат на кривой — это их основное свойство.
    pub on_curve: bool,
}

/// Разбирает строку Base58 → `PubkeyInfo`.
///
/// # Errors
/// - `AppError::InvalidBase58` — строка не является валидным Base58.
/// - `AppError::InvalidKeyLength` — длина != 32 байта.
///
/// # Пример
/// ```ignore
/// let info = parse_pubkey("11111111111111111111111111111111")?;
/// assert_eq!(info.bytes, [0u8; 32]);
/// ```
pub fn parse_pubkey(input: &str) -> Result<PubkeyInfo, AppError> {
    // Шаг 1: декодируем Base58. Оператор `?` автоматически вызовет
    // `AppError::from(bs58::decode::Error)` при ошибке.
    let decoded_bytes: Vec<u8> = bs58::decode(input).into_vec()?;

    // Шаг 2: проверяем длину.
    if decoded_bytes.len() != 32 {
        return Err(AppError::InvalidKeyLength {
            expected: 32,
            got: decoded_bytes.len(),
        });
    }

    // Шаг 3: конвертируем Vec<u8> → [u8; 32].
    // `try_into()` не может упасть здесь (мы уже проверили длину),
    // но Pattern matching показывает явную обработку.
    let byte_array: [u8; 32] = decoded_bytes
        .try_into()
        .map_err(|_| AppError::PubkeyParseError("не удалось преобразовать в [u8; 32]".into()))?;

    // Шаг 4: создаём Pubkey из байтов.
    let pubkey = Pubkey::from(byte_array);

    // Шаг 5: проверяем, лежит ли точка на кривой ed25519.
    // PDA-адреса специально выбираются так, чтобы НЕ лежать на кривой —
    // это гарантирует, что для них невозможно подобрать приватный ключ.
    let on_curve = pubkey.is_on_curve();

    Ok(PubkeyInfo {
        pubkey,
        bytes: byte_array,
        on_curve,
    })
}

// ─── Тесты ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    /// System Program имеет адрес из 32 нулевых байтов → "11111111111111111111111111111111"
    #[test]
    fn parse_system_program() {
        let info = parse_pubkey("11111111111111111111111111111111").unwrap();
        assert_eq!(info.bytes, [0u8; 32]);
        assert_eq!(info.pubkey, Pubkey::default());
    }

    /// Валидный публичный ключ (Token Program).
    #[test]
    fn parse_token_program() {
        let input = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
        let info = parse_pubkey(input).unwrap();
        assert_eq!(info.pubkey.to_string(), input);
        assert_eq!(info.bytes.len(), 32);
    }

    /// Невалидная Base58-строка (содержит запрещённые символы).
    #[test]
    fn reject_invalid_base58() {
        let result = parse_pubkey("0OIl!!!invalid");
        assert!(result.is_err());
        match result.unwrap_err() {
            AppError::InvalidBase58(_) => {} // ожидаемый вариант
            other => panic!("Ожидали InvalidBase58, получили: {other:?}"),
        }
    }

    /// Слишком короткая строка (< 32 байт после декодирования).
    #[test]
    fn reject_short_key() {
        // "1" в Base58 декодируется в один нулевой байт.
        let result = parse_pubkey("1");
        assert!(result.is_err());
        match result.unwrap_err() {
            AppError::InvalidKeyLength { expected: 32, got } => {
                assert!(got < 32, "Длина должна быть меньше 32, но got = {got}");
            }
            other => panic!("Ожидали InvalidKeyLength, получили: {other:?}"),
        }
    }

    /// Пустая строка.
    #[test]
    fn reject_empty_string() {
        let result = parse_pubkey("");
        assert!(result.is_err());
    }

    /// System Program (все нулевые байты) — identity point — лежит на кривой.
    #[test]
    fn system_program_on_curve() {
        let info = parse_pubkey("11111111111111111111111111111111").unwrap();
        // Identity point (0, 1, ...) лежит на ed25519 — это валидная точка кривой.
        assert!(info.on_curve);
    }
}
