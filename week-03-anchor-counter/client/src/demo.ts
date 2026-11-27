import { Connection, Keypair, PublicKey, clusterApiUrl, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { AnchorCounterClient } from "./counter_client";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

/**
 * Загрузка локального кошелька Solana (по умолчанию ~/.config/solana/id.json).
 * Если файл отсутствует — генерирует временный keypair для тестирования.
 */
function getOrCreateWallet(): Keypair {
  const defaultPath = path.join(os.homedir(), ".config", "solana", "id.json");
  if (fs.existsSync(defaultPath)) {
    try {
      const secret = JSON.parse(fs.readFileSync(defaultPath, "utf-8"));
      return Keypair.fromSecretKey(Uint8Array.from(secret));
    } catch {
      console.log("⚠️ Не удалось прочитать локальный id.json, создаём временный ключ.");
    }
  }
  return Keypair.generate();
}

async function main() {
  const args = process.argv.slice(2);
  const programIdStr = args[0];

  console.log("=================================================");
  console.log("     Anchor Counter Client — Devnet / Localnet   ");
  console.log("=================================================");

  const programId = programIdStr
    ? new PublicKey(programIdStr)
    : new PublicKey("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

  console.log(`Program ID: ${programId.toBase58()}`);

  // Подключение к сети (Devnet)
  const connection = new Connection(clusterApiUrl("devnet"), "confirmed");
  const wallet = getOrCreateWallet();
  console.log(`Wallet Public Key: ${wallet.publicKey.toBase58()}`);

  const balance = await connection.getBalance(wallet.publicKey).catch(() => 0);
  console.log(`Wallet Balance: ${balance / LAMPORTS_PER_SOL} SOL`);

  if (balance < 0.01 * LAMPORTS_PER_SOL) {
    console.log("\n⚠️ Для выполнения транзакций в Devnet пополните баланс:");
    console.log(`   solana airdrop 2 ${wallet.publicKey.toBase58()} --url devnet\n`);
  }

  const client = new AnchorCounterClient(connection, wallet, programId);
  const counterKeypair = Keypair.generate();
  console.log(`New Counter Pubkey: ${counterKeypair.publicKey.toBase58()}`);

  try {
    console.log("\n1. Отправка инструкции Initialize...");
    const initTx = await client.initialize(counterKeypair);
    console.log(`   Tx signature: ${initTx}`);

    let state = await client.getCounter(counterKeypair.publicKey);
    console.log(`   Count: ${state.count.toString()}, Authority: ${state.authority.toBase58()}`);

    console.log("\n2. Отправка инструкции Increment (+1)...");
    const incTx = await client.increment(counterKeypair.publicKey);
    console.log(`   Tx signature: ${incTx}`);

    state = await client.getCounter(counterKeypair.publicKey);
    console.log(`   Count: ${state.count.toString()}`);

    console.log("\n3. Отправка инструкции Decrement (-1)...");
    const decTx = await client.decrement(counterKeypair.publicKey);
    console.log(`   Tx signature: ${decTx}`);

    state = await client.getCounter(counterKeypair.publicKey);
    console.log(`   Count: ${state.count.toString()}`);

    console.log("\n4. Отправка инструкции Reset (0)...");
    const resetTx = await client.reset(counterKeypair.publicKey);
    console.log(`   Tx signature: ${resetTx}`);

    state = await client.getCounter(counterKeypair.publicKey);
    console.log(`   Count: ${state.count.toString()}`);

    console.log("\n✅ Все Anchor-операции успешно завершены!");
  } catch (err: any) {
    console.error("\n❌ Ошибка при выполнении транзакции:", err.message || err);
    console.log("   Убедитесь, что программа развёрнута по указанному Program ID и баланс достаточен.");
  }
}

main().catch(console.error);
