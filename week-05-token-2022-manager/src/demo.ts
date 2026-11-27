import {
  Connection,
  Keypair,
  clusterApiUrl,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { Token2022Manager } from "./token_manager";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

function getOrCreateWallet(): Keypair {
  const defaultPath = path.join(os.homedir(), ".config", "solana", "id.json");
  if (fs.existsSync(defaultPath)) {
    try {
      const secret = JSON.parse(fs.readFileSync(defaultPath, "utf-8"));
      return Keypair.fromSecretKey(Uint8Array.from(secret));
    } catch {
      console.log("⚠️ Не удалось прочитать ~/.config/solana/id.json, генерируем временный ключ.");
    }
  }
  return Keypair.generate();
}

async function main() {
  console.log("========================================================================");
  console.log("   Solana Token-2022 (Token Extensions) & Metadata Extension Demo       ");
  console.log("========================================================================");

  const connection = new Connection(clusterApiUrl("devnet"), "confirmed");
  const payer = getOrCreateWallet();
  console.log(`\n👛 Кошелек оператора: ${payer.publicKey.toBase58()}`);

  const balance = await connection.getBalance(payer.publicKey).catch(() => 0);
  console.log(`💰 Баланс: ${balance / LAMPORTS_PER_SOL} SOL`);

  if (balance < 0.05 * LAMPORTS_PER_SOL) {
    console.log("\n⚠️ Внимание: Для выполнения транзакций в Devnet пополните баланс:");
    console.log(`   solana airdrop 2 ${payer.publicKey.toBase58()} --url devnet\n`);
  }

  const manager = new Token2022Manager(connection, payer);

  // Параметры токена
  const tokenOptions = {
    name: "Skillora Ecosystem Token",
    symbol: "SKILL",
    uri: "https://raw.githubusercontent.com/solana-developers/program-examples/new-syntax/tokens/token-2022/basic/metadata.json",
    decimals: 6,
    initialSupply: "1000000", // 1 000 000 SKILL
  };

  console.log("\n📋 Параметры создаваемого токена:");
  console.log(`   Имя:            ${tokenOptions.name}`);
  console.log(`   Символ (Ticker): ${tokenOptions.symbol}`);
  console.log(`   Decimals:       ${tokenOptions.decimals}`);
  console.log(`   Initial Supply: ${tokenOptions.initialSupply}`);

  try {
    // 1. Создание Mint с расширением Token Metadata
    console.log("\n🚀 1. Создание Mint Token-2022 с Metadata Extension...");
    const { mint, signature } = await manager.createToken(tokenOptions);
    console.log(`   ✅ Mint создан: ${mint.toBase58()}`);
    console.log(`   Tx: https://explorer.solana.com/tx/${signature}?cluster=devnet`);

    // 2. Чтение информации о Mint и встроенных метаданных
    console.log("\n🔎 2. Чтение состояния Mint и Token Metadata Extension...");
    const mintInfo = await manager.getMintInfo(mint);
    console.log(`   Total Supply:    ${mintInfo.formattedSupply} ${tokenOptions.symbol}`);
    console.log(`   Mint Authority:  ${mintInfo.mintAuthority?.toBase58()}`);
    if (mintInfo.metadata) {
      console.log(`   Metadata Name:   ${mintInfo.metadata.name}`);
      console.log(`   Metadata Symbol: ${mintInfo.metadata.symbol}`);
      console.log(`   Metadata URI:    ${mintInfo.metadata.uri}`);
    }

    // 3. Создание аккаунта получателя (Alice)
    const recipient = Keypair.generate();
    console.log(`\n👤 3. Создан тестовый получатель: ${recipient.publicKey.toBase58()}`);

    // 4. Перевод токенов через transferChecked
    const transferAmount = "250000.5";
    console.log(`\n💸 4. Перевод ${transferAmount} ${tokenOptions.symbol} получателю...`);
    const { signature: transferTx, destinationAta } = await manager.transferTokens(
      mint,
      recipient.publicKey,
      transferAmount
    );
    console.log(`   ✅ Перевод выполнен успешно!`);
    console.log(`   ATA получателя: ${destinationAta.toBase58()}`);
    console.log(`   Tx: https://explorer.solana.com/tx/${transferTx}?cluster=devnet`);

    // 5. Проверка балансов
    console.log("\n📊 5. Финальные балансы аккаунтов:");
    const payerAta = await manager.getOrCreateAta(mint, payer.publicKey);
    const payerBal = await manager.getAccountInfo(payerAta);
    const recipientBal = await manager.getAccountInfo(destinationAta);

    console.log(`   Баланс отправителя (payer):  ${payerBal.formattedAmount} ${tokenOptions.symbol}`);
    console.log(`   Баланс получателя (recipient): ${recipientBal.formattedAmount} ${tokenOptions.symbol}`);

    console.log("\n🎉 Демонстрация Token-2022 успешно завершена!");
    console.log(`   Mint адрес в Devnet: https://explorer.solana.com/address/${mint.toBase58()}?cluster=devnet`);
  } catch (err: any) {
    console.error("\n❌ Ошибка при выполнении операций с Token-2022:", err.message || err);
  }
}

main().catch(console.error);
