# Solana Token-2022 (Token Extensions) Manager

Полноценное приложение и клиентский SDK на **TypeScript** и **Rust** для создания, выпуска, перевода и чтения токенов нового поколения **Token-2022 (`spl-token-2022`)** с использованием встроенного расширения **Token Metadata Extension**.

---

## 💡 О Token-2022 и Token Extensions

Классическая программа SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) была создана в 2020 году и имела фиксированную структуру Mint и Token Account. Метаданные (имя, символ, логотип) хранились в сторонних PDA-аккаунтах Metaplex.

**Token-2022 (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`)** — это официальное развитие стандарта токенов Solana, добавляющее нативную расширяемость (Token Extensions):
- **Token Metadata Extension**: данные токена (`name`, `symbol`, `uri`) хранятся прямо **внутри Mint-аккаунта**, без необходимости привлечения сторонних программ и дополнительных PDA.
- **Metadata Pointer Extension**: указывает, где именно лежат метаданные (в нашем случае — ссылается на сам Mint-аккаунт).
- **transferChecked**: принудительная валидация `decimals` на уровне рантайма, исключающая ошибки случайного перевода не тех порядков сумм.

---

## 🏗 Архитектура проекта

```text
token-2022-manager/
├── package.json               # Зависимости (@solana/spl-token v0.4.9, @solana/web3.js, mocha, chai)
├── tsconfig.json              # Конфигурация TypeScript (ES2022, strict)
├── .gitignore                 # Исключение ключей и артефактов из git
├── README.md                  # Полная документация проекта
├── src/                       # TypeScript библиотека и CLI
│   ├── index.ts               # Экспорт публичного API
│   ├── types.ts               # Интерфейсы (CreateTokenOptions, MintInfo, TokenMetadataInfo)
│   ├── decimal_utils.ts       # Безопасный парсинг и форматирование decimals без float ошибок
│   ├── token_manager.ts       # Основной класс Token2022Manager (create, mint, transfer, read)
│   ├── demo.ts                # Скрипт демонстрации полного жизненного цикла в Devnet
│   └── cli.ts                 # CLI утилита (commander) для создания и управления токенами
├── tests/                     # Набор тестов (15 сценариев)
│   ├── decimal_utils.test.ts  # Тесты парсинга, точности и round-trip
│   └── token_manager.test.ts  # Тесты упаковки метаданных и расчета размера расширений
└── rust-token-cli/            # Вспомогательный модуль на Rust
    ├── Cargo.toml             # spl-token-2022 v8.0, solana-program, thiserror
    └── src/
        ├── lib.rs             # TokenMath, TokenConfig, расчет размера Mint в байтах
        └── main.rs            # Демонстрационная утилита на Rust
```

---

## 📐 Расчет размера аккаунта Mint (Space)

Для Mint аккаунта со встроенными метаданными размер вычисляется динамически:

$$\text{Total Space} = \text{MintLen}(\text{MetadataPointer}) + \text{TYPE\_SIZE} (2) + \text{LENGTH\_SIZE} (2) + \text{pack}(\text{metadata}).\text{length}$$

- **Базовый Mint + MetadataPointer**: 234 байта.
- **Заголовок расширения TokenMetadata**: 4 байта (`type: 2`, `length: 2`).
- **Упакованное тело метаданных (pack)**: `32 (updateAuthority) + 32 (mint) + (4 + name) + (4 + symbol) + (4 + uri) + 4 (additionalMetadata)`.
- Для токена `name: "Skillora Ecosystem Token"`, `symbol: "SKILL"`, `decimals: 6` размер составляет **234 + 4 + 193 = 431 байт**.

---

## 🧮 Безопасная работа с Decimals (Без IEEE-754 ошибок)

Во избежание типичной уязвимости округления `0.1 + 0.2 != 0.3` в JavaScript:
- `parseTokenAmount(amount, decimals)` выполняет строковое разбиение целой и дробной части, дополняет нулями и возвращает неделимый `BigInt`.
- `formatTokenAmount(rawBigInt, decimals)` восстанавливает строковое представление без потерь точности.
- При переводах используется `transferChecked`, передающий `decimals` в рантайм Solana.

---

## 🧪 Результаты тестов

### 1. TypeScript Unit & Integration Tests (15 тестов):
```bash
npm test
```
Фактический результат:
```text
  Decimal Precision & Token Math Tests
    parseTokenAmount()
      √ 1. Корректно парсит целые числа для 6 decimals
      √ 2. Корректно парсит дробные числа с 6 decimals без потерь точности
      √ 3. Корректно парсит 9 decimals (Solana standard)
      √ 4. Корректно парсит токен с 0 decimals (NFT / целые предметы)
      √ 5. Отклоняет количество знаков после запятой, превышающее decimals
      √ 6. Отклоняет отрицательные числа и невалидные строки
      √ 7. Отклоняет недопустимые значения decimals
    formatTokenAmount()
      √ 1. Корректно форматирует целые суммы
      √ 2. Корректно форматирует дробные суммы без лишних хвостовых нулей
      √ 3. Корректно форматирует 0 decimals
      √ 4. Выполняет полный round-trip (parse -> format -> parse)

  Token-2022 Extensions & Metadata Layout Tests
    √ 1. Рассчитывает базовый размер Mint с MetadataPointer
    √ 2. Корректно упаковывает метаданные (TokenMetadata) через pack() (125ms)
    √ 3. Проверяет детерминированность размера метаданных при одинаковых входных данных
    √ 4. Увеличивает размер при добавлении кастомных полей в additionalMetadata

  15 passing (152ms)
```

### 2. Сборка TypeScript
```bash
npm run build
# tsc компилирует в dist/ без ошибок
```

---

## 🚀 Запуск демонстрации в Devnet

### Шаг 1: Убедитесь в наличии баланса Devnet SOL
```bash
solana airdrop 2 --url devnet
solana balance --url devnet
```

### Шаг 2: Запуск демо-скрипта
```bash
npm run demo
```
Скрипт автоматически:
1. Подключится к Solana Devnet.
2. Создаст Mint Token-2022 с встроенными метаданными (`SKILL`, `decimals: 6`).
3. Выпустит начальную эмиссию 1,000,000 SKILL на ATA оператора.
4. Прочитает метаданные и баланс из блокчейна.
5. Сгенерирует аккаунт получателя и выполнит безопасный перевод `transferChecked` 250,000.5 SKILL.
6. Выведет ссылки на транзакции в Solana Explorer.

### Шаг 3: Использование CLI
```bash
# Создание токена:
npx ts-node src/cli.ts create --name "My Coin" --symbol "COIN" --decimals 9 --initial-supply 5000

# Просмотр информации и метаданных токена:
npx ts-node src/cli.ts info <MINT_ADDRESS>

# Проверка баланса:
npx ts-node src/cli.ts balance <ATA_ADDRESS>
```
