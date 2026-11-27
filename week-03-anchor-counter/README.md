# Anchor Counter Program

Полноценная программа Counter на базе **Anchor Framework** для блокчейна Solana, демонстрирующая современные стандарты разработки смарт-контрактов.

---

## 🎯 О программе и Anchor Framework

В предыдущем задании мы реализовали native Solana-программу вручную (ручной парсинг аккаунтов, ручная валидация через `next_account_info`, ручная сериализация Borsh).

**Anchor Framework** — это стандарт де-факто в экосистеме Solana, который автоматизирует рутинные и критически важные для безопасности операции:
- **Декларативная безопасность через Constraints**: правила доступа (`has_one`, `signer`, `mut`, `init`) задаются атрибутами структуры аккаунтов, что исключает человеческие ошибки валидации.
- **8-байтовый дискриминатор аккаунтов**: `sha256("account:Counter")[..8]` гарантирует, что программа никогда не прочитает аккаунт другого типа.
- **Автоматическая генерация IDL (Interface Definition Language)**: клиентские библиотеки на TypeScript типизируются автоматически на основе контракта.
- **Встроенная обработка ошибок**: макрос `#[error_code]` с человекочитаемыми сообщениями.

---

## 🏗 Архитектура проекта

```text
anchor-counter/
├── Anchor.toml                # Конфигурация локального окружения, скриптов и Devnet
├── Cargo.toml                 # Корневой workspace
├── package.json               # Зависимости TypeScript (@coral-xyz/anchor, mocha, chai)
├── tsconfig.json              # Конфигурация TypeScript
├── target/
│   └── idl/
│       └── counter.json       # Сгенерированный Interface Definition Language (IDL)
├── programs/
│   └── counter/               # On-chain программа на Rust
│       ├── Cargo.toml
│       └── src/
│           ├── lib.rs         # Точка входа #[program], declare_id!
│           ├── state.rs       # Структура аккаунта Counter (InitSpace, MAXIMUM_SIZE)
│           ├── errors.rs      # Пользовательские ошибки CounterError
│           └── instructions/  # Модули инструкций
│               ├── mod.rs
│               ├── initialize.rs # init, payer = authority, space = 48
│               ├── increment.rs  # has_one = authority, checked_add
│               ├── decrement.rs  # has_one = authority, require!(count > 0)
│               └── reset.rs      # has_one = authority, count = 0
├── tests/
│   └── counter.ts             # Интеграционные тесты Mocha/Chai для Anchor
└── client/                    # Готовый TypeScript SDK и CLI демо
    ├── src/
    │   ├── counter_client.ts  # Класс AnchorCounterClient
    │   └── demo.ts            # Интерактивный запуск полного цикла в Devnet
```

---

## 📋 Инструкции и Constraints

| Инструкция | Описание | Ограничения безопасности (Constraints) |
|---|---|---|
| `initialize` | Создаёт и инициализирует счётчик (count = 0, authority = signer) | `init`, `payer = authority`, `space = 48` |
| `increment` | Увеличивает значение на +1 | `mut`, `has_one = authority @ CounterError::Unauthorized`, `checked_add` |
| `decrement` | Уменьшает значение на -1 | `mut`, `has_one = authority`, `require!(count > 0, CounterError::Underflow)` |
| `reset` | Сбрасывает значение счётчика в 0 | `mut`, `has_one = authority @ CounterError::Unauthorized` |

### Структура аккаунта `Counter`
```rust
#[account]
#[derive(InitSpace)]
pub struct Counter {
    pub authority: Pubkey, // 32 байта — владелец счётчика
    pub count: u64,        // 8 байт — текущее значение
}
```
**Расчёт размера (Space):**
`8 (Anchor discriminator) + 32 (Pubkey) + 8 (u64) = 48 байт`.

---

## 🛡 Пользовательские ошибки (Anchor Error Codes)

```rust
#[error_code]
pub enum CounterError {
    #[msg("У вас нет прав для изменения этого счётчика (вы не являетесь authority).")]
    Unauthorized = 6000,

    #[msg("Ошибка underflow: значение счётчика не может быть меньше 0.")]
    Underflow = 6001,

    #[msg("Ошибка overflow: превышено максимальное значение счётчика u64.")]
    Overflow = 6002,
}
```

---

## 🔧 Требования и установка

1. **Rust & Cargo**: stable (≥ 1.70)
2. **Node.js**: v18+ (проверено на Node v22.14.0, npm 11.1.0)
3. **Anchor CLI** (опционально, для сборки SBF):
   ```bash
   cargo install --git https://github.com/coral-xyz/anchor --tag v0.30.1 anchor-cli --locked
   ```

---

## 🧪 Тестирование

### 1. Unit-тесты Rust (проверка констант и кодов ошибок)
```bash
cd programs/counter
cargo test
```
Фактический результат:
```text
running 2 tests
test errors::tests::test_anchor_error_codes ... ok
test state::tests::test_counter_space_calculation ... ok

test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out
```

### 2. Проверка типов TypeScript (Тесты и Клиент)
```bash
npx tsc --noEmit
# Выход с кодом 0 (полное соответствие строгой типизации TypeScript)
```

### 3. Интеграционные тесты Anchor
При наличии локального валидатора (`solana-test-validator` или запущенного `anchor test`):
```bash
anchor test
# или напрямую через mocha:
npm test
```
Набор тестов в `tests/counter.ts` проверяет:
1. `initialize` — успешное создание аккаунта с `count = 0` и корректным `authority`.
2. `increment` — увеличение значения (`0 -> 1 -> 2`).
3. `decrement` — уменьшение значения (`2 -> 1`).
4. `reset` — сброс значения в `0`.
5. **Boundary Check**: попытка уменьшить 0 вызывает `CounterError::Underflow` (код 6001).
6. **Access Control Check**: попытка стороннего пользователя вызвать `increment` прерывается с `CounterError::Unauthorized` (код 6000).
7. **Access Control Check**: попытка стороннего пользователя вызвать `reset` прерывается с `CounterError::Unauthorized` (код 6000).

---

## 🚀 Развертывание в Devnet

*(Программа готова к сборке и публикации в Devnet. Команды для выполнения):*

### Шаг 1: Настройка кошелька и сети
```bash
solana config set --url devnet
solana-keygen new --outfile ~/.config/solana/id.json # если ещё нет кошелька
solana airdrop 2 --url devnet
solana balance --url devnet
```

### Шаг 2: Сборка программы
```bash
anchor build
```
После сборки получите актуальный Program ID:
```bash
solana address -k target/deploy/counter-keypair.json
```
*(При необходимости обновите Program ID в `Anchor.toml` и `declare_id!` в `programs/counter/src/lib.rs` и пересоберите).*

### Шаг 3: Деплой программы
```bash
anchor deploy --provider.cluster devnet
```

### Шаг 4: Запуск TypeScript-демо клиента
```bash
npx ts-node client/src/demo.ts <ВАШ_PROGRAM_ID>
```
Скрипт автоматически:
1. Подключится к Devnet.
2. Сгенерирует аккаунт счётчика.
3. Вызовет `initialize` (`count = 0`).
4. Вызовет `increment` (`count = 1`).
5. Вызовет `decrement` (`count = 0`).
6. Вызовет `reset`.
