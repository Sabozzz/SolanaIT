import * as anchor from "@coral-xyz/anchor";
import { Program, AnchorProvider, Wallet } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import BN from "bn.js";
import * as idl from "../../target/idl/counter.json";

export interface CounterAccountData {
  authority: PublicKey;
  count: BN;
}

/**
 * Клиентский SDK для работы с Anchor Counter программой.
 */
export class AnchorCounterClient {
  public readonly program: Program;
  public readonly provider: AnchorProvider;

  constructor(
    connection: Connection,
    walletKeypair: Keypair,
    programId?: PublicKey
  ) {
    const wallet = new Wallet(walletKeypair);
    this.provider = new AnchorProvider(connection, wallet, {
      commitment: "confirmed",
    });

    const parsedIdl = idl as anchor.Idl;
    if (programId) {
      parsedIdl.address = programId.toBase58();
    }

    this.program = new Program(parsedIdl, this.provider);
  }

  /**
   * Инициализирует новый аккаунт счётчика.
   */
  async initialize(counterKeypair: Keypair): Promise<string> {
    const tx = await this.program.methods
      .initialize()
      .accounts({
        counter: counterKeypair.publicKey,
        authority: this.provider.wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([counterKeypair])
      .rpc();

    return tx;
  }

  /**
   * Увеличивает счётчик на 1 (+1).
   */
  async increment(counterPubkey: PublicKey): Promise<string> {
    const tx = await this.program.methods
      .increment()
      .accounts({
        counter: counterPubkey,
        authority: this.provider.wallet.publicKey,
      })
      .rpc();

    return tx;
  }

  /**
   * Уменьшает счётчик на 1 (-1) с проверкой на неотрицательность.
   */
  async decrement(counterPubkey: PublicKey): Promise<string> {
    const tx = await this.program.methods
      .decrement()
      .accounts({
        counter: counterPubkey,
        authority: this.provider.wallet.publicKey,
      })
      .rpc();

    return tx;
  }

  /**
   * Сбрасывает значение счётчика в 0.
   */
  async reset(counterPubkey: PublicKey): Promise<string> {
    const tx = await this.program.methods
      .reset()
      .accounts({
        counter: counterPubkey,
        authority: this.provider.wallet.publicKey,
      })
      .rpc();

    return tx;
  }

  /**
   * Считывает текущее состояние счётчика из блокчейна.
   */
  async getCounter(counterPubkey: PublicKey): Promise<CounterAccountData> {
    const account = await (this.program.account as any).counter.fetch(
      counterPubkey
    );

    return {
      authority: account.authority,
      count: account.count,
    };
  }
}
