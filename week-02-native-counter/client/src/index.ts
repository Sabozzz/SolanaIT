// =============================================================================
// index.ts — Демонстрация работы клиента Counter в Devnet
// =============================================================================
//
// Этот скрипт показывает полный цикл работы с программой Counter:
//   1. Подключение к Devnet
//   2. Создание аккаунта для счётчика
//   3. Инициализация счётчика
//   4. Несколько раз Increment
//   5. Чтение текущего значения
//   6. Reset
//   7. Финальное чтение
//
// Запуск:
//   npx ts-node src/index.ts <PROGRAM_ID>
//
// Перед запуском:
//   1. Развернуть программу в Devnet (solana program deploy ...)
//   2. Иметь кошелёк с тестовыми SOL (solana airdrop 2)

import {
  Connection,
  Keypair,
  PublicKey,
  clusterApiUrl,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { CounterClient } from "./counter";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

/**
 * Загружает keypair из файла (формат: JSON-массив байтов).
 * По умолчанию — ~/.config/solana/id.json
 */
function loadKeypair(filepath?: string): Keypair {
  const keyPath =
    filepath || path.join(os.homedir(), ".config", "solana", "id.json");

  if (!fs.existsSync(keyPath)) {
    console.error(`❌ Файл кошелька не найден: ${keyPath}`);
    console.error(`   Создайте кошелёк: solana-keygen new`);
    process.exit(1);
  }

  const keyData = JSON.parse(fs.readFileSync(keyPath, "utf-8"));
  return Keypair.fromSecretKey(Uint8Array.from(keyData));
}

async function main() {
  // ── Парсим аргументы ──
  const args = process.argv.slice(2);
  if (args.length < 1) {
    console.log("Использование: npx ts-node src/index.ts <PROGRAM_ID>");
    console.log("");
    console.log("  PROGRAM_ID — публичный ключ развёрнутой программы (Base58)");
    console.log("");
    console.log("Пример:");
    console.log(
      "  npx ts-node src/index.ts Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS"
    );
    process.exit(0);
  }

  const programId = new PublicKey(args[0]);

  // ── Подключаемся к Devnet ──
  console.log("🔗 Подключение к Solana Devnet...");
  const connection = new Connection(clusterApiUrl("devnet"), "confirmed");

  // ── Загружаем кошелёк ──
  const payer = loadKeypair();
  console.log(`👛 Кошелёк: ${payer.publicKey.toBase58()}`);

  const balance = await connection.getBalance(payer.publicKey);
  console.log(`💰 Баланс: ${balance / LAMPORTS_PER_SOL} SOL`);

  if (balance < 0.01 * LAMPORTS_PER_SOL) {
    console.error("❌ Недостаточно SOL. Получите тестовые токены:");
    console.error("   solana airdrop 2 --url devnet");
    process.exit(1);
  }

  // ── Создаём клиент ──
  const client = new CounterClient(connection, programId);

  // ── 1. Создаём аккаунт для счётчика ──
  console.log("\n📦 Создание аккаунта для счётчика...");
  const counterKeypair = Keypair.generate();
  await client.createCounterAccount(payer, counterKeypair);

  // ── 2. Инициализируем счётчик ──
  console.log("\n🚀 Инициализация счётчика...");
  await client.initialize(payer, counterKeypair.publicKey);

  let state = await client.getCounter(counterKeypair.publicKey);
  console.log(`   Состояние: count = ${state.count}, authority = ${state.authority.toBase58()}`);

  // ── 3. Увеличиваем счётчик ──
  console.log("\n➕ Increment +1...");
  await client.increment(payer, counterKeypair.publicKey, 1n);

  console.log("➕ Increment +5...");
  await client.increment(payer, counterKeypair.publicKey, 5n);

  console.log("➕ Increment +10...");
  await client.increment(payer, counterKeypair.publicKey, 10n);

  state = await client.getCounter(counterKeypair.publicKey);
  console.log(`   Состояние: count = ${state.count}`);

  // ── 4. Сбрасываем счётчик ──
  console.log("\n🔄 Reset...");
  await client.reset(payer, counterKeypair.publicKey);

  state = await client.getCounter(counterKeypair.publicKey);
  console.log(`   Состояние: count = ${state.count}`);

  // ── Итог ──
  console.log("\n🎉 Все операции выполнены успешно!");
  console.log(`   Аккаунт счётчика: ${counterKeypair.publicKey.toBase58()}`);
  console.log(`   Program ID: ${programId.toBase58()}`);
}

main().catch((err) => {
  console.error("❌ Ошибка:", err);
  process.exit(1);
});
