// =============================================================================
// processor.rs — Обработчик инструкций программы Counter
// =============================================================================
//
// Это «мозг» программы. Каждая входящая инструкция десериализуется и
// направляется в соответствующую функцию-обработчик.
//
// Ключевые проверки (security checks):
//   1. Правильное количество аккаунтов
//   2. Аккаунт счётчика доступен для записи (is_writable)
//   3. Аккаунт принадлежит нашей программе (owner == program_id)
//   4. Authority подписал транзакцию (is_signer)
//   5. Аккаунт не инициализирован повторно
//   6. Проверка переполнения при Increment

use borsh::BorshDeserialize;
use solana_program::{
    account_info::{next_account_info, AccountInfo},
    entrypoint::ProgramResult,
    msg,
    program_error::ProgramError,
    pubkey::Pubkey,
};

use crate::error::CounterError;
use crate::instruction::CounterInstruction;
use crate::state::Counter;

/// Главная точка входа обработки инструкций.
///
/// Solana-рантайм вызывает эту функцию для каждой инструкции,
/// адресованной нашей программе.
///
/// # Аргументы
/// - `program_id` — публичный ключ нашей программы (для проверки owner)
/// - `accounts`   — массив аккаунтов, переданных в инструкции
/// - `instruction_data` — сырые байты данных инструкции (Borsh)
pub fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    instruction_data: &[u8],
) -> ProgramResult {
    // Десериализуем инструкцию из байтов.
    let instruction = CounterInstruction::try_from_slice(instruction_data)
        .map_err(|_| CounterError::InvalidInstructionData)?;

    // Pattern matching — направляем инструкцию в нужный обработчик.
    match instruction {
        CounterInstruction::Initialize => {
            msg!("Инструкция: Initialize");
            process_initialize(program_id, accounts)
        }
        CounterInstruction::Increment { amount } => {
            msg!("Инструкция: Increment (amount = {})", amount);
            process_increment(program_id, accounts, amount)
        }
        CounterInstruction::Reset => {
            msg!("Инструкция: Reset");
            process_reset(program_id, accounts)
        }
    }
}

// ─── Initialize ──────────────────────────────────────────────────────────────

/// Инициализирует новый счётчик.
///
/// Проверки:
/// 1. Передано ровно 2 аккаунта (counter + authority)
/// 2. Аккаунт counter доступен для записи
/// 3. Аккаунт counter принадлежит нашей программе
/// 4. Authority подписал транзакцию
/// 5. Аккаунт ещё не инициализирован
fn process_initialize(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let account_iter = &mut accounts.iter();

    let counter_account = next_account_info(account_iter)?;
    let authority = next_account_info(account_iter)?;

    // ── Проверка 1: counter доступен для записи ──
    if !counter_account.is_writable {
        msg!("Ошибка: аккаунт счётчика не доступен для записи");
        return Err(CounterError::AccountNotWritable.into());
    }

    // ── Проверка 2: counter принадлежит нашей программе ──
    if counter_account.owner != program_id {
        msg!("Ошибка: аккаунт счётчика не принадлежит программе");
        return Err(ProgramError::IncorrectProgramId);
    }

    // ── Проверка 3: authority подписал транзакцию ──
    if !authority.is_signer {
        msg!("Ошибка: authority не подписал транзакцию");
        return Err(ProgramError::MissingRequiredSignature);
    }

    // ── Проверка 4: аккаунт ещё не инициализирован ──
    let data = counter_account.data.borrow();
    if data.len() >= Counter::SIZE {
        if let Ok(existing) = Counter::try_from_slice(&data[..Counter::SIZE]) {
            if existing.is_initialized {
                msg!("Ошибка: аккаунт уже инициализирован");
                return Err(CounterError::AlreadyInitialized.into());
            }
        }
    }
    drop(data);

    // ── Создаём начальное состояние и записываем ──
    let counter = Counter {
        is_initialized: true,
        authority: *authority.key,
        count: 0,
    };

    let serialized = borsh::to_vec(&counter).map_err(|_| ProgramError::InvalidAccountData)?;
    let mut data = counter_account.data.borrow_mut();
    data[..Counter::SIZE].copy_from_slice(&serialized);

    msg!("Счётчик инициализирован. Authority: {}", authority.key);
    Ok(())
}

// ─── Increment ───────────────────────────────────────────────────────────────

/// Увеличивает счётчик на `amount`.
fn process_increment(program_id: &Pubkey, accounts: &[AccountInfo], amount: u64) -> ProgramResult {
    let account_iter = &mut accounts.iter();
    let counter_account = next_account_info(account_iter)?;
    let authority = next_account_info(account_iter)?;

    if !counter_account.is_writable {
        return Err(CounterError::AccountNotWritable.into());
    }
    if counter_account.owner != program_id {
        return Err(ProgramError::IncorrectProgramId);
    }
    if !authority.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }

    let data = counter_account.data.borrow();
    let mut counter = Counter::try_from_slice(&data[..Counter::SIZE])
        .map_err(|_| CounterError::NotInitialized)?;
    drop(data);

    if !counter.is_initialized {
        msg!("Ошибка: аккаунт не инициализирован");
        return Err(CounterError::NotInitialized.into());
    }

    if counter.authority != *authority.key {
        msg!("Ошибка: вызывающий не является authority");
        return Err(CounterError::Unauthorized.into());
    }

    counter.count = counter
        .count
        .checked_add(amount)
        .ok_or(CounterError::Overflow)?;

    let serialized = borsh::to_vec(&counter).map_err(|_| ProgramError::InvalidAccountData)?;
    let mut data = counter_account.data.borrow_mut();
    data[..Counter::SIZE].copy_from_slice(&serialized);

    msg!("Счётчик увеличен. Новое значение: {}", counter.count);
    Ok(())
}

// ─── Reset ───────────────────────────────────────────────────────────────────

/// Сбрасывает счётчик в 0.
fn process_reset(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let account_iter = &mut accounts.iter();
    let counter_account = next_account_info(account_iter)?;
    let authority = next_account_info(account_iter)?;

    if !counter_account.is_writable {
        return Err(CounterError::AccountNotWritable.into());
    }
    if counter_account.owner != program_id {
        return Err(ProgramError::IncorrectProgramId);
    }
    if !authority.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }

    let data = counter_account.data.borrow();
    let mut counter = Counter::try_from_slice(&data[..Counter::SIZE])
        .map_err(|_| CounterError::NotInitialized)?;
    drop(data);

    if !counter.is_initialized {
        msg!("Ошибка: аккаунт не инициализирован");
        return Err(CounterError::NotInitialized.into());
    }

    if counter.authority != *authority.key {
        msg!("Ошибка: вызывающий не является authority");
        return Err(CounterError::Unauthorized.into());
    }

    counter.count = 0;

    let serialized = borsh::to_vec(&counter).map_err(|_| ProgramError::InvalidAccountData)?;
    let mut data = counter_account.data.borrow_mut();
    data[..Counter::SIZE].copy_from_slice(&serialized);

    msg!("Счётчик сброшен в 0");
    Ok(())
}

// ─── Тесты обработчика инструкций ────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use solana_program::clock::Epoch;

    fn create_test_account<'a>(
        key: &'a Pubkey,
        owner: &'a Pubkey,
        is_signer: bool,
        is_writable: bool,
        lamports: &'a mut u64,
        data: &'a mut [u8],
    ) -> AccountInfo<'a> {
        AccountInfo::new(
            key,
            is_signer,
            is_writable,
            lamports,
            data,
            owner,
            false,
            Epoch::default(),
        )
    }

    #[test]
    fn test_initialize_success() {
        let program_id = Pubkey::new_unique();
        let counter_key = Pubkey::new_unique();
        let authority_key = Pubkey::new_unique();
        let sys_owner = Pubkey::default();

        let mut counter_lamports = 100_000;
        let mut authority_lamports = 100_000;
        let mut counter_data = vec![0u8; Counter::SIZE];
        let mut authority_data = vec![];

        let counter_account = create_test_account(
            &counter_key,
            &program_id,
            false,
            true,
            &mut counter_lamports,
            &mut counter_data,
        );
        let authority_account = create_test_account(
            &authority_key,
            &sys_owner,
            true,
            false,
            &mut authority_lamports,
            &mut authority_data,
        );

        let instruction_data = borsh::to_vec(&CounterInstruction::Initialize).unwrap();
        let result = process_instruction(
            &program_id,
            &[counter_account, authority_account],
            &instruction_data,
        );
        assert!(result.is_ok(), "Initialize должен пройти успешно");

        let counter = Counter::try_from_slice(&counter_data).unwrap();
        assert!(counter.is_initialized);
        assert_eq!(counter.count, 0);
        assert_eq!(counter.authority, authority_key);
    }

    #[test]
    fn test_increment_success() {
        let program_id = Pubkey::new_unique();
        let counter_key = Pubkey::new_unique();
        let authority_key = Pubkey::new_unique();
        let sys_owner = Pubkey::default();

        let mut counter_lamports = 100_000;
        let mut authority_lamports = 100_000;
        let mut counter_data = vec![0u8; Counter::SIZE];
        let mut authority_data = vec![];

        // 1. Инициализируем
        {
            let counter_acc = create_test_account(
                &counter_key,
                &program_id,
                false,
                true,
                &mut counter_lamports,
                &mut counter_data,
            );
            let auth_acc = create_test_account(
                &authority_key,
                &sys_owner,
                true,
                false,
                &mut authority_lamports,
                &mut authority_data,
            );
            let init_data = borsh::to_vec(&CounterInstruction::Initialize).unwrap();
            process_instruction(&program_id, &[counter_acc, auth_acc], &init_data).unwrap();
        }

        // 2. Увеличиваем на 15
        {
            let counter_acc = create_test_account(
                &counter_key,
                &program_id,
                false,
                true,
                &mut counter_lamports,
                &mut counter_data,
            );
            let auth_acc = create_test_account(
                &authority_key,
                &sys_owner,
                true,
                false,
                &mut authority_lamports,
                &mut authority_data,
            );
            let inc_data = borsh::to_vec(&CounterInstruction::Increment { amount: 15 }).unwrap();
            process_instruction(&program_id, &[counter_acc, auth_acc], &inc_data).unwrap();
        }

        let counter = Counter::try_from_slice(&counter_data).unwrap();
        assert_eq!(counter.count, 15);
    }

    #[test]
    fn test_reset_success() {
        let program_id = Pubkey::new_unique();
        let counter_key = Pubkey::new_unique();
        let authority_key = Pubkey::new_unique();
        let sys_owner = Pubkey::default();

        let mut counter_lamports = 100_000;
        let mut authority_lamports = 100_000;
        let mut counter_data = vec![0u8; Counter::SIZE];
        let mut authority_data = vec![];

        // Инициализируем и инкрементируем
        {
            let counter_acc = create_test_account(
                &counter_key,
                &program_id,
                false,
                true,
                &mut counter_lamports,
                &mut counter_data,
            );
            let auth_acc = create_test_account(
                &authority_key,
                &sys_owner,
                true,
                false,
                &mut authority_lamports,
                &mut authority_data,
            );
            let init_data = borsh::to_vec(&CounterInstruction::Initialize).unwrap();
            process_instruction(&program_id, &[counter_acc, auth_acc], &init_data).unwrap();
        }
        {
            let counter_acc = create_test_account(
                &counter_key,
                &program_id,
                false,
                true,
                &mut counter_lamports,
                &mut counter_data,
            );
            let auth_acc = create_test_account(
                &authority_key,
                &sys_owner,
                true,
                false,
                &mut authority_lamports,
                &mut authority_data,
            );
            let inc_data = borsh::to_vec(&CounterInstruction::Increment { amount: 42 }).unwrap();
            process_instruction(&program_id, &[counter_acc, auth_acc], &inc_data).unwrap();
        }

        // Сбрасываем
        {
            let counter_acc = create_test_account(
                &counter_key,
                &program_id,
                false,
                true,
                &mut counter_lamports,
                &mut counter_data,
            );
            let auth_acc = create_test_account(
                &authority_key,
                &sys_owner,
                true,
                false,
                &mut authority_lamports,
                &mut authority_data,
            );
            let reset_data = borsh::to_vec(&CounterInstruction::Reset).unwrap();
            process_instruction(&program_id, &[counter_acc, auth_acc], &reset_data).unwrap();
        }

        let counter = Counter::try_from_slice(&counter_data).unwrap();
        assert_eq!(counter.count, 0);
        assert!(counter.is_initialized);
    }

    #[test]
    fn test_double_initialize_fails() {
        let program_id = Pubkey::new_unique();
        let counter_key = Pubkey::new_unique();
        let authority_key = Pubkey::new_unique();
        let sys_owner = Pubkey::default();

        let mut counter_lamports = 100_000;
        let mut authority_lamports = 100_000;
        let mut counter_data = vec![0u8; Counter::SIZE];
        let mut authority_data = vec![];

        let init_data = borsh::to_vec(&CounterInstruction::Initialize).unwrap();

        // 1-я инициализация
        {
            let counter_acc = create_test_account(
                &counter_key,
                &program_id,
                false,
                true,
                &mut counter_lamports,
                &mut counter_data,
            );
            let auth_acc = create_test_account(
                &authority_key,
                &sys_owner,
                true,
                false,
                &mut authority_lamports,
                &mut authority_data,
            );
            process_instruction(&program_id, &[counter_acc, auth_acc], &init_data).unwrap();
        }

        // 2-я инициализация
        {
            let counter_acc = create_test_account(
                &counter_key,
                &program_id,
                false,
                true,
                &mut counter_lamports,
                &mut counter_data,
            );
            let auth_acc = create_test_account(
                &authority_key,
                &sys_owner,
                true,
                false,
                &mut authority_lamports,
                &mut authority_data,
            );
            let err =
                process_instruction(&program_id, &[counter_acc, auth_acc], &init_data).unwrap_err();
            assert_eq!(
                err,
                ProgramError::Custom(CounterError::AlreadyInitialized as u32)
            );
        }
    }

    #[test]
    fn test_unauthorized_increment_fails() {
        let program_id = Pubkey::new_unique();
        let counter_key = Pubkey::new_unique();
        let authority_key = Pubkey::new_unique();
        let attacker_key = Pubkey::new_unique();
        let sys_owner = Pubkey::default();

        let mut counter_lamports = 100_000;
        let mut auth_lamports = 100_000;
        let mut attacker_lamports = 100_000;
        let mut counter_data = vec![0u8; Counter::SIZE];
        let mut empty_data1 = vec![];
        let mut empty_data2 = vec![];

        // Initialize with authority_key
        {
            let counter_acc = create_test_account(
                &counter_key,
                &program_id,
                false,
                true,
                &mut counter_lamports,
                &mut counter_data,
            );
            let auth_acc = create_test_account(
                &authority_key,
                &sys_owner,
                true,
                false,
                &mut auth_lamports,
                &mut empty_data1,
            );
            let init_data = borsh::to_vec(&CounterInstruction::Initialize).unwrap();
            process_instruction(&program_id, &[counter_acc, auth_acc], &init_data).unwrap();
        }

        // Try Increment with attacker_key
        {
            let counter_acc = create_test_account(
                &counter_key,
                &program_id,
                false,
                true,
                &mut counter_lamports,
                &mut counter_data,
            );
            let attacker_acc = create_test_account(
                &attacker_key,
                &sys_owner,
                true,
                false,
                &mut attacker_lamports,
                &mut empty_data2,
            );
            let inc_data = borsh::to_vec(&CounterInstruction::Increment { amount: 1 }).unwrap();
            let err = process_instruction(&program_id, &[counter_acc, attacker_acc], &inc_data)
                .unwrap_err();
            assert_eq!(err, ProgramError::Custom(CounterError::Unauthorized as u32));
        }
    }

    #[test]
    fn test_increment_overflow_fails() {
        let program_id = Pubkey::new_unique();
        let counter_key = Pubkey::new_unique();
        let authority_key = Pubkey::new_unique();
        let sys_owner = Pubkey::default();

        let mut counter_lamports = 100_000;
        let mut auth_lamports = 100_000;
        let mut counter_data = vec![0u8; Counter::SIZE];
        let mut empty_data = vec![];

        let initial_state = Counter {
            is_initialized: true,
            authority: authority_key,
            count: u64::MAX,
        };
        counter_data[..Counter::SIZE].copy_from_slice(&borsh::to_vec(&initial_state).unwrap());

        let counter_acc = create_test_account(
            &counter_key,
            &program_id,
            false,
            true,
            &mut counter_lamports,
            &mut counter_data,
        );
        let auth_acc = create_test_account(
            &authority_key,
            &sys_owner,
            true,
            false,
            &mut auth_lamports,
            &mut empty_data,
        );

        let inc_data = borsh::to_vec(&CounterInstruction::Increment { amount: 1 }).unwrap();
        let err =
            process_instruction(&program_id, &[counter_acc, auth_acc], &inc_data).unwrap_err();
        assert_eq!(err, ProgramError::Custom(CounterError::Overflow as u32));
    }

    #[test]
    fn test_missing_signer_fails() {
        let program_id = Pubkey::new_unique();
        let counter_key = Pubkey::new_unique();
        let authority_key = Pubkey::new_unique();
        let sys_owner = Pubkey::default();

        let mut counter_lamports = 100_000;
        let mut auth_lamports = 100_000;
        let mut counter_data = vec![0u8; Counter::SIZE];
        let mut empty_data = vec![];

        let counter_acc = create_test_account(
            &counter_key,
            &program_id,
            false,
            true,
            &mut counter_lamports,
            &mut counter_data,
        );
        let auth_acc = create_test_account(
            &authority_key,
            &sys_owner,
            false, // НЕ signer!
            false,
            &mut auth_lamports,
            &mut empty_data,
        );

        let init_data = borsh::to_vec(&CounterInstruction::Initialize).unwrap();
        let err =
            process_instruction(&program_id, &[counter_acc, auth_acc], &init_data).unwrap_err();
        assert_eq!(err, ProgramError::MissingRequiredSignature);
    }

    #[test]
    fn test_account_not_writable_fails() {
        let program_id = Pubkey::new_unique();
        let counter_key = Pubkey::new_unique();
        let authority_key = Pubkey::new_unique();
        let sys_owner = Pubkey::default();

        let mut counter_lamports = 100_000;
        let mut auth_lamports = 100_000;
        let mut counter_data = vec![0u8; Counter::SIZE];
        let mut empty_data = vec![];

        let counter_acc = create_test_account(
            &counter_key,
            &program_id,
            false,
            false, // НЕ writable!
            &mut counter_lamports,
            &mut counter_data,
        );
        let auth_acc = create_test_account(
            &authority_key,
            &sys_owner,
            true,
            false,
            &mut auth_lamports,
            &mut empty_data,
        );

        let init_data = borsh::to_vec(&CounterInstruction::Initialize).unwrap();
        let err =
            process_instruction(&program_id, &[counter_acc, auth_acc], &init_data).unwrap_err();
        assert_eq!(
            err,
            ProgramError::Custom(CounterError::AccountNotWritable as u32)
        );
    }

    #[test]
    fn test_incorrect_program_id_fails() {
        let program_id = Pubkey::new_unique();
        let other_program_id = Pubkey::new_unique();
        let counter_key = Pubkey::new_unique();
        let authority_key = Pubkey::new_unique();
        let sys_owner = Pubkey::default();

        let mut counter_lamports = 100_000;
        let mut auth_lamports = 100_000;
        let mut counter_data = vec![0u8; Counter::SIZE];
        let mut empty_data = vec![];

        let counter_acc = create_test_account(
            &counter_key,
            &other_program_id,
            false,
            true,
            &mut counter_lamports,
            &mut counter_data,
        );
        let auth_acc = create_test_account(
            &authority_key,
            &sys_owner,
            true,
            false,
            &mut auth_lamports,
            &mut empty_data,
        );

        let init_data = borsh::to_vec(&CounterInstruction::Initialize).unwrap();
        let err =
            process_instruction(&program_id, &[counter_acc, auth_acc], &init_data).unwrap_err();
        assert_eq!(err, ProgramError::IncorrectProgramId);
    }
}
