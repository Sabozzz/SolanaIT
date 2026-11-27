import { Command } from "commander";
import { Connection, Keypair, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { Token2022Manager } from "./token_manager";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const program = new Command();

function getWallet(keypath?: string): Keypair {
  const p = keypath || path.join(os.homedir(), ".config", "solana", "id.json");
  if (!fs.existsSync(p)) {
    throw new Error(`Кошелек не найден по пути: ${p}. Создайте его через solana-keygen new.`);
  }
  const secret = JSON.parse(fs.readFileSync(p, "utf-8"));
  return Keypair.fromSecretKey(Uint8Array.from(secret));
}

function getConnection(network: string = "devnet"): Connection {
  const url = network === "localnet" ? "http://127.0.0.1:8899" : clusterApiUrl(network as any);
  return new Connection(url, "confirmed");
}

program
  .name("token-2022-cli")
  .description("CLI утилита для работы с токенами стандарта Token-2022 и Token Metadata")
  .version("0.1.0");

program
  .command("create")
  .description("Создать новый Token-2022 с расширением Token Metadata")
  .requiredOption("-n, --name <string>", "Название токена")
  .requiredOption("-s, --symbol <string>", "Символ токена")
  .option("-u, --uri <string>", "URI метаданных", "https://example.com/token.json")
  .option("-d, --decimals <number>", "Количество decimals", "6")
  .option("-i, --initial-supply <string>", "Начальное количество токенов", "0")
  .option("--network <string>", "Сеть (devnet / localnet)", "devnet")
  .option("-k, --keypair <string>", "Путь к файлу приватного ключа")
  .action(async (options) => {
    try {
      const payer = getWallet(options.keypair);
      const conn = getConnection(options.network);
      const manager = new Token2022Manager(conn, payer);

      console.log(`Создание токена "${options.name}" (${options.symbol})...`);
      const res = await manager.createToken({
        name: options.name,
        symbol: options.symbol,
        uri: options.uri,
        decimals: parseInt(options.decimals),
        initialSupply: options.initialSupply,
      });

      console.log(`✅ Mint создан: ${res.mint.toBase58()}`);
      console.log(`   Tx: ${res.signature}`);
      if (res.initialAta) {
        console.log(`   Initial ATA: ${res.initialAta.toBase58()}`);
      }
    } catch (err: any) {
      console.error(`❌ Ошибка: ${err.message}`);
    }
  });

program
  .command("info <mint>")
  .description("Получить информацию о Mint и метаданных Token-2022")
  .option("--network <string>", "Сеть (devnet / localnet)", "devnet")
  .action(async (mintStr, options) => {
    try {
      const conn = getConnection(options.network);
      const dummyPayer = Keypair.generate();
      const manager = new Token2022Manager(conn, dummyPayer);
      const mint = new PublicKey(mintStr);

      const info = await manager.getMintInfo(mint);
      console.log("=== Mint Info ===");
      console.log(`Address:         ${info.address.toBase58()}`);
      console.log(`Decimals:        ${info.decimals}`);
      console.log(`Supply:          ${info.formattedSupply}`);
      console.log(`Mint Authority:  ${info.mintAuthority?.toBase58() || "None"}`);
      if (info.metadata) {
        console.log("\n=== Metadata Extension ===");
        console.log(`Name:            ${info.metadata.name}`);
        console.log(`Symbol:          ${info.metadata.symbol}`);
        console.log(`URI:             ${info.metadata.uri}`);
        console.log(`Update Auth:     ${info.metadata.updateAuthority?.toBase58() || "None"}`);
      }
    } catch (err: any) {
      console.error(`❌ Ошибка: ${err.message}`);
    }
  });

program
  .command("balance <ata>")
  .description("Получить баланс токен-аккаунта (ATA)")
  .option("--network <string>", "Сеть (devnet / localnet)", "devnet")
  .action(async (ataStr, options) => {
    try {
      const conn = getConnection(options.network);
      const dummyPayer = Keypair.generate();
      const manager = new Token2022Manager(conn, dummyPayer);
      const ata = new PublicKey(ataStr);

      const info = await manager.getAccountInfo(ata);
      console.log(`ATA:     ${info.address.toBase58()}`);
      console.log(`Owner:   ${info.owner.toBase58()}`);
      console.log(`Mint:    ${info.mint.toBase58()}`);
      console.log(`Balance: ${info.formattedAmount}`);
    } catch (err: any) {
      console.error(`❌ Ошибка: ${err.message}`);
    }
  });

program.parse(process.argv);
