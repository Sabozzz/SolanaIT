// =============================================================================
// solana-pubkey-cli — CLI-утилита для работы с Solana Public Key
// =============================================================================
//
// Точка входа программы. Разбирает аргументы командной строки и вызывает
// функции из модулей `pubkey_utils` и `pda`.
//
// Модульная структура:
//   main.rs        — CLI-интерфейс (clap) и маршрутизация команд
//   pubkey_utils.rs — валидация и отображение публичного ключа
//   pda.rs         — вычисление PDA (Program Derived Address) и bump
//   error.rs       — единый тип ошибок приложения

mod error;
mod pda;
mod pubkey_utils;

use clap::{Parser, Subcommand};
use error::AppError;

// ─── CLI-структура ───────────────────────────────────────────────────────────

/// CLI-утилита для работы с Solana Public Key.
///
/// Позволяет валидировать публичные ключи, просматривать их байтовое
/// представление, проверять, является ли адрес PDA, и вычислять PDA
/// для заданных seeds и program ID.
#[derive(Parser, Debug)]
#[command(name = "solana-pubkey-cli")]
#[command(version, about, long_about = None)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

/// Доступные команды приложения.
#[derive(Subcommand, Debug)]
enum Commands {
    /// Проверить публичный ключ: валидность Base58, байтовое представление,
    /// лежит ли точка на кривой ed25519.
    Inspect {
        /// Публичный ключ в формате Base58
        pubkey: String,
    },

    /// Проверить, является ли адрес PDA для заданных seeds и program ID.
    IsPda {
        /// Адрес для проверки (Base58)
        address: String,

        /// Program ID (Base58)
        #[arg(long)]
        program_id: String,

        /// Seeds (строки, разделённые через несколько --seed)
        #[arg(long = "seed", num_args = 1)]
        seeds: Vec<String>,
    },

    /// Вычислить PDA и bump для заданных seeds и program ID.
    FindPda {
        /// Program ID (Base58)
        #[arg(long)]
        program_id: String,

        /// Seeds (строки, разделённые через несколько --seed)
        #[arg(long = "seed", num_args = 1)]
        seeds: Vec<String>,
    },
}

// ─── main ────────────────────────────────────────────────────────────────────

fn main() {
    // Парсим аргументы; clap сам покажет --help / ошибки.
    let cli = Cli::parse();

    // Маршрутизация по подкомандам с единой обработкой ошибок.
    let result: Result<(), AppError> = match cli.command {
        Commands::Inspect { pubkey } => run_inspect(&pubkey),
        Commands::IsPda {
            address,
            program_id,
            seeds,
        } => run_is_pda(&address, &program_id, &seeds),
        Commands::FindPda { program_id, seeds } => run_find_pda(&program_id, &seeds),
    };

    // Если произошла ошибка — выводим понятное сообщение и завершаем с кодом 1.
    if let Err(e) = result {
        eprintln!("Ошибка: {e}");
        std::process::exit(1);
    }
}

// ─── Обработчики команд ──────────────────────────────────────────────────────

/// Обработчик команды `inspect`.
fn run_inspect(raw: &str) -> Result<(), AppError> {
    // 1. Валидируем и парсим ключ.
    let info = pubkey_utils::parse_pubkey(raw)?;

    // 2. Выводим результат.
    println!("Публичный ключ (Base58) : {}", info.pubkey);
    println!(
        "Байты ({} шт.)          : {:?}",
        info.bytes.len(),
        info.bytes
    );
    println!(
        "На кривой ed25519?      : {}",
        if info.on_curve { "Да" } else { "Нет" }
    );

    Ok(())
}

/// Обработчик команды `is-pda`.
fn run_is_pda(address: &str, program_id: &str, seeds: &[String]) -> Result<(), AppError> {
    let addr_info = pubkey_utils::parse_pubkey(address)?;
    let pid = pubkey_utils::parse_pubkey(program_id)?.pubkey;

    // Преобразуем Vec<String> в Vec<&[u8]> для API Solana.
    let seed_slices: Vec<&[u8]> = seeds.iter().map(|s| s.as_bytes()).collect();

    let is_pda = pda::is_pda(&addr_info.pubkey, &seed_slices, &pid)?;

    println!("Адрес                : {}", addr_info.pubkey);
    println!("Program ID           : {pid}");
    println!(
        "Seeds                : {:?}",
        seeds.iter().collect::<Vec<_>>()
    );
    println!(
        "Является PDA?        : {}",
        if is_pda { "Да" } else { "Нет" }
    );

    Ok(())
}

/// Обработчик команды `find-pda`.
fn run_find_pda(program_id: &str, seeds: &[String]) -> Result<(), AppError> {
    let pid = pubkey_utils::parse_pubkey(program_id)?.pubkey;

    let seed_slices: Vec<&[u8]> = seeds.iter().map(|s| s.as_bytes()).collect();

    let pda_result = pda::find_pda(&seed_slices, &pid);

    println!("Program ID           : {pid}");
    println!(
        "Seeds                : {:?}",
        seeds.iter().collect::<Vec<_>>()
    );
    println!("PDA (Base58)         : {}", pda_result.address);
    println!("Bump                 : {}", pda_result.bump);
    println!("Байты PDA            : {:?}", pda_result.bytes);

    Ok(())
}
