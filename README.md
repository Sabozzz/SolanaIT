# Solana — Учебные проекты (Недели 1–5 и 8–14)

Последовательная реализация учебных заданий по разработке на Solana (Rust, Native Solana, Anchor 0.31.1, PDA, Token-2022, Simple Vault, Raydium CLMM и Web UI).

## Недели 1–5 — Основы Solana

| Папка | Неделя | Что реализовано |
|---|---|---|
| `week-01-rust-pubkey-cli/` | Неделя 1 | CLI-утилита на Rust (`solana-pubkey-cli`) для проверки Pubkey и вычисления PDA (`inspect`, `is-pda`, `find-pda`) |
| `week-02-native-counter/` | Неделя 2 | Нативная Solana-программа счётчика на Rust без Anchor (`Initialize`, `Increment`, `Reset`) + TS-клиент |
| `week-03-anchor-counter/` | Неделя 3 | Программа счётчика на Anchor Framework (`anchor-counter`) + тесты |
| `week-04-user-profile-pda/` | Неделя 4 | Anchor-программа `user-profile-pda` — PDA-профили пользователей (`create_profile`, `update_profile`, `delete_profile`) |
| `week-05-token-2022-manager/` | Неделя 5 | TypeScript SDK/CLI и Rust CLI для работы с Token-2022 (`spl-token-2022`) и Token Metadata Extension |

## Недели 8–14 — Simple Vault (`students-vault-card`)

| Папка | Неделя | Что реализовано |
|---|---|---|
| `week-08-vault-card/` | Неделя 8 | `initialize_vault`, личная карточка пользователя `UserCard` PDA (`create_user_card`), базовые тесты |
| `week-09-deposit-shares/` | Неделя 9 | `deposit(amount)` и выпуск share-токенов пропорционально доле |
| `week-10-withdraw-cpi/` | Неделя 10 | `withdraw(shares)` — сжигание shares и вывод токенов через CPI с подписью vault PDA |
| `week-11-raydium-pool/` | Неделя 11 | Скрипт `scripts/create-clmm-pool.ts` — создание тестовых SPL-токенов и CLMM-пула Raydium на Devnet |
| `week-12-raydium-swap/` | Неделя 12 | `add_pair_token`, `swap` через Raydium CLMM CPI (`swap_v2`), режим `in_market` и `sync_vault` |
| `week-13-clmm-position/` | Неделя 13 | Позиция с концентрированной ликвидностью: `open_position`, `collect_fees`, `close_position` + тесты `tests/raydium.ts` |
| `week-14-web-ui/` | Неделя 14 + практика | Веб-интерфейс (`app/`), скрипты `setup-demo` и `faucet`, синхронизированный IDL и все 12 практических заданий (комиссия 1% на `fee_wallet`, `min_deposit`, `paused`, `withdraw_all`, закрытие `UserCard`, тест на 3 пользователей, лимит `swap` ≤ 50%, `increase_liquidity`, учёт комиссий CLMM, история операций, панель админа, live-обновление через `onAccountChange`) |

## Деплой на Solana Devnet

* **Program ID:** [`26n5Bgya1Etz8GAuAyGBXASfwPEwzpwyPsDSFepfnLjj`](https://explorer.solana.com/address/26n5Bgya1Etz8GAuAyGBXASfwPEwzpwyPsDSFepfnLjj?cluster=devnet)
* **Demo Vault PDA (`week-14-web-ui`):** [`HfkZmWNf4F89bgrjpUZC7MfhpJ4EzHLcsHRfaJrSYonU`](https://explorer.solana.com/address/HfkZmWNf4F89bgrjpUZC7MfhpJ4EzHLcsHRfaJrSYonU?cluster=devnet)
* **TOKEN_A:** [`2dR2KwY7ukpaXv5UQwWGhqCZ6f26ttYxEZvVQGgAeboa`](https://explorer.solana.com/address/2dR2KwY7ukpaXv5UQwWGhqCZ6f26ttYxEZvVQGgAeboa?cluster=devnet)
* **Raydium CLMM Pool (Неделя 11):** [`5na6bK9x3CrZyyS4MDRNAzF6cHV4XEXrb57iyjzQv1NP`](https://explorer.solana.com/address/5na6bK9x3CrZyyS4MDRNAzF6cHV4XEXrb57iyjzQv1NP?cluster=devnet)

## Быстрый запуск финальной версии (`week-14-web-ui`)

```bash
cd week-14-web-ui/app
yarn install
yarn dev
```
