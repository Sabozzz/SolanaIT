import {
  Connection,
  Keypair,
  PublicKey,
  clusterApiUrl,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { UserProfileClient } from "./profile_client";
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
      console.log("⚠️ Не удалось прочитать ~/.config/solana/id.json, используем временный ключ.");
    }
  }
  return Keypair.generate();
}

async function main() {
  const args = process.argv.slice(2);
  const programIdStr = args[0];

  console.log("=============================================================");
  console.log("       User Profile PDA Client (Anchor) — Devnet Demo        ");
  console.log("=============================================================");

  const programId = programIdStr
    ? new PublicKey(programIdStr)
    : new PublicKey("UP11111111111111111111111111111111111111111");

  console.log(`Program ID: ${programId.toBase58()}`);

  const connection = new Connection(clusterApiUrl("devnet"), "confirmed");
  const wallet = getOrCreateWallet();
  console.log(`Wallet Public Key: ${wallet.publicKey.toBase58()}`);

  const balance = await connection.getBalance(wallet.publicKey).catch(() => 0);
  console.log(`Wallet Balance: ${balance / LAMPORTS_PER_SOL} SOL`);

  if (balance < 0.01 * LAMPORTS_PER_SOL) {
    console.log("\n⚠️ Для выполнения транзакций в Devnet пополните баланс:");
    console.log(`   solana airdrop 2 ${wallet.publicKey.toBase58()} --url devnet\n`);
  }

  const client = new UserProfileClient(connection, wallet, programId);
  const [myPda, bump] = client.getMyProfilePda();
  console.log(`Calculated User Profile PDA: ${myPda.toBase58()} (bump: ${bump})`);

  try {
    // 1. Проверяем существование профиля
    let profile = await client.getProfile();

    if (!profile) {
      console.log("\n1. Создание нового профиля (create_profile)...");
      const { tx } = await client.createProfile(
        "sol_builder",
        "Full-stack Web3 & Solana Engineer."
      );
      console.log(`   Tx signature: ${tx}`);
    } else {
      console.log("\n1. Профиль уже существует, пропускаем создание.");
    }

    profile = await client.getProfile();
    if (profile) {
      console.log(`\n📋 Данные профиля:`);
      console.log(`   Username:   ${profile.username}`);
      console.log(`   Bio:        ${profile.bio}`);
      console.log(`   Created At: ${new Date(profile.createdAt.toNumber() * 1000).toISOString()}`);
      console.log(`   Updated At: ${new Date(profile.updatedAt.toNumber() * 1000).toISOString()}`);
      console.log(`   PDA bump:   ${profile.bump}`);
    }

    // 2. Обновление профиля
    console.log("\n2. Обновление профиля (update_profile)...");
    const updateTx = await client.updateProfile(
      "sol_architect",
      "Lead Solana Architect building high-performance decentralized systems."
    );
    console.log(`   Tx signature: ${updateTx}`);

    profile = await client.getProfile();
    if (profile) {
      console.log(`   Обновленный username: ${profile.username}`);
      console.log(`   Обновленный bio:      ${profile.bio}`);
    }

    // 3. Закрытие профиля
    console.log("\n3. Закрытие профиля и возврат аренды (delete_profile)...");
    const deleteTx = await client.deleteProfile();
    console.log(`   Tx signature: ${deleteTx}`);

    const afterDelete = await client.getProfile();
    console.log(`   Статус аккаунта после закрытия: ${afterDelete === null ? "Успешно закрыт (null)" : "Аккаунт все еще существует"}`);

    console.log("\n🎉 Полный жизненный цикл PDA-профиля успешно завершен!");
  } catch (err: any) {
    console.error("\n❌ Ошибка при взаимодействии с программой:", err.message || err);
  }
}

main().catch(console.error);
