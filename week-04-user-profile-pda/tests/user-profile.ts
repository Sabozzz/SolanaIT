import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Keypair, SystemProgram, PublicKey } from "@solana/web3.js";
import { expect } from "chai";
import * as idl from "../target/idl/user_profile.json";

describe("User Profile PDA Tests", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = new Program(idl as anchor.Idl, provider);
  const authority = provider.wallet as anchor.Wallet;

  // Атакующий пользователь (без прав на профиль authority)
  const attacker = Keypair.generate();

  // Вычисляем PDA для authority
  const [profilePda, expectedBump] = PublicKey.findProgramAddressSync(
    [Buffer.from("user-profile"), authority.publicKey.toBuffer()],
    program.programId
  );

  before(async () => {
    // Начисляем SOL атакующему пользователю для возможности отправки транзакций
    try {
      const sig = await provider.connection.requestAirdrop(
        attacker.publicKey,
        1 * anchor.web3.LAMPORTS_PER_SOL
      );
      await provider.connection.confirmTransaction(sig);
    } catch {
      // Игнорируем в средах без аирдропа
    }
  });

  it("1. Успешно создает профиль пользователя в PDA", async () => {
    const username = "alice_sol";
    const bio = "Solana & Rust Developer building on Anchor.";

    await program.methods
      .createProfile(username, bio)
      .accounts({
        userProfile: profilePda,
        authority: authority.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const profile = await (program.account as any).userProfile.fetch(profilePda);

    expect(profile.authority.toBase58()).to.equal(authority.publicKey.toBase58());
    expect(profile.username).to.equal(username);
    expect(profile.bio).to.equal(bio);
    expect(profile.bump).to.equal(expectedBump);
    expect(profile.createdAt.toNumber()).to.be.greaterThan(0);
    expect(profile.updatedAt.toNumber()).to.equal(profile.createdAt.toNumber());
  });

  it("2. Запрещает повторное создание уже существующего профиля (duplicate init)", async () => {
    try {
      await program.methods
        .createProfile("another_alice", "Another bio")
        .accounts({
          userProfile: profilePda,
          authority: authority.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      expect.fail("Ожидалась ошибка: аккаунт уже создан");
    } catch (err: any) {
      const msg = err.toString();
      expect(
        msg.includes("already in use") ||
        msg.includes("0x0") ||
        msg.includes("custom program error")
      ).to.be.true;
    }
  });

  it("3. Отклоняет создание профиля с пустым username (EmptyUsername)", async () => {
    const tempUser = Keypair.generate();
    const [tempPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("user-profile"), tempUser.publicKey.toBuffer()],
      program.programId
    );

    try {
      await program.methods
        .createProfile("   ", "Bio text")
        .accounts({
          userProfile: tempPda,
          authority: tempUser.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .signers([tempUser])
        .rpc();
      expect.fail("Ожидалась ошибка EmptyUsername");
    } catch (err: any) {
      const msg = err.toString();
      expect(msg.includes("EmptyUsername") || msg.includes("6000") || msg.includes("custom program error")).to.be.true;
    }
  });

  it("4. Отклоняет username длиннее 32 символов (UsernameTooLong)", async () => {
    const tempUser = Keypair.generate();
    const [tempPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("user-profile"), tempUser.publicKey.toBuffer()],
      program.programId
    );
    const longUsername = "a".repeat(33);

    try {
      await program.methods
        .createProfile(longUsername, "Bio text")
        .accounts({
          userProfile: tempPda,
          authority: tempUser.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .signers([tempUser])
        .rpc();
      expect.fail("Ожидалась ошибка UsernameTooLong");
    } catch (err: any) {
      const msg = err.toString();
      expect(msg.includes("UsernameTooLong") || msg.includes("6001") || msg.includes("custom program error")).to.be.true;
    }
  });

  it("5. Отклоняет bio длиннее 256 символов (BioTooLong)", async () => {
    const tempUser = Keypair.generate();
    const [tempPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("user-profile"), tempUser.publicKey.toBuffer()],
      program.programId
    );
    const longBio = "b".repeat(257);

    try {
      await program.methods
        .createProfile("valid_user", longBio)
        .accounts({
          userProfile: tempPda,
          authority: tempUser.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .signers([tempUser])
        .rpc();
      expect.fail("Ожидалась ошибка BioTooLong");
    } catch (err: any) {
      const msg = err.toString();
      expect(msg.includes("BioTooLong") || msg.includes("6002") || msg.includes("custom program error")).to.be.true;
    }
  });

  it("6. Успешно обновляет имя и описание профиля (update_profile)", async () => {
    const newUsername = "alice_crypto";
    const newBio = "Senior Solana Developer & Auditor.";

    await program.methods
      .updateProfile(newUsername, newBio)
      .accounts({
        userProfile: profilePda,
        authority: authority.publicKey,
      })
      .rpc();

    const profile = await (program.account as any).userProfile.fetch(profilePda);

    expect(profile.username).to.equal(newUsername);
    expect(profile.bio).to.equal(newBio);
    expect(profile.updatedAt.toNumber()).to.be.at.least(profile.createdAt.toNumber());
  });

  it("7. Запрещает неавторизованному пользователю изменять чужой профиль", async () => {
    try {
      await program.methods
        .updateProfile("hacked_name", "hacked_bio")
        .accounts({
          userProfile: profilePda,
          authority: attacker.publicKey,
        })
        .signers([attacker])
        .rpc();
      expect.fail("Ожидалась ошибка неавторизованного доступа");
    } catch (err: any) {
      const msg = err.toString();
      expect(
        msg.includes("Unauthorized") ||
        msg.includes("6003") ||
        msg.includes("seeds constraint") ||
        msg.includes("has_one") ||
        msg.includes("custom program error")
      ).to.be.true;
    }
  });

  it("8. Запрещает неавторизованному пользователю закрывать чужой профиль", async () => {
    try {
      await program.methods
        .deleteProfile()
        .accounts({
          userProfile: profilePda,
          authority: attacker.publicKey,
        })
        .signers([attacker])
        .rpc();
      expect.fail("Ожидалась ошибка неавторизованного удаления");
    } catch (err: any) {
      const msg = err.toString();
      expect(
        msg.includes("Unauthorized") ||
        msg.includes("6003") ||
        msg.includes("seeds constraint") ||
        msg.includes("has_one") ||
        msg.includes("custom program error")
      ).to.be.true;
    }
  });

  it("9. Успешно закрывает профиль владельцем (delete_profile) и возвращает аренду", async () => {
    const balanceBefore = await provider.connection.getBalance(authority.publicKey);

    await program.methods
      .deleteProfile()
      .accounts({
        userProfile: profilePda,
        authority: authority.publicKey,
      })
      .rpc();

    const balanceAfter = await provider.connection.getBalance(authority.publicKey);

    // Проверяем, что аккаунт больше не существует
    const profileInfo = await provider.connection.getAccountInfo(profilePda);
    expect(profileInfo).to.be.null;

    // Владельцу возвращены лампорты аренды (за вычетом комиссии за транзакцию)
    expect(balanceAfter).to.be.greaterThan(balanceBefore - 100_000);
  });
});
