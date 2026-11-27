// =============================================================================
// counter.ts — Клиентский SDK для взаимодействия с программой Counter
// =============================================================================
//
// Этот файл предоставляет класс CounterClient, который оборачивает
// низкоуровневые вызовы @solana/web3.js в удобный API.
//
// Основные операции:
//   1. createCounterAccount() — создаёт аккаунт для хранения данных
//   2. initialize()           — отправляет инструкцию Initialize
//   3. increment(amount)      — отправляет инструкцию Increment
//   4. reset()                — отправляет инструкцию Reset
//   5. getCounter()           — читает текущее состояние счётчика

import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import * as borsh from "borsh";

// ─── Borsh-схемы ─────────────────────────────────────────────────────────────

/**
 * Размер данных Counter-аккаунта (в байтах).
 * Должен совпадать с Counter::SIZE в Rust:
 *   1 (bool) + 32 (Pubkey) + 8 (u64) = 41
 */
const COUNTER_SIZE = 41;

/**
 * Теги вариантов enum CounterInstruction (совпадают с Borsh-сериализацией в Rust).
 */
enum InstructionTag {
  Initialize = 0,
  Increment = 1,
  Reset = 2,
}

/**
 * Состояние счётчика, прочитанное из аккаунта.
 */
export interface CounterState {
  isInitialized: boolean;
  authority: PublicKey;
  count: bigint;
}

// ─── Сериализация инструкций ─────────────────────────────────────────────────

/**
 * Сериализует инструкцию Initialize в байты Borsh.
 * Формат: [0] — один байт, тег варианта.
 */
function serializeInitialize(): Buffer {
  return Buffer.from([InstructionTag.Initialize]);
}

/**
 * Сериализует инструкцию Increment в байты Borsh.
 * Формат: [1, ...amount_le] — тег + u64 little-endian.
 */
function serializeIncrement(amount: bigint): Buffer {
  const buf = Buffer.alloc(9);
  buf.writeUInt8(InstructionTag.Increment, 0);
  buf.writeBigUInt64LE(amount, 1);
  return buf;
}

/**
 * Сериализует инструкцию Reset в байты Borsh.
 * Формат: [2] — один байт, тег варианта.
 */
function serializeReset(): Buffer {
  return Buffer.from([InstructionTag.Reset]);
}

// ─── Десериализация состояния ─────────────────────────────────────────────────

/**
 * Десериализует данные аккаунта в CounterState.
 *
 * Формат данных (Borsh, little-endian):
 *   Байт 0:     is_initialized (bool, 0 или 1)
 *   Байты 1-32: authority (Pubkey, 32 байта)
 *   Байты 33-40: count (u64, 8 байт, little-endian)
 */
function deserializeCounter(data: Buffer): CounterState {
  if (data.length < COUNTER_SIZE) {
    throw new Error(
      `Данные аккаунта слишком короткие: ${data.length} < ${COUNTER_SIZE}`
    );
  }

  const isInitialized = data.readUInt8(0) === 1;
  const authority = new PublicKey(data.subarray(1, 33));
  const count = data.readBigUInt64LE(33);

  return { isInitialized, authority, count };
}

// ─── Класс-клиент ────────────────────────────────────────────────────────────

/**
 * Клиент для взаимодействия с программой Counter.
 *
 * Пример использования:
 * ```typescript
 * const client = new CounterClient(connection, programId);
 * const counter = Keypair.generate();
 * await client.createCounterAccount(payer, counter);
 * await client.initialize(payer, counter.publicKey);
 * await client.increment(payer, counter.publicKey, 5n);
 * const state = await client.getCounter(counter.publicKey);
 * console.log(state.count); // 5n
 * ```
 */
export class CounterClient {
  constructor(
    private connection: Connection,
    private programId: PublicKey
  ) {}

  /**
   * Создаёт аккаунт для хранения данных счётчика.
   *
   * Аккаунт создаётся через System Program с owner = programId.
   * Размер аллокации = COUNTER_SIZE (41 байт).
   * Баланс = rent-exempt minimum.
   */
  async createCounterAccount(
    payer: Keypair,
    counterKeypair: Keypair
  ): Promise<string> {
    const lamports =
      await this.connection.getMinimumBalanceForRentExemption(COUNTER_SIZE);

    const createAccountIx = SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: counterKeypair.publicKey,
      lamports,
      space: COUNTER_SIZE,
      programId: this.programId,
    });

    const tx = new Transaction().add(createAccountIx);
    const sig = await sendAndConfirmTransaction(this.connection, tx, [
      payer,
      counterKeypair,
    ]);

    console.log(`✅ Аккаунт создан: ${counterKeypair.publicKey.toBase58()}`);
    console.log(`   Транзакция: ${sig}`);
    return sig;
  }

  /**
   * Инициализирует счётчик (count = 0, authority = payer).
   */
  async initialize(
    payer: Keypair,
    counterPubkey: PublicKey
  ): Promise<string> {
    const ix = new TransactionInstruction({
      keys: [
        { pubkey: counterPubkey, isSigner: false, isWritable: true },
        { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      ],
      programId: this.programId,
      data: serializeInitialize(),
    });

    const tx = new Transaction().add(ix);
    const sig = await sendAndConfirmTransaction(this.connection, tx, [payer]);

    console.log(`✅ Счётчик инициализирован`);
    console.log(`   Транзакция: ${sig}`);
    return sig;
  }

  /**
   * Увеличивает счётчик на amount.
   */
  async increment(
    payer: Keypair,
    counterPubkey: PublicKey,
    amount: bigint
  ): Promise<string> {
    const ix = new TransactionInstruction({
      keys: [
        { pubkey: counterPubkey, isSigner: false, isWritable: true },
        { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      ],
      programId: this.programId,
      data: serializeIncrement(amount),
    });

    const tx = new Transaction().add(ix);
    const sig = await sendAndConfirmTransaction(this.connection, tx, [payer]);

    console.log(`✅ Счётчик увеличен на ${amount}`);
    console.log(`   Транзакция: ${sig}`);
    return sig;
  }

  /**
   * Сбрасывает счётчик в 0.
   */
  async reset(
    payer: Keypair,
    counterPubkey: PublicKey
  ): Promise<string> {
    const ix = new TransactionInstruction({
      keys: [
        { pubkey: counterPubkey, isSigner: false, isWritable: true },
        { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      ],
      programId: this.programId,
      data: serializeReset(),
    });

    const tx = new Transaction().add(ix);
    const sig = await sendAndConfirmTransaction(this.connection, tx, [payer]);

    console.log(`✅ Счётчик сброшен`);
    console.log(`   Транзакция: ${sig}`);
    return sig;
  }

  /**
   * Читает текущее состояние счётчика из блокчейна.
   */
  async getCounter(counterPubkey: PublicKey): Promise<CounterState> {
    const accountInfo = await this.connection.getAccountInfo(counterPubkey);
    if (!accountInfo) {
      throw new Error(`Аккаунт не найден: ${counterPubkey.toBase58()}`);
    }
    return deserializeCounter(Buffer.from(accountInfo.data));
  }
}
