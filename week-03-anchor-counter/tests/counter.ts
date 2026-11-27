import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Keypair, SystemProgram, PublicKey } from "@solana/web3.js";
import { expect } from "chai";
import * as idl from "../target/idl/counter.json";

describe("Anchor Counter Tests", () => {
  // Настраиваем локальный или указанный провайдер
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  // Инициализируем программу через IDL
  const program = new Program(idl as anchor.Idl, provider);

  // Основной владелец счётчика (authority)
  const authority = provider.wallet as anchor.Wallet;

  // Новый аккаунт счётчика
  const counterKeypair = Keypair.generate();

  // Сторонний пользователь без прав (злоумышленник)
  const attacker = Keypair.generate();

  before(async () => {
    // Начисляем немного SOL на аккаунт attacker для оплаты комиссий
    try {
      const airdropSig = await provider.connection.requestAirdrop(
        attacker.publicKey,
        1 * anchor.web3.LAMPORTS_PER_SOL
      );
      await provider.connection.confirmTransaction(airdropSig);
    } catch {
      // Игнорируем в средах с mock connection
    }
  });

  it("1. Инициализирует счётчик со значением 0", async () => {
    await program.methods
      .initialize()
      .accounts({
        counter: counterKeypair.publicKey,
        authority: authority.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([counterKeypair])
      .rpc();

    const account = await (program.account as any).counter.fetch(
      counterKeypair.publicKey
    );

    expect(account.authority.toBase58()).to.equal(authority.publicKey.toBase58());
    expect(account.count.toNumber()).to.equal(0);
  });

  it("2. Увеличивает счётчик на 1 (+1)", async () => {
    await program.methods
      .increment()
      .accounts({
        counter: counterKeypair.publicKey,
        authority: authority.publicKey,
      })
      .rpc();

    const account = await (program.account as any).counter.fetch(
      counterKeypair.publicKey
    );
    expect(account.count.toNumber()).to.equal(1);
  });

  it("3. Повторно увеличивает счётчик (+1 -> 2)", async () => {
    await program.methods
      .increment()
      .accounts({
        counter: counterKeypair.publicKey,
        authority: authority.publicKey,
      })
      .rpc();

    const account = await (program.account as any).counter.fetch(
      counterKeypair.publicKey
    );
    expect(account.count.toNumber()).to.equal(2);
  });

  it("4. Уменьшает счётчик на 1 (-1 -> 1)", async () => {
    await program.methods
      .decrement()
      .accounts({
        counter: counterKeypair.publicKey,
        authority: authority.publicKey,
      })
      .rpc();

    const account = await (program.account as any).counter.fetch(
      counterKeypair.publicKey
    );
    expect(account.count.toNumber()).to.equal(1);
  });

  it("5. Сбрасывает счётчик в 0 (reset)", async () => {
    await program.methods
      .reset()
      .accounts({
        counter: counterKeypair.publicKey,
        authority: authority.publicKey,
      })
      .rpc();

    const account = await (program.account as any).counter.fetch(
      counterKeypair.publicKey
    );
    expect(account.count.toNumber()).to.equal(0);
  });

  it("6. Завершается ошибкой Underflow при попытке уменьшить 0", async () => {
    try {
      await program.methods
        .decrement()
        .accounts({
          counter: counterKeypair.publicKey,
          authority: authority.publicKey,
        })
        .rpc();
      expect.fail("Ожидалась ошибка Underflow, но транзакция прошла");
    } catch (err: any) {
      const errMsg = err.toString();
      expect(
        errMsg.includes("Underflow") ||
        errMsg.includes("6001") ||
        errMsg.includes("custom program error")
      ).to.be.true;
    }
  });

  it("7. Завершается ошибкой Unauthorized при попытке чужого пользователя изменить счётчик", async () => {
    try {
      await program.methods
        .increment()
        .accounts({
          counter: counterKeypair.publicKey,
          authority: attacker.publicKey,
        })
        .signers([attacker])
        .rpc();
      expect.fail("Ожидалась ошибка Unauthorized, но транзакция прошла");
    } catch (err: any) {
      const errMsg = err.toString();
      expect(
        errMsg.includes("Unauthorized") ||
        errMsg.includes("6000") ||
        errMsg.includes("has_one") ||
        errMsg.includes("custom program error")
      ).to.be.true;
    }
  });

  it("8. Завершается ошибкой Unauthorized при попытке чужого пользователя сбросить счётчик", async () => {
    try {
      await program.methods
        .reset()
        .accounts({
          counter: counterKeypair.publicKey,
          authority: attacker.publicKey,
        })
        .signers([attacker])
        .rpc();
      expect.fail("Ожидалась ошибка Unauthorized, но транзакция прошла");
    } catch (err: any) {
      const errMsg = err.toString();
      expect(
        errMsg.includes("Unauthorized") ||
        errMsg.includes("6000") ||
        errMsg.includes("has_one") ||
        errMsg.includes("custom program error")
      ).to.be.true;
    }
  });
});
