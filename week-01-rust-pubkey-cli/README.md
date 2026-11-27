# solana-pubkey-cli

CLI-утилита для работы с Solana Public Key на языке Rust.

## Назначение

Учебный проект, демонстрирующий конструкции Rust, используемые при разработке Solana-программ:

- **Структуры (struct)** и **перечисления (enum)** — `PubkeyInfo`, `PdaResult`, `AppError`, `Commands`
- **Result и Option** — обработка ошибок через `?` и `match`
- **Pattern matching** — маршрутизация команд, обработка вариантов ошибок
- **Итераторы** — `.iter()`, `.map()`, `.collect()` для преобразования seeds
- **Vec и String** — динамические коллекции для аргументов CLI
- **Модульная структура** — код разделён на `main.rs`, `pubkey_utils.rs`, `pda.rs`, `error.rs`
- **Трейты** — `Display`, `Error`, `From` для пользовательского типа ошибок
- **Библиотеки Solana** — `solana-pubkey` для работы с ключами и PDA

## Функциональность

| Команда     | Описание |
|-------------|----------|
| `inspect`   | Валидация Base58-ключа, байтовое представление, проверка on-curve |
| `is-pda`    | Проверка, является ли адрес PDA для заданных seeds и program ID |
| `find-pda`  | Вычисление PDA и bump для заданных seeds и program ID |

## Требования

- Rust ≥ 1.70 (stable)
- Cargo (устанавливается вместе с Rust)

## Установка

```bash
# Клонируйте репозиторий и перейдите в директорию проекта
cd solana-pubkey-cli

# Соберите проект
cargo build --release
```

## Примеры запуска

### Инспекция публичного ключа

```bash
# System Program
cargo run -- inspect 11111111111111111111111111111111

# Token Program
cargo run -- inspect TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA
```

Пример вывода:
```
Публичный ключ (Base58) : TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA
Байты (32 шт.)          : [6, 221, 246, 225, ...]
На кривой ed25519?      : Да
```

### Вычисление PDA

```bash
cargo run -- find-pda --program-id TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA --seed vault --seed user
```

Пример вывода:
```
Program ID           : TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA
Seeds                : ["vault", "user"]
PDA (Base58)         : <вычисленный адрес>
Bump                 : <число 0-255>
Байты PDA            : [...]
```

### Проверка, является ли адрес PDA

```bash
cargo run -- is-pda <АДРЕС> --program-id <PROGRAM_ID> --seed <SEED1> --seed <SEED2>
```

### Невалидный ключ

```bash
cargo run -- inspect "не-base58-строка!!!"
# Ошибка: Невалидная Base58-строка: "Non alphanumeric character ..."
```

### Справка

```bash
cargo run -- --help
cargo run -- inspect --help
cargo run -- find-pda --help
```

## Тестирование

```bash
cargo test
```

Ожидаемый результат:
```
running 18 tests
test error::tests::display_invalid_base58 ... ok
test error::tests::display_invalid_key_length ... ok
test error::tests::display_pubkey_parse_error ... ok
test error::tests::from_bs58_error ... ok
test pda::tests::bump_is_returned ... ok
test pda::tests::different_seeds_different_pda ... ok
test pda::tests::empty_seeds ... ok
test pda::tests::find_pda_deterministic ... ok
test pda::tests::is_pda_negative ... ok
test pda::tests::is_pda_positive ... ok
test pda::tests::multiple_seeds ... ok
test pda::tests::pda_is_off_curve ... ok
test pubkey_utils::tests::parse_system_program ... ok
test pubkey_utils::tests::parse_token_program ... ok
test pubkey_utils::tests::reject_empty_string ... ok
test pubkey_utils::tests::reject_invalid_base58 ... ok
test pubkey_utils::tests::reject_short_key ... ok
test pubkey_utils::tests::system_program_on_curve ... ok

test result: ok. 18 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
```

## Структура проекта

```
solana-pubkey-cli/
├── Cargo.toml          # Зависимости и метаданные проекта
├── README.md           # Этот файл
└── src/
    ├── main.rs          # CLI-интерфейс (clap), маршрутизация команд
    ├── error.rs         # Пользовательский тип ошибок AppError
    ├── pubkey_utils.rs  # Валидация и парсинг публичных ключей
    └── pda.rs           # Вычисление PDA и bump
```

## Зависимости

| Крейт          | Назначение |
|----------------|------------|
| `clap`         | Парсинг аргументов командной строки с автоматической генерацией справки |
| `bs58`         | Кодирование/декодирование Base58 (стандарт Solana) |
| `solana-pubkey`| Тип `Pubkey`, `find_program_address`, `is_on_curve` |

## Лицензия

Учебный проект. Свободное использование.
