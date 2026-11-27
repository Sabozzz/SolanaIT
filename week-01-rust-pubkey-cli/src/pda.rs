// =============================================================================
// pda.rs — вычисление Program Derived Address (PDA)
// =============================================================================
//
// PDA — это адрес, который «принадлежит» программе (смарт-контракту) на Solana.
// Он вычисляется из набора seeds и program ID с помощью SHA-256 и проверки,
// что результат НЕ лежит на кривой ed25519 (чтобы нельзя было подобрать
// приватный ключ).
//
// Ключевые конструкции Rust, показанные здесь:
//   - Структуры (struct)
//   - Итераторы (.iter(), .map(), .collect())
//   - Срезы (&[&[u8]])
//   - Option и pattern matching

use solana_pubkey::Pubkey;

use crate::error::AppError;
use crate::pubkey_utils;

/// Результат вычисления PDA.
#[derive(Debug, Clone)]
pub struct PdaResult {
    /// Найденный PDA-адрес.
    pub address: Pubkey,
    /// Bump seed — число от 255 до 0, при котором хеш перестаёт лежать на кривой.
    pub bump: u8,
    /// Байтовое представление PDA.
    pub bytes: [u8; 32],
}

/// Вычисляет PDA и bump для заданных seeds и program ID.
///
/// Под капотом вызывает `Pubkey::find_program_address`, который
/// перебирает bump от 255 до 0 и находит первый адрес, не лежащий
/// на кривой ed25519.
///
/// # Пример
/// ```ignore
/// let pid = Pubkey::default(); // System Program
/// let result = find_pda(&[b"hello"], &pid);
/// println!("PDA: {}, bump: {}", result.address, result.bump);
/// ```
pub fn find_pda(seeds: &[&[u8]], program_id: &Pubkey) -> PdaResult {
    let (address, bump) = Pubkey::find_program_address(seeds, program_id);
    let bytes = address.to_bytes();

    PdaResult {
        address,
        bump,
        bytes,
    }
}

/// Проверяет, совпадает ли `address` с PDA, вычисленным из `seeds` и `program_id`.
///
/// Алгоритм:
/// 1. Вычисляем PDA через `find_pda`.
/// 2. Сравниваем полученный адрес с переданным.
///
/// Возвращает `Ok(true)` если адреса совпадают, `Ok(false)` — если нет.
pub fn is_pda(address: &Pubkey, seeds: &[&[u8]], program_id: &Pubkey) -> Result<bool, AppError> {
    // Дополнительно проверим, что адрес не лежит на кривой — настоящий PDA
    // никогда не лежит на кривой.
    let addr_info = pubkey_utils::parse_pubkey(&address.to_string())?;
    if addr_info.on_curve {
        // Адрес на кривой — точно не PDA.
        return Ok(false);
    }

    let pda_result = find_pda(seeds, program_id);
    Ok(pda_result.address == *address)
}

// ─── Тесты ──────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    /// PDA для одних и тех же seeds и program ID всегда одинаков (детерминизм).
    #[test]
    fn find_pda_deterministic() {
        let program_id = Pubkey::default();
        let seeds: &[&[u8]] = &[b"test_seed"];

        let r1 = find_pda(seeds, &program_id);
        let r2 = find_pda(seeds, &program_id);

        assert_eq!(r1.address, r2.address);
        assert_eq!(r1.bump, r2.bump);
    }

    /// PDA не лежит на кривой ed25519.
    #[test]
    fn pda_is_off_curve() {
        let program_id = Pubkey::default();
        let result = find_pda(&[b"off_curve_check"], &program_id);

        // PDA по определению не должен лежать на кривой.
        assert!(!result.address.is_on_curve(), "PDA должен быть off-curve");
    }

    /// Bump — это u8, диапазон [0, 255] гарантирован системой типов.
    /// Проверяем, что bump корректно возвращается вместе с PDA.
    #[test]
    fn bump_is_returned() {
        let program_id = Pubkey::default();
        let result = find_pda(&[b"bump_check"], &program_id);
        // PDA + bump должны быть валидны: create_program_address с этим bump
        // должен вернуть тот же адрес.
        let recreated =
            Pubkey::create_program_address(&[b"bump_check", &[result.bump]], &program_id);
        assert_eq!(recreated.unwrap(), result.address);
    }

    /// Разные seeds → разные PDA.
    #[test]
    fn different_seeds_different_pda() {
        let program_id = Pubkey::default();

        let r1 = find_pda(&[b"seed_a"], &program_id);
        let r2 = find_pda(&[b"seed_b"], &program_id);

        assert_ne!(
            r1.address, r2.address,
            "Разные seeds должны давать разные PDA"
        );
    }

    /// Проверка is_pda: вычисленный PDA совпадает.
    #[test]
    fn is_pda_positive() {
        let program_id = Pubkey::default();
        let seeds: &[&[u8]] = &[b"verify_me"];

        let pda_result = find_pda(seeds, &program_id);
        let check = is_pda(&pda_result.address, seeds, &program_id).unwrap();
        assert!(check, "Вычисленный PDA должен проходить проверку is_pda");
    }

    /// Проверка is_pda: случайный адрес НЕ совпадает.
    #[test]
    fn is_pda_negative() {
        let program_id = Pubkey::default();
        let seeds: &[&[u8]] = &[b"verify_me"];

        // Используем PDA с другими seeds — он точно не совпадёт.
        let other = find_pda(&[b"other_seed"], &program_id);
        let check = is_pda(&other.address, seeds, &program_id).unwrap();
        assert!(!check, "PDA от других seeds не должен совпадать");
    }

    /// Пустой список seeds допустим.
    #[test]
    fn empty_seeds() {
        let program_id = Pubkey::default();
        let result = find_pda(&[], &program_id);
        // Должен просто вернуть валидный PDA.
        assert!(!result.address.is_on_curve());
    }

    /// Множественные seeds.
    #[test]
    fn multiple_seeds() {
        let program_id = Pubkey::default();
        let result = find_pda(&[b"user", b"account", b"v1"], &program_id);
        assert!(!result.address.is_on_curve());
        assert_eq!(result.bytes.len(), 32);
    }
}
