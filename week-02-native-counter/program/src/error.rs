// =============================================================================
// error.rs — Пользовательские ошибки программы Counter
// =============================================================================
//
// Solana-программы используют числовые коды ошибок. Мы определяем свой enum,
// который реализует трейт `PrintProgramError` и конвертируется в `ProgramError`.
//
// Ключевые концепции:
//   - Коды ошибок начинаются с 0 и должны быть уникальны
//   - `ProgramError::Custom(u32)` — способ передать свою ошибку рантайму Solana
//   - Клиент получит числовой код, по которому определит тип ошибки

use solana_program::program_error::ProgramError;

/// Перечисление ошибок программы Counter.
///
/// Каждый вариант маппится в числовой код (начиная с 0), который клиент
/// может декодировать для понимания, что именно пошло не так.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum CounterError {
    /// Аккаунт уже инициализирован. Повторная инициализация запрещена.
    AlreadyInitialized = 0,

    /// Аккаунт ещё не инициализирован. Сначала вызовите Initialize.
    NotInitialized = 1,

    /// Вызывающий не является authority этого счётчика.
    Unauthorized = 2,

    /// Переполнение счётчика (count > u64::MAX).
    Overflow = 3,

    /// Неверные данные инструкции (не удалось десериализовать).
    InvalidInstructionData = 4,

    /// Передано неверное количество аккаунтов.
    InvalidAccountCount = 5,

    /// Аккаунт не доступен для записи.
    AccountNotWritable = 6,
}

/// Конвертация нашей ошибки в стандартный `ProgramError`.
///
/// Solana-рантайм работает только с `ProgramError`, поэтому мы оборачиваем
/// наш числовой код в `ProgramError::Custom`.
impl From<CounterError> for ProgramError {
    fn from(e: CounterError) -> Self {
        ProgramError::Custom(e as u32)
    }
}

/// Человекочитаемые сообщения для отладки.
impl std::fmt::Display for CounterError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            CounterError::AlreadyInitialized => write!(f, "Аккаунт уже инициализирован"),
            CounterError::NotInitialized => write!(f, "Аккаунт не инициализирован"),
            CounterError::Unauthorized => write!(f, "Нет прав: вызывающий не является authority"),
            CounterError::Overflow => write!(f, "Переполнение счётчика"),
            CounterError::InvalidInstructionData => write!(f, "Неверные данные инструкции"),
            CounterError::InvalidAccountCount => write!(f, "Неверное количество аккаунтов"),
            CounterError::AccountNotWritable => write!(f, "Аккаунт не доступен для записи"),
        }
    }
}

impl std::error::Error for CounterError {}

// ─── Тесты ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_codes_are_sequential() {
        assert_eq!(CounterError::AlreadyInitialized as u32, 0);
        assert_eq!(CounterError::NotInitialized as u32, 1);
        assert_eq!(CounterError::Unauthorized as u32, 2);
        assert_eq!(CounterError::Overflow as u32, 3);
        assert_eq!(CounterError::InvalidInstructionData as u32, 4);
    }

    #[test]
    fn error_converts_to_program_error() {
        let err: ProgramError = CounterError::AlreadyInitialized.into();
        assert_eq!(err, ProgramError::Custom(0));

        let err: ProgramError = CounterError::Overflow.into();
        assert_eq!(err, ProgramError::Custom(3));
    }

    #[test]
    fn error_display() {
        let msg = format!("{}", CounterError::Overflow);
        assert!(msg.contains("Переполнение"));
    }
}
