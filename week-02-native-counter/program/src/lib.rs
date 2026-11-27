#![allow(unexpected_cfgs)]

// =============================================================================
// lib.rs — Точка входа Solana-программы Counter
// =============================================================================
//
// Этот файл связывает всё воедино:
//   1. Объявляет модули (mod)
//   2. Регистрирует entrypoint — функцию, которую вызовет рантайм Solana
//   3. Реэкспортирует публичные типы для удобства использования в тестах
//
// Когда Solana-рантайм получает транзакцию с инструкцией для нашей программы,
// он вызывает зарегистрированный entrypoint с тремя аргументами:
//   - program_id:       наш публичный ключ
//   - accounts:         массив аккаунтов из транзакции
//   - instruction_data: сырые байты данных инструкции

// Объявляем модули программы
pub mod error;
pub mod instruction;
pub mod processor;
pub mod state;

use solana_program::{
    account_info::AccountInfo, entrypoint, entrypoint::ProgramResult, pubkey::Pubkey,
};

// Макрос `entrypoint!` регистрирует нашу функцию как точку входа BPF-программы.
// Solana-рантайм будет вызывать именно эту функцию.
entrypoint!(process_instruction);

/// Точка входа программы.
///
/// Делегирует обработку в `processor::process_instruction`,
/// где происходит десериализация и маршрутизация инструкций.
fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    instruction_data: &[u8],
) -> ProgramResult {
    processor::process_instruction(program_id, accounts, instruction_data)
}
