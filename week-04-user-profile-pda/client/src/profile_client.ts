import * as anchor from "@coral-xyz/anchor";
import { Program, AnchorProvider, Wallet } from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
} from "@solana/web3.js";
import BN from "bn.js";
import * as idl from "../../target/idl/user_profile.json";

export interface UserProfileData {
  authority: PublicKey;
  username: string;
  bio: string;
  createdAt: BN;
  updatedAt: BN;
  bump: number;
}

/**
 * Клиентский SDK для взаимодействия с Anchor-программой User Profile.
 */
export class UserProfileClient {
  public readonly program: Program;
  public readonly provider: AnchorProvider;
  public readonly programId: PublicKey;

  public static readonly SEED_PREFIX = "user-profile";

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
      this.programId = programId;
    } else {
      this.programId = new PublicKey(parsedIdl.address);
    }

    this.program = new Program(parsedIdl, this.provider);
  }

  /**
   * Вычисляет детерминированный PDA адрес профиля для указанного пользователя.
   *
   * @param authority Публичный ключ пользователя
   * @param programId Публичный ключ программы
   * @returns Кортеж [PDA PublicKey, canonical bump]
   */
  public static getProfilePda(
    authority: PublicKey,
    programId: PublicKey
  ): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from(UserProfileClient.SEED_PREFIX), authority.toBuffer()],
      programId
    );
  }

  /**
   * Возвращает PDA текущего владельца кошелька.
   */
  public getMyProfilePda(): [PublicKey, number] {
    return UserProfileClient.getProfilePda(
      this.provider.wallet.publicKey,
      this.programId
    );
  }

  /**
   * Создает новый on-chain профиль в PDA аккаунте.
   */
  async createProfile(
    username: string,
    bio: string
  ): Promise<{ tx: string; pda: PublicKey; bump: number }> {
    const [pda, bump] = this.getMyProfilePda();

    const tx = await this.program.methods
      .createProfile(username, bio)
      .accounts({
        userProfile: pda,
        authority: this.provider.wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    return { tx, pda, bump };
  }

  /**
   * Обновляет имя пользователя и описание (bio) в существующем профиле.
   */
  async updateProfile(newUsername: string, newBio: string): Promise<string> {
    const [pda] = this.getMyProfilePda();

    const tx = await this.program.methods
      .updateProfile(newUsername, newBio)
      .accounts({
        userProfile: pda,
        authority: this.provider.wallet.publicKey,
      })
      .rpc();

    return tx;
  }

  /**
   * Закрывает аккаунт профиля и возвращает всю арендную плату (SOL) владельцу.
   */
  async deleteProfile(): Promise<string> {
    const [pda] = this.getMyProfilePda();

    const tx = await this.program.methods
      .deleteProfile()
      .accounts({
        userProfile: pda,
        authority: this.provider.wallet.publicKey,
      })
      .rpc();

    return tx;
  }

  /**
   * Считывает данные профиля пользователя из блокчейна.
   *
   * @param authority Публичный ключ пользователя (по умолчанию текущий кошелек)
   * @returns Данные профиля или null, если аккаунт не найден
   */
  async getProfile(authority?: PublicKey): Promise<UserProfileData | null> {
    const targetAuthority = authority || this.provider.wallet.publicKey;
    const [pda] = UserProfileClient.getProfilePda(targetAuthority, this.programId);

    try {
      const account = await (this.program.account as any).userProfile.fetch(pda);
      return {
        authority: account.authority,
        username: account.username,
        bio: account.bio,
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
        bump: account.bump,
      };
    } catch {
      return null;
    }
  }
}
