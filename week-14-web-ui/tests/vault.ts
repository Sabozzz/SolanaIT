/**
 * Тесты для Simple Vault на devnet
 *
 * Сценарий:
 *   1. Admin создаёт vault с fee_wallet (initialize_vault)
 *   2. Пользователи A и B создают свои карточки (create_user_card)
 *   3. Повторное создание карточки A падает
 *   4. A вносит 100 токенов → 1% комиссия на fee_wallet, 99 в vault → 99 shares
 *   5. B вносит 50 токенов → 1% комиссия на fee_wallet, 49.5 в vault → 49.5 shares
 *   6. Минимальный депозит (< 1 токена), пауза депозитов (paused), депозит без карточки, депозит 0 — ошибки
 *   7. A возвращает 49 shares, B выводит всё → карточка B закрыта и рента возвращена
 *   8. A вызывает withdraw_all → все shares сожжены, карточка A закрыта
 *   9. close_user_card: закрытие пустой карточки и отказ при наличии shares
 *  10. Отдельный тест: трое пользователей вносят разные суммы, проверяются доли по shares
 */

import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { createMint, createAccount, mintTo, getAccount, transfer } from "@solana/spl-token";
import {
  Connection,
  Keypair,
  PublicKey,
  LAMPORTS_PER_SOL,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import { assert } from "chai";
import { SimpleVault } from "../target/types/simple_vault";

// Переводим SOL от admin → pubkey (обходит rate limit devnet airdrop)
async function fundFromAdmin(
  provider: anchor.AnchorProvider,
  admin: Keypair,
  pubkey: PublicKey,
  lamports = 0.05 * LAMPORTS_PER_SOL
) {
  const tx = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: pubkey, lamports })
  );
  await provider.sendAndConfirm(tx, [admin]);
}

describe("simple_vault", () => {
  const env = anchor.AnchorProvider.env();
  const provider = new anchor.AnchorProvider(new Connection(env.connection.rpcEndpoint, "confirmed"), env.wallet, {
    commitment: "confirmed",
    preflightCommitment: "confirmed",
  });
  anchor.setProvider(provider);

  const program = anchor.workspace.SimpleVault as Program<SimpleVault>;
  const admin = (provider.wallet as anchor.Wallet).payer;
  const userA = Keypair.generate();
  const userB = Keypair.generate();
  const userC = Keypair.generate(); // без карточки (позже создаст пустую карточку для теста close_user_card)
  const feeOwner = Keypair.generate();

  let tokenMint: PublicKey;
  let feeWallet: PublicKey;
  let vaultStatePDA: PublicKey;
  let vaultTokenAccountPDA: PublicKey;
  let shareMintPDA: PublicKey;

  const tokenAcc: Record<string, PublicKey> = {};
  const shareAcc: Record<string, PublicKey> = {};
  const UNIT = 1_000_000; // decimals = 6

  const cardPda = (user: PublicKey, vault = vaultStatePDA) =>
    PublicKey.findProgramAddressSync(
      [Buffer.from("user_card"), vault.toBuffer(), user.toBuffer()],
      program.programId
    )[0];

  const deposit = (user: Keypair, amount: number) =>
    program.methods
      .deposit(new anchor.BN(amount))
      .accounts({
        vaultState: vaultStatePDA,
        userCard: cardPda(user.publicKey),
        vaultTokenAccount: vaultTokenAccountPDA,
        feeWallet,
        shareMint: shareMintPDA,
        userTokenAccount: tokenAcc[user.publicKey.toBase58()],
        userShareAccount: shareAcc[user.publicKey.toBase58()],
        user: user.publicKey,
      } as any)
      .signers([user])
      .rpc();

  const withdraw = (user: Keypair, sharesAmount: number) =>
    program.methods
      .withdraw(new anchor.BN(sharesAmount))
      .accounts({
        vaultState: vaultStatePDA,
        userCard: cardPda(user.publicKey),
        vaultTokenAccount: vaultTokenAccountPDA,
        shareMint: shareMintPDA,
        userTokenAccount: tokenAcc[user.publicKey.toBase58()],
        userShareAccount: shareAcc[user.publicKey.toBase58()],
        user: user.publicKey,
      } as any)
      .signers([user])
      .rpc();

  const withdrawAll = (user: Keypair) =>
    program.methods
      .withdrawAll()
      .accounts({
        vaultState: vaultStatePDA,
        userCard: cardPda(user.publicKey),
        vaultTokenAccount: vaultTokenAccountPDA,
        shareMint: shareMintPDA,
        userTokenAccount: tokenAcc[user.publicKey.toBase58()],
        userShareAccount: shareAcc[user.publicKey.toBase58()],
        user: user.publicKey,
      } as any)
      .signers([user])
      .rpc();

  const mustFail = async (fn: () => Promise<string>, msg: string, expectedCode?: string) => {
    let failed = false;
    try {
      await fn();
    } catch (e: any) {
      failed = true;
      if (expectedCode) {
        const text = `${e?.error?.errorCode?.code ?? ""} ${e?.message ?? ""} ${(e?.logs ?? []).join(" ")}`;
        assert.include(text, expectedCode, msg);
      }
    }
    assert.isTrue(failed, msg);
  };

  before(async () => {
    await fundFromAdmin(provider, admin, userA.publicKey);
    await fundFromAdmin(provider, admin, userB.publicKey);
    await fundFromAdmin(provider, admin, userC.publicKey);

    tokenMint = await createMint(provider.connection, admin, admin.publicKey, null, 6);
    feeWallet = await createAccount(provider.connection, admin, tokenMint, feeOwner.publicKey);

    [vaultStatePDA] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), tokenMint.toBuffer()],
      program.programId
    );
    [vaultTokenAccountPDA] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault_tokens"), tokenMint.toBuffer()],
      program.programId
    );
    [shareMintPDA] = PublicKey.findProgramAddressSync(
      [Buffer.from("share_mint"), tokenMint.toBuffer()],
      program.programId
    );
  });

  it("initialize_vault: vault создан с fee_wallet и min_deposit", async () => {
    await program.methods
      .initializeVault()
      .accounts({
        vaultState: vaultStatePDA,
        vaultTokenAccount: vaultTokenAccountPDA,
        shareMint: shareMintPDA,
        tokenMint,
        feeWallet,
        admin: admin.publicKey,
      } as any)
      .rpc();

    const vault = await program.account.vaultState.fetch(vaultStatePDA);
    assert.equal(vault.admin.toBase58(), admin.publicKey.toBase58());
    assert.equal(vault.tokenMint.toBase58(), tokenMint.toBase58());
    assert.equal(vault.shareMint.toBase58(), shareMintPDA.toBase58());
    assert.equal(vault.feeWallet.toBase58(), feeWallet.toBase58());
    assert.equal(vault.minDeposit.toNumber(), 1 * UNIT);
    assert.isFalse(vault.paused);
    assert.equal(vault.totalFeesA.toNumber(), 0);
    assert.equal(vault.totalFeesB.toNumber(), 0);
  });

  it("create_user_card: у каждого пользователя своя карточка", async () => {
    for (const user of [userA, userB]) {
      const userCard = cardPda(user.publicKey);
      await program.methods
        .createUserCard()
        .accounts({ vaultState: vaultStatePDA, userCard, user: user.publicKey } as any)
        .signers([user])
        .rpc();

      const card = await program.account.userCard.fetch(userCard);
      assert.equal(card.owner.toBase58(), user.publicKey.toBase58());
      assert.equal(card.vault.toBase58(), vaultStatePDA.toBase58());
    }
    assert.notEqual(cardPda(userA.publicKey).toBase58(), cardPda(userB.publicKey).toBase58());
  });

  it("create_user_card: вторая карточка для того же пользователя — ошибка", async () => {
    await mustFail(
      () =>
        program.methods
          .createUserCard()
          .accounts({
            vaultState: vaultStatePDA,
            userCard: cardPda(userA.publicKey),
            user: userA.publicKey,
          } as any)
          .signers([userA])
          .rpc(),
      "повторная карточка должна быть отклонена"
    );
  });

  it("deposit: A вносит 100 токенов → 1% на fee_wallet, 99 в vault → 99 shares", async () => {
    for (const user of [userA, userB, userC]) {
      const key = user.publicKey.toBase58();
      tokenAcc[key] = await createAccount(provider.connection, admin, tokenMint, user.publicKey);
      shareAcc[key] = await createAccount(provider.connection, admin, shareMintPDA, user.publicKey);
      await mintTo(provider.connection, admin, tokenMint, tokenAcc[key], admin, 1000 * UNIT);
    }

    await deposit(userA, 100 * UNIT);

    const shares = await getAccount(provider.connection, shareAcc[userA.publicKey.toBase58()]);
    assert.equal(shares.amount, BigInt(99 * UNIT));

    const feeAcc = await getAccount(provider.connection, feeWallet);
    assert.equal(feeAcc.amount, BigInt(1 * UNIT));

    const card = await program.account.userCard.fetch(cardPda(userA.publicKey));
    assert.equal(card.deposited.toNumber(), 99 * UNIT);
    assert.equal(card.shares.toNumber(), 99 * UNIT);
  });

  it("deposit: B вносит 50 токенов → 0.5 комиссия, 49.5 в vault → 49.5 shares", async () => {
    await deposit(userB, 50 * UNIT);

    const shares = await getAccount(provider.connection, shareAcc[userB.publicKey.toBase58()]);
    assert.equal(shares.amount, BigInt(49.5 * UNIT));

    const feeAcc = await getAccount(provider.connection, feeWallet);
    assert.equal(feeAcc.amount, BigInt(1.5 * UNIT));

    const vault = await program.account.vaultState.fetch(vaultStatePDA);
    assert.equal(vault.totalTokens.toNumber(), 148.5 * UNIT);
    assert.equal(vault.totalShares.toNumber(), 148.5 * UNIT);

    const vaultTokens = await getAccount(provider.connection, vaultTokenAccountPDA);
    assert.equal(vaultTokens.amount, BigInt(148.5 * UNIT));
  });

  it("deposit: без карточки — ошибка", async () => {
    await mustFail(() => deposit(userC, 10 * UNIT), "депозит без карточки должен быть отклонён");
  });

  it("deposit: сумма 0 — ошибка ZeroAmount", async () => {
    await mustFail(() => deposit(userA, 0), "нулевой депозит должен быть отклонён", "ZeroAmount");
  });

  it("deposit: меньше минимального (0.5 токена) — ошибка DepositTooSmall", async () => {
    await mustFail(
      () => deposit(userA, 0.5 * UNIT),
      "депозит ниже минимума должен быть отклонён",
      "DepositTooSmall"
    );
  });

  it("set_paused: только админ; при paused = true депозиты запрещены, а вывод работает", async () => {
    await mustFail(
      () =>
        program.methods
          .setPaused(true)
          .accounts({ vaultState: vaultStatePDA, admin: userA.publicKey } as any)
          .signers([userA])
          .rpc(),
      "не админ не может поставить паузу",
      "Unauthorized"
    );

    await program.methods
      .setPaused(true)
      .accounts({ vaultState: vaultStatePDA, admin: admin.publicKey } as any)
      .rpc();

    assert.isTrue((await program.account.vaultState.fetch(vaultStatePDA)).paused);
    await mustFail(() => deposit(userA, 10 * UNIT), "депозит на паузе должен падать", "VaultPaused");

    // Вывод при paused = true остаётся доступным
    await withdraw(userA, 49 * UNIT);

    await program.methods
      .setPaused(false)
      .accounts({ vaultState: vaultStatePDA, admin: admin.publicKey } as any)
      .rpc();
    assert.isFalse((await program.account.vaultState.fetch(vaultStatePDA)).paused);

    // После частичного вывода A у него осталось 50 shares
    const shares = await getAccount(provider.connection, shareAcc[userA.publicKey.toBase58()]);
    assert.equal(shares.amount, BigInt(50 * UNIT));
    const card = await program.account.userCard.fetch(cardPda(userA.publicKey));
    assert.equal(card.shares.toNumber(), 50 * UNIT);
    assert.isNotNull(card);
  });

  it("withdraw: B выводит всё → shares сожжены, карточка закрыта и рента возвращена", async () => {
    const solBefore = await provider.connection.getBalance(userB.publicKey);
    await withdraw(userB, 49.5 * UNIT);

    const tokens = await getAccount(provider.connection, tokenAcc[userB.publicKey.toBase58()]);
    assert.equal(tokens.amount, BigInt(999.5 * UNIT)); // 1000 - 0.5% комиссия от 50
    const shares = await getAccount(provider.connection, shareAcc[userB.publicKey.toBase58()]);
    assert.equal(shares.amount, BigInt(0));

    // Карточка закрыта, рента вернулась пользователю B
    const closedCard = await program.account.userCard.fetchNullable(cardPda(userB.publicKey));
    assert.isNull(closedCard);
    const solAfter = await provider.connection.getBalance(userB.publicKey);
    assert.isTrue(solAfter > solBefore, "рента карточки должна вернуться пользователю");

    const vault = await program.account.vaultState.fetch(vaultStatePDA);
    assert.equal(vault.totalTokens.toNumber(), 50 * UNIT);
    assert.equal(vault.totalShares.toNumber(), 50 * UNIT);
  });

  it("withdraw: сумма 0 — ошибка", async () => {
    await mustFail(() => withdraw(userA, 0), "нулевой вывод должен быть отклонён", "ZeroAmount");
  });

  it("withdraw: больше своих shares — ошибка", async () => {
    await mustFail(() => withdraw(userA, 51 * UNIT), "нельзя вывести больше своих shares");
  });

  it("withdraw: без карточки — ошибка", async () => {
    await mustFail(() => withdraw(userC, 1 * UNIT), "вывод без карточки должен быть отклонён");
  });

  it("close_user_card: нельзя закрыть карточку с shares, можно закрыть пустую карточку", async () => {
    await mustFail(
      () =>
        program.methods
          .closeUserCard()
          .accounts({
            vaultState: vaultStatePDA,
            userCard: cardPda(userA.publicKey),
            user: userA.publicKey,
          } as any)
          .signers([userA])
          .rpc(),
      "карточка с shares не должна закрываться",
      "SharesRemaining"
    );

    // userC создаёт пустую карточку и закрывает её с возвратом ренты
    await program.methods
      .createUserCard()
      .accounts({
        vaultState: vaultStatePDA,
        userCard: cardPda(userC.publicKey),
        user: userC.publicKey,
      } as any)
      .signers([userC])
      .rpc();

    const solBefore = await provider.connection.getBalance(userC.publicKey);
    await program.methods
      .closeUserCard()
      .accounts({
        vaultState: vaultStatePDA,
        userCard: cardPda(userC.publicKey),
        user: userC.publicKey,
      } as any)
      .signers([userC])
      .rpc();

    assert.isNull(await program.account.userCard.fetchNullable(cardPda(userC.publicKey)));
    assert.isTrue((await provider.connection.getBalance(userC.publicKey)) > solBefore);
  });

  it("withdraw_all: A выводит все оставшиеся shares одним вызовом и карточка закрывается", async () => {
    const tokensBefore = (await getAccount(provider.connection, tokenAcc[userA.publicKey.toBase58()])).amount;
    const solBefore = await provider.connection.getBalance(userA.publicKey);

    await withdrawAll(userA);

    const tokensAfter = (await getAccount(provider.connection, tokenAcc[userA.publicKey.toBase58()])).amount;
    assert.equal(tokensAfter - tokensBefore, BigInt(50 * UNIT));
    assert.equal((await getAccount(provider.connection, shareAcc[userA.publicKey.toBase58()])).amount, BigInt(0));
    assert.isNull(await program.account.userCard.fetchNullable(cardPda(userA.publicKey)));
    assert.isTrue((await provider.connection.getBalance(userA.publicKey)) > solBefore);

    // Повторный withdraw_all при 0 shares (даже с новой карточкой) должен падать с ZeroAmount
    await program.methods
      .createUserCard()
      .accounts({ vaultState: vaultStatePDA, userCard: cardPda(userA.publicKey), user: userA.publicKey } as any)
      .signers([userA])
      .rpc();
    await mustFail(() => withdrawAll(userA), "withdraw_all с 0 shares должен падать", "ZeroAmount");
  });

  describe("трое пользователей вносят разные суммы — проверка долей по shares", () => {
    const u1 = Keypair.generate();
    const u2 = Keypair.generate();
    const u3 = Keypair.generate();
    let mint3: PublicKey;
    let vault3: PublicKey;
    let vaultTokens3: PublicKey;
    let shareMint3: PublicKey;
    let feeWallet3: PublicKey;
    const uTokenAcc: Record<string, PublicKey> = {};
    const uShareAcc: Record<string, PublicKey> = {};

    before(async () => {
      for (const u of [u1, u2, u3]) {
        await fundFromAdmin(provider, admin, u.publicKey);
      }
      mint3 = await createMint(provider.connection, admin, admin.publicKey, null, 6);
      feeWallet3 = await createAccount(provider.connection, admin, mint3, feeOwner.publicKey);
      [vault3] = PublicKey.findProgramAddressSync([Buffer.from("vault"), mint3.toBuffer()], program.programId);
      [vaultTokens3] = PublicKey.findProgramAddressSync(
        [Buffer.from("vault_tokens"), mint3.toBuffer()],
        program.programId
      );
      [shareMint3] = PublicKey.findProgramAddressSync([Buffer.from("share_mint"), mint3.toBuffer()], program.programId);

      await program.methods
        .initializeVault()
        .accounts({
          vaultState: vault3,
          vaultTokenAccount: vaultTokens3,
          shareMint: shareMint3,
          tokenMint: mint3,
          feeWallet: feeWallet3,
          admin: admin.publicKey,
        } as any)
        .rpc();

      for (const [u, initial] of [
        [u1, 100 * UNIT],
        [u2, 300 * UNIT],
        [u3, 600 * UNIT],
      ] as const) {
        const k = u.publicKey.toBase58();
        uTokenAcc[k] = await createAccount(provider.connection, admin, mint3, u.publicKey);
        uShareAcc[k] = await createAccount(provider.connection, admin, shareMint3, u.publicKey);
        await mintTo(provider.connection, admin, mint3, uTokenAcc[k], admin, initial);
        await program.methods
          .createUserCard()
          .accounts({ vaultState: vault3, userCard: cardPda(u.publicKey, vault3), user: u.publicKey } as any)
          .signers([u])
          .rpc();
      }
    });

    it("доли 10% / 30% / 60% сохраняются и при выводе после прибыли делятся пропорционально", async () => {
      const amounts = [
        [u1, 100 * UNIT],
        [u2, 300 * UNIT],
        [u3, 600 * UNIT],
      ] as const;

      for (const [u, amt] of amounts) {
        const k = u.publicKey.toBase58();
        await program.methods
          .deposit(new anchor.BN(amt))
          .accounts({
            vaultState: vault3,
            userCard: cardPda(u.publicKey, vault3),
            vaultTokenAccount: vaultTokens3,
            feeWallet: feeWallet3,
            shareMint: shareMint3,
            userTokenAccount: uTokenAcc[k],
            userShareAccount: uShareAcc[k],
            user: u.publicKey,
          } as any)
          .signers([u])
          .rpc();
      }

      const s1 = (await getAccount(provider.connection, uShareAcc[u1.publicKey.toBase58()])).amount;
      const s2 = (await getAccount(provider.connection, uShareAcc[u2.publicKey.toBase58()])).amount;
      const s3 = (await getAccount(provider.connection, uShareAcc[u3.publicKey.toBase58()])).amount;

      assert.equal(s1, BigInt(99 * UNIT));
      assert.equal(s2, BigInt(297 * UNIT));
      assert.equal(s3, BigInt(594 * UNIT));

      const state = await program.account.vaultState.fetch(vault3);
      assert.equal(state.totalShares.toNumber(), 990 * UNIT);
      assert.equal(state.totalTokens.toNumber(), 990 * UNIT);
      assert.equal((await getAccount(provider.connection, feeWallet3)).amount, BigInt(10 * UNIT));

      // Проверяем точные пропорции: s1 = 10%, s2 = 30%, s3 = 60%
      assert.equal(s1 * BigInt(10), BigInt(state.totalShares.toString()));
      assert.equal(s2 * BigInt(10), BigInt(state.totalShares.toString()) * BigInt(3));
      assert.equal(s3 * BigInt(10), BigInt(state.totalShares.toString()) * BigInt(6));

      // Имитируем удвоение токенов в vault (например, после sync_vault с прибылью +990 токенов)
      const adminAta = await createAccount(provider.connection, admin, mint3, admin.publicKey);
      await mintTo(provider.connection, admin, mint3, adminAta, admin, 990 * UNIT);
      await transfer(provider.connection, admin, adminAta, vaultTokens3, admin, 990 * UNIT);
      const pairMint = await createMint(provider.connection, admin, admin.publicKey, null, 6);
      const [vaultTokensB3] = PublicKey.findProgramAddressSync(
        [Buffer.from("vault_tokens_b"), mint3.toBuffer()],
        program.programId
      );
      await program.methods
        .addPairToken()
        .accounts({
          vaultState: vault3,
          tokenMintB: pairMint,
          vaultTokenAccountB: vaultTokensB3,
          admin: admin.publicKey,
        } as any)
        .rpc();
      await program.methods
        .syncVault()
        .accounts({
          admin: admin.publicKey,
          vaultState: vault3,
          vaultTokenAccount: vaultTokens3,
          vaultTokenAccountB: vaultTokensB3,
        } as any)
        .rpc();

      // Каждый выводит всё и получает ровно x2 от своего чистого вклада
      for (const [u, expectedOut] of [
        [u1, BigInt(198 * UNIT)],
        [u2, BigInt(594 * UNIT)],
        [u3, BigInt(1188 * UNIT)],
      ] as const) {
        const k = u.publicKey.toBase58();
        await program.methods
          .withdrawAll()
          .accounts({
            vaultState: vault3,
            userCard: cardPda(u.publicKey, vault3),
            vaultTokenAccount: vaultTokens3,
            shareMint: shareMint3,
            userTokenAccount: uTokenAcc[k],
            userShareAccount: uShareAcc[k],
            user: u.publicKey,
          } as any)
          .signers([u])
          .rpc();
        assert.equal((await getAccount(provider.connection, uTokenAcc[k])).amount, expectedOut);
      }
    });
  });
});
