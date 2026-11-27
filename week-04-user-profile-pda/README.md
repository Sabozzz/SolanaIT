# User Profile PDA Program (Anchor Framework)

Децентрализованное приложение на базе **Anchor Framework** для создания и управления пользовательскими on-chain профилями в блокчейне Solana с использованием **Program Derived Addresses (PDA)**.

---

## 📐 Архитектура и жизненный цикл PDA

В Solana **PDA (Program Derived Address)** — это детерминированный адрес аккаунта, вычисляемый на основе набора seed-байтов и ID программы, который **не лежит на эллиптической кривой ed25519** (не имеет приватного ключа). Подписывать транзакции от имени такого адреса может только сама программа.

```mermaid
flowchart TD
    subgraph PDA_Derivation["1. Вычисление PDA"]
        SeedPrefix["Prefix: 'user-profile'"]
        UserPubkey["User Pubkey (authority)"]
        ProgramId["Program ID"]
        FindPDA["findProgramAddressSync"]
        PDA["User Profile PDA (Address + Bump)"]

        SeedPrefix --> FindPDA
        UserPubkey --> FindPDA
        ProgramId --> FindPDA
        FindPDA --> PDA
    end

    subgraph Instructions["2. Инструкции программы"]
        direction TB
        Init["create_profile\n(init, seeds, payer=user, space=353)"]
        Update["update_profile\n(mut, has_one=authority)"]
        Delete["delete_profile\n(close=authority)"]

        Init -->|Запись username & bio| PDA
        Update -->|Обновление данных и updated_at| PDA
        Delete -->|Очистка данных и возврат SOL| UserPubkey
    end

    PDA -.-> Update
    PDA -.-> Delete
```

---

## 🏗 Структура проекта

```text
user-profile-pda/
├── Anchor.toml                # Конфигурация Anchor для Localnet и Devnet
├── Cargo.toml                 # Корневой workspace
├── package.json               # Зависимости TypeScript (@coral-xyz/anchor, web3.js, mocha, chai)
├── tsconfig.json              # Настройки строгой компиляции TypeScript
├── target/
│   └── idl/
│       └── user_profile.json  # Anchor IDL программы
├── programs/
│   └── user-profile/          # On-chain смарт-контракт на Rust
│       ├── Cargo.toml
│       └── src/
│           ├── lib.rs         # Точка входа #[program]
│           ├── state.rs       # #[account] UserProfile, константы и расчет space (353 байта)
│           ├── errors.rs      # #[error_code] ProfileError
│           └── instructions/  # Раздельные обработчики:
│               ├── mod.rs
│               ├── create_profile.rs # init, seeds=[b"user-profile", authority], bump
│               ├── update_profile.rs # mut, has_one=authority, bump=bump
│               └── delete_profile.rs # close=authority
├── tests/
│   └── user-profile.ts        # Набор из 9 интеграционных тестов Mocha/Chai
└── client/
    └── src/
        ├── profile_client.ts  # Класс UserProfileClient с вычислением getProfilePda
        └── demo.ts            # Интерактивный CLI-скрипт полного цикла в Devnet
```

---

## 📦 Формат данных аккаунта и расчет Space

Структура аккаунта в Rust:
```rust
#[account]
pub struct UserProfile {
    pub authority: Pubkey, // 32 байта
    pub username: String,  // 4 байта длины Borsh + до 32 байт UTF-8 = 36 байт
    pub bio: String,       // 4 байта длины Borsh + до 256 байт UTF-8 = 260 байт
    pub created_at: i64,   // 8 байт
    pub updated_at: i64,   // 8 байт
    pub bump: u8,          // 1 байт
}
```

### Точный расчет размера аллокации памяти (Space):
| Поле | Тип | Размер в байтах |
|---|---|---|
| **Anchor Discriminator** | `[u8; 8]` | 8 байт |
| **authority** | `Pubkey` | 32 байта |
| **username** | `String` (макс. 32 симв.) | 4 (префикс Borsh) + 32 = 36 байт |
| **bio** | `String` (макс. 256 симв.) | 4 (префикс Borsh) + 256 = 260 байт |
| **created_at** | `i64` | 8 байт |
| **updated_at** | `i64` | 8 байт |
| **bump** | `u8` | 1 байт |
| **ИТОГО:** | | **353 байта** |

---

## 🔐 Ограничения безопасности (Anchor Constraints)

1. **Детерминированность адреса (Seeds Check)**:
   ```rust
   seeds = [UserProfile::SEED_PREFIX, authority.key().as_ref()], bump
   ```
   Каждый пользователь может владеть **ровно одним** профилем для данной программы. Подделать чужой аккаунт невозможно.
2. **Проверка владельца (Access Control)**:
   ```rust
   has_one = authority @ ProfileError::Unauthorized
   ```
   Anchor проверяет, что публичный ключ `authority` в аккаунте совпадает с подписантом транзакции.
3. **Безопасное закрытие аккаунта (Rent Refund & Anti-Reinitialization)**:
   ```rust
   close = authority
   ```
   Обнуляет память аккаунта (предотвращает resurrection attacks) и возвращает все заблокированные SOL аренды на баланс пользователя.
4. **Валидация длины данных**:
   - `require!(!username.trim().is_empty(), ProfileError::EmptyUsername);`
   - `require!(username.len() <= 32, ProfileError::UsernameTooLong);`
   - `require!(bio.len() <= 256, ProfileError::BioTooLong);`

---

## 🧪 Тестирование

### 1. Unit-тесты Rust (проверка констант и кодов ошибок)
```bash
cd programs/user-profile
cargo test
```
Фактический результат:
```text
running 4 tests
test errors::tests::test_profile_error_discriminants ... ok
test state::tests::test_maximum_size_calculation ... ok
test state::tests::test_seed_prefix ... ok
test test_id ... ok

test result: ok. 4 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

### 2. Проверка TypeScript
```bash
npx tsc --noEmit
# Выход с кодом 0 (полное соответствие типов)
```

### 3. Интеграционные тесты Mocha в `tests/user-profile.ts`
1. `create_profile` — корректное создание с записью `created_at`, `updated_at`, `bump`.
2. Запрет повторного создания профиля тем же пользователем (duplicate init).
3. Валидация: отклонение пустого `username` (`EmptyUsername`, код 6000).
4. Валидация: отклонение `username > 32` символов (`UsernameTooLong`, код 6001).
5. Валидация: отклонение `bio > 256` символов (`BioTooLong`, код 6002).
6. `update_profile` — успешное обновление данных и отметки времени `updated_at`.
7. Защита от неавторизованного изменения чужого профиля атакующим (`Unauthorized`).
8. Защита от неавторизованного закрытия чужого профиля атакующим.
9. `delete_profile` — закрытие аккаунта владельцем, проверка обнуления и возврата SOL.

---

## 🚀 Развертывание в Devnet

```bash
# 1. Настройка кошелька и сети
solana config set --url devnet
solana airdrop 2 --url devnet

# 2. Сборка программы
anchor build

# 3. Деплой программы
anchor deploy --provider.cluster devnet

# 4. Запуск интерактивного TypeScript-клиента
npx ts-node client/src/demo.ts <PROGRAM_ID>
```
