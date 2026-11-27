// =============================================================================
// state.rs — Состояние аккаунта Counter
// =============================================================================
//
// Определяет структуру данных, которая хранится в Solana-аккаунте.
// Solana хранит данные как массив байтов, поэтому мы используем Borsh
// для сериализации/десериализации.
//
// Ключевые концепции:
//   - Аккаунты в Solana — это просто массивы байтов с метаданными
//   - Borsh — детерминированная сериализация (важно для блокчейна!)
//   - Каждый аккаунт имеет владельца (owner) — программу, которая может менять данные

use borsh::{BorshDeserialize, BorshSerialize};
use solana_program::pubkey::Pubkey;

/// Состояние счётчика, хранящееся в Solana-аккаунте.
///
/// Поля:
/// - `is_initialized` — флаг, был ли аккаунт инициализирован.
///   Предотвращает повторную инициализацию.
/// - `authority` — публичный ключ владельца счётчика.
///   Только authority может увеличивать и сбрасывать счётчик.
/// - `count` — текущее значение счётчика (u64, до 18,446,744,073,709,551,615).
#[derive(BorshSerialize, BorshDeserialize, Debug, Clone, PartialEq)]
pub struct Counter {
    pub is_initialized: bool,
    pub authority: Pubkey,
    pub count: u64,
}

impl Counter {
    /// Размер структуры Counter в байтах при Borsh-сериализации.
    ///
    /// - `is_initialized`: 1 байт (bool)
    /// - `authority`:      32 байта (Pubkey = [u8; 32])
    /// - `count`:          8 байт (u64)
    /// ─────────────────────────────────
    ///   Итого:            41 байт
    ///
    /// Этот размер нужен при создании аккаунта — Solana требует указать
    /// точный размер данных заранее.
    pub const SIZE: usize = 1 + 32 + 8; // 41 байт
}

// ─── Тесты ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_counter_serialize_deserialize() {
        let counter = Counter {
            is_initialized: true,
            authority: Pubkey::new_unique(),
            count: 42,
        };

        // Сериализуем в байты
        let serialized = borsh::to_vec(&counter).unwrap();
        assert_eq!(serialized.len(), Counter::SIZE);

        // Десериализуем обратно
        let deserialized = Counter::try_from_slice(&serialized).unwrap();
        assert_eq!(counter, deserialized);
    }

    #[test]
    fn test_counter_size_constant() {
        // Проверяем, что наша константа SIZE действительно соответствует
        // реальному размеру сериализованной структуры.
        let counter = Counter {
            is_initialized: false,
            authority: Pubkey::default(),
            count: 0,
        };
        let serialized = borsh::to_vec(&counter).unwrap();
        assert_eq!(serialized.len(), Counter::SIZE);
    }

    #[test]
    fn test_counter_default_values() {
        let counter = Counter {
            is_initialized: false,
            authority: Pubkey::default(),
            count: 0,
        };
        assert!(!counter.is_initialized);
        assert_eq!(counter.count, 0);
    }
}
