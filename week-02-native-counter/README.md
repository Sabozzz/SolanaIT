# Solana Counter Program

Простая Solana-программа на Rust (native, без Anchor), демонстрирующая базовые концепции on-chain разработки.

## 🏗 Архитектура

```
solana-counter/
├── program/                    # On-chain программа (Rust)
│   ├── Cargo.toml
│   ├── src/
│   │   ├── lib.rs              # Точка входа (entrypoint)
│   │   ├── instruction.rs      # Определение инструкций (Borsh)
│   │   ├── processor.rs        # Обработка инструкций + проверки безопасности
│   │   ├── state.rs            # Состояние аккаунта Counter
│   │   └── error.rs            # Пользовательские ошибки
│   └── tests/
│       └── integration.rs      # Интеграционные тесты (solana-program-test)
├── client/                     # Off-chain клиент (TypeScript)
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── counter.ts          # SDK — класс CounterClient
│       └── index.ts            # Демо-скрипт для Devnet
└── README.md
```

## 📋 Инструкции программы

| Инструкция | Borsh-тег | Данные | Описание |
|------------|-----------|--------|----------|
| `Initialize` | 0 | — | Инициализирует счётчик (count=0, authority=signer) |
| `Increment` | 1 | `amount: u64` (8 байт) | Увеличивает счётчик на amount |
| `Reset` | 2 | — | Сбрасывает счётчик в 0 |

### Аккаунты для каждой инструкции

| # | Аккаунт | Writable | Signer | Описание |
|---|---------|----------|--------|----------|
| 0 | counter | ✅ | ❌ | Аккаунт с данными счётчика |
| 1 | authority | ❌ | ✅ | Владелец счётчика |

### Проверки безопасности

- ✅ Аккаунт counter доступен для записи
- ✅ Аккаунт counter принадлежит программе (owner == program_id)
- ✅ Authority подписал транзакцию (is_signer)
- ✅ Аккаунт не инициализирован повторно
- ✅ Authority совпадает с тем, кто инициализировал
- ✅ Проверка переполнения u64 при Increment

## 🔧 Требования

- **Rust** ≥ 1.70 (stable)
- **Solana CLI** ≥ 2.0 (для сборки BPF и деплоя)
- **Node.js** ≥ 18 (для TypeScript-клиента)

## 📦 Установка инструментов

### Solana CLI (Windows — через предкомпилированные бинарники)

```powershell
# Установка Solana CLI (Agave)
# Скачайте установщик с https://docs.anza.xyz/cli/install
# Или через cargo:
cargo install solana-cli --locked
```

### Проверка установки

```bash
solana --version
solana-keygen --version
cargo-build-sbf --version
```

## 🔨 Сборка программы

### 1. Проверка компиляции (обычный target, быстро)

```bash
cd program
cargo check
cargo test    # unit-тесты + интеграционные тесты
```

### 2. Сборка BPF/SBF (для деплоя в Solana)

```bash
cd program
cargo build-sbf
```

Результат: `target/deploy/solana_counter.so`

### Запуск тестов

```bash
cd program
cargo test
```

Фактический результат прогона (21 тест, 0 ошибок):
```
running 21 tests
test error::tests::error_codes_are_sequential ... ok
test error::tests::error_display ... ok
test instruction::tests::deserialize_roundtrip ... ok
test instruction::tests::deserialize_unknown_variant ... ok
test error::tests::error_converts_to_program_error ... ok
test instruction::tests::deserialize_invalid_data ... ok
test instruction::tests::serialize_initialize ... ok
test instruction::tests::serialize_increment ... ok
test instruction::tests::serialize_reset ... ok
test processor::tests::test_account_not_writable_fails ... ok
test processor::tests::test_double_initialize_fails ... ok
test processor::tests::test_incorrect_program_id_fails ... ok
test processor::tests::test_increment_overflow_fails ... ok
test processor::tests::test_increment_success ... ok
test processor::tests::test_initialize_success ... ok
test processor::tests::test_missing_signer_fails ... ok
test processor::tests::test_reset_success ... ok
test processor::tests::test_unauthorized_increment_fails ... ok
test state::tests::test_counter_default_values ... ok
test state::tests::test_counter_serialize_deserialize ... ok
test state::tests::test_counter_size_constant ... ok

test result: ok. 21 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

> **Примечание по интеграционным тестам**: шаблон тестов с эмулятором рантайма `solana-program-test` сохранён в `tests/integration_sbf.rs.example`. Для его запуска на Linux/WSL раскомментируйте блок `[dev-dependencies]` в `Cargo.toml`.


## 🚀 Развертывание в Devnet

### Шаг 1: Создание кошелька

```bash
solana-keygen new --outfile ~/.config/solana/id.json
```

### Шаг 2: Настройка на Devnet

```bash
solana config set --url devnet
```

### Шаг 3: Получение тестовых SOL

```bash
solana airdrop 2 --url devnet
solana balance --url devnet
```

### Шаг 4: Сборка программы

```bash
cd program
cargo build-sbf
```

### Шаг 5: Деплой

```bash
solana program deploy target/deploy/solana_counter.so --url devnet
```

Команда выведет **Program ID** — сохраните его для клиента.

### Шаг 6: Проверка деплоя

```bash
solana program show <PROGRAM_ID> --url devnet
```

## 💻 Использование TypeScript-клиента

### Установка зависимостей

```bash
cd client
npm install
```

### Запуск демо

```bash
npx ts-node src/index.ts <PROGRAM_ID>
```

Скрипт выполнит:
1. Подключение к Devnet
2. Создание аккаунта для счётчика
3. Initialize → count = 0
4. Increment +1, +5, +10 → count = 16
5. Reset → count = 0

## 📐 Формат данных аккаунта (Borsh)

```
Offset  Size  Field
──────  ────  ──────────────────────
0       1     is_initialized (bool)
1       32    authority (Pubkey)
33      8     count (u64, LE)
──────  ────  ──────────────────────
Total:  41 bytes
```

## 📚 Ключевые концепции

### Модель аккаунтов Solana
- Данные хранятся в **аккаунтах**, а не в контрактах
- Каждый аккаунт имеет **owner** (программу, которая может менять данные)
- Размер аккаунта фиксируется при создании
- Аккаунт должен быть **rent-exempt** (иметь достаточный баланс)

### Entrypoint
- `entrypoint!` макрос регистрирует функцию как BPF entry point
- Рантайм передаёт `(program_id, accounts, instruction_data)`
- Программа десериализует `instruction_data` и обрабатывает инструкцию

### Borsh-сериализация
- Детерминированная (один вход → всегда один выход)
- Compact (минимальный overhead)
- Enum → первый байт = индекс варианта

### Безопасность
- Всегда проверяйте `owner`, `is_writable`, `is_signer`
- Используйте `checked_add` для арифметики
- Не доверяйте входным данным — валидируйте всё

## 📄 Лицензия

Учебный проект. Свободное использование.
