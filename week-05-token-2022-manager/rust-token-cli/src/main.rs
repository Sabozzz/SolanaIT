use solana_pubkey::Pubkey;
use token_2022_helper::{TokenConfig, TokenMath};

fn main() {
    println!("=== Token-2022 Rust Helper CLI ===");

    let dummy_mint_auth = Pubkey::new_unique();
    let dummy_update_auth = Pubkey::new_unique();

    let config = TokenConfig::new(
        "Skillora Token".to_string(),
        "SKILL".to_string(),
        "https://skillora.io/token.json".to_string(),
        6,
        dummy_mint_auth,
        dummy_update_auth,
    )
    .expect("Некорректная конфигурация токена");

    let size = config.calculate_mint_account_size();
    println!("Параметры токена:");
    println!("  Имя:                 {}", config.name);
    println!("  Символ:              {}", config.symbol);
    println!("  Decimals:            {}", config.decimals);
    println!("  Размер Mint аккаунта: {} байт", size);

    let parsed = TokenMath::parse_amount("150.25", config.decimals).unwrap();
    let formatted = TokenMath::format_amount(parsed, config.decimals);

    println!("\nТест точности Decimal Math:");
    println!("  Вход:         150.25");
    println!("  Атомарно:     {} единиц", parsed);
    println!("  Форматировано: {}", formatted);
}
