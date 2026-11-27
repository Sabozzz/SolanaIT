use anchor_lang::prelude::*;

/// Пользовательские ошибки программы Counter в Anchor.
///
/// Anchor автоматически генерирует уникальные числовые коды (от 6000)
/// и человекочитаемые сообщения для клиента.
#[error_code]
pub enum CounterError {
    #[msg("У вас нет прав для изменения этого счётчика (вы не являетесь authority).")]
    Unauthorized,

    #[msg("Ошибка underflow: значение счётчика не может быть меньше 0.")]
    Underflow,

    #[msg("Ошибка overflow: превышено максимальное значение счётчика u64.")]
    Overflow,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_anchor_error_codes() {
        // Дискриминант Rust enum: 0, 1, 2
        assert_eq!(CounterError::Unauthorized as u32, 0);
        assert_eq!(CounterError::Underflow as u32, 1);
        assert_eq!(CounterError::Overflow as u32, 2);

        // В протоколе Anchor к коду добавляется базовый оффсет ERROR_CODE_OFFSET = 6000
        let offset = anchor_lang::error::ERROR_CODE_OFFSET;
        assert_eq!(offset + (CounterError::Unauthorized as u32), 6000);
        assert_eq!(offset + (CounterError::Underflow as u32), 6001);
        assert_eq!(offset + (CounterError::Overflow as u32), 6002);
    }
}
