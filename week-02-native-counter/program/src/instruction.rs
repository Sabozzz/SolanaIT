// =============================================================================
// instruction.rs — Инструкции программы Counter
// =============================================================================
//
// Каждая транзакция в Solana содержит одну или несколько инструкций.
// Инструкция — это массив байтов, который программа десериализует и выполняет.
//
// Мы используем Borsh для сериализации, потому что:
//   1. Borsh детерминированный — одни и те же данные всегда дают одинаковые байты
//   2. Borsh компактный — минимальный overhead
//   3. Borsh поддерживается нативно в Solana SDK (и в TypeScript через @coral-xyz/borsh)
//
// Формат инструкции:
//   [0]         — тег варианта enum (0 = Initialize, 1 = Increment, 2 = Reset)
//   [1..N]      — данные (только для Increment: 8 байт u64 amount)

use borsh::{BorshDeserialize, BorshSerialize};

/// Инструкции, поддерживаемые программой Counter.
#[derive(BorshSerialize, BorshDeserialize, Debug, Clone, PartialEq)]
pub enum CounterInstruction {
    /// Инициализировать новый счётчик.
    ///
    /// Аккаунты:
    ///   0. `[writable]` — аккаунт счётчика (будет записан)
    ///   1. `[signer]`   — authority (владелец счётчика)
    Initialize,

    /// Увеличить счётчик на `amount`.
    ///
    /// Аккаунты:
    ///   0. `[writable]` — аккаунт счётчика
    ///   1. `[signer]`   — authority
    Increment {
        /// На сколько увеличить счётчик (≥ 1).
        amount: u64,
    },

    /// Сбросить счётчик в 0.
    ///
    /// Аккаунты:
    ///   0. `[writable]` — аккаунт счётчика
    ///   1. `[signer]`   — authority
    Reset,
}

// ─── Тесты ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serialize_initialize() {
        let ix = CounterInstruction::Initialize;
        let bytes = borsh::to_vec(&ix).unwrap();
        // Borsh enum: первый байт = индекс варианта (0)
        assert_eq!(bytes, vec![0]);
    }

    #[test]
    fn serialize_increment() {
        let ix = CounterInstruction::Increment { amount: 5 };
        let bytes = borsh::to_vec(&ix).unwrap();
        // Байт 0 = индекс варианта (1), байты 1..9 = u64 little-endian
        assert_eq!(bytes[0], 1); // тег Increment
        assert_eq!(bytes.len(), 9); // 1 (тег) + 8 (u64)
                                    // Проверяем, что amount = 5 закодирован корректно
        let amount = u64::from_le_bytes(bytes[1..9].try_into().unwrap());
        assert_eq!(amount, 5);
    }

    #[test]
    fn serialize_reset() {
        let ix = CounterInstruction::Reset;
        let bytes = borsh::to_vec(&ix).unwrap();
        assert_eq!(bytes, vec![2]); // тег Reset
    }

    #[test]
    fn deserialize_roundtrip() {
        let original = CounterInstruction::Increment { amount: 100 };
        let bytes = borsh::to_vec(&original).unwrap();
        let restored = CounterInstruction::try_from_slice(&bytes).unwrap();
        assert_eq!(original, restored);
    }

    #[test]
    fn deserialize_invalid_data() {
        // Пустые данные — ошибка десериализации.
        let result = CounterInstruction::try_from_slice(&[]);
        assert!(result.is_err());
    }

    #[test]
    fn deserialize_unknown_variant() {
        // Несуществующий тег варианта (99) должен вернуть ошибку.
        let result = CounterInstruction::try_from_slice(&[99]);
        assert!(result.is_err());
    }
}
