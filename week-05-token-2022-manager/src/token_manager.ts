import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
  ConfirmOptions,
} from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  ExtensionType,
  getMintLen,
  TYPE_SIZE,
  LENGTH_SIZE,
  createInitializeMintInstruction,
  createInitializeMetadataPointerInstruction,
  getOrCreateAssociatedTokenAccount,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  mintTo,
  transferChecked,
  getMint,
  getAccount,
  getTokenMetadata,
} from "@solana/spl-token";
import {
  createInitializeInstruction,
  pack,
  TokenMetadata,
} from "@solana/spl-token-metadata";
import {
  CreateTokenOptions,
  MintInfo,
  TokenAccountInfo,
  TokenMetadataInfo,
} from "./types";
import { formatTokenAmount, parseTokenAmount } from "./decimal_utils";

/**
 * Класс Token2022Manager для управления токенами стандарта Token-2022 (Token Extensions).
 */
export class Token2022Manager {
  constructor(
    public readonly connection: Connection,
    public readonly payer: Keypair,
    public readonly confirmOptions: ConfirmOptions = { commitment: "confirmed" }
  ) {}

  /**
   * Создает новый токен Token-2022 со встроенным расширением Token Metadata Extension
   * и опционально выпускает первоначальное количество токенов.
   */
  async createToken(
    options: CreateTokenOptions,
    customMintKeypair?: Keypair
  ): Promise<{
    mint: PublicKey;
    signature: string;
    metadata: TokenMetadataInfo;
    initialAta?: PublicKey;
  }> {
    const mintKeypair = customMintKeypair || Keypair.generate();
    const mintPubkey = mintKeypair.publicKey;
    const updateAuthority = options.updateAuthority || this.payer.publicKey;

    // 1. Формируем структуру метаданных
    const metadata: TokenMetadata = {
      updateAuthority: updateAuthority,
      mint: mintPubkey,
      name: options.name,
      symbol: options.symbol,
      uri: options.uri,
      additionalMetadata: [],
    };

    // 2. Рассчитываем точный размер аккаунта Mint с учетом расширений:
    // MetadataPointer (234 байта) + заголовок расширения (2+2) + сериализованные метаданные
    const metadataExtensionLen = TYPE_SIZE + LENGTH_SIZE + pack(metadata).length;
    const mintLen = getMintLen([ExtensionType.MetadataPointer]) + metadataExtensionLen;

    const lamports =
      await this.connection.getMinimumBalanceForRentExemption(mintLen);

    // 3. Формируем атомарную транзакцию инициализации
    const tx = new Transaction().add(
      // Создание пустого аккаунта под mint с нужным размером
      SystemProgram.createAccount({
        fromPubkey: this.payer.publicKey,
        newAccountPubkey: mintPubkey,
        space: mintLen,
        lamports,
        programId: TOKEN_2022_PROGRAM_ID,
      }),
      // Инициализация указателя на метаданные (ссылается на сам mint аккаунт)
      createInitializeMetadataPointerInstruction(
        mintPubkey,
        updateAuthority,
        mintPubkey,
        TOKEN_2022_PROGRAM_ID
      ),
      // Инициализация параметров Mint (decimals, mint authority)
      createInitializeMintInstruction(
        mintPubkey,
        options.decimals,
        this.payer.publicKey,
        this.payer.publicKey,
        TOKEN_2022_PROGRAM_ID
      ),
      // Инициализация самого расширения Token Metadata
      createInitializeInstruction({
        programId: TOKEN_2022_PROGRAM_ID,
        metadata: mintPubkey,
        updateAuthority: updateAuthority,
        mint: mintPubkey,
        mintAuthority: this.payer.publicKey,
        name: options.name,
        symbol: options.symbol,
        uri: options.uri,
      })
    );

    let initialAta: PublicKey | undefined;

    // 4. Если указан initial supply, сразу добавляем создание ATA и mintTo
    if (options.initialSupply && Number(options.initialSupply) > 0) {
      const rawInitialAmount = parseTokenAmount(
        options.initialSupply,
        options.decimals
      );

      const payerAta = getAssociatedTokenAddressSync(
        mintPubkey,
        this.payer.publicKey,
        false,
        TOKEN_2022_PROGRAM_ID
      );
      initialAta = payerAta;

      tx.add(
        createAssociatedTokenAccountIdempotentInstruction(
          this.payer.publicKey,
          payerAta,
          this.payer.publicKey,
          mintPubkey,
          TOKEN_2022_PROGRAM_ID
        )
      );
    }

    const signature = await sendAndConfirmTransaction(
      this.connection,
      tx,
      [this.payer, mintKeypair],
      this.confirmOptions
    );

    // Если был initialSupply, чеканим токены на созданный ATA
    if (options.initialSupply && initialAta && Number(options.initialSupply) > 0) {
      const rawInitialAmount = parseTokenAmount(
        options.initialSupply,
        options.decimals
      );
      await mintTo(
        this.connection,
        this.payer,
        mintPubkey,
        initialAta,
        this.payer,
        rawInitialAmount,
        [],
        this.confirmOptions,
        TOKEN_2022_PROGRAM_ID
      );
    }

    const metadataInfo: TokenMetadataInfo = {
      name: options.name,
      symbol: options.symbol,
      uri: options.uri,
      updateAuthority,
      mint: mintPubkey,
    };

    return {
      mint: mintPubkey,
      signature,
      metadata: metadataInfo,
      initialAta,
    };
  }

  /**
   * Получает или создает Associated Token Account (ATA) для Token-2022.
   */
  async getOrCreateAta(
    mint: PublicKey,
    owner?: PublicKey
  ): Promise<PublicKey> {
    const ownerPubkey = owner || this.payer.publicKey;

    const account = await getOrCreateAssociatedTokenAccount(
      this.connection,
      this.payer,
      mint,
      ownerPubkey,
      false,
      this.confirmOptions.commitment,
      this.confirmOptions,
      TOKEN_2022_PROGRAM_ID
    );

    return account.address;
  }

  /**
   * Выпускает (чеканит) токены на указанный ATA.
   */
  async mintTokens(
    mint: PublicKey,
    destinationAta: PublicKey,
    amount: string | number,
    mintAuthorityKeypair?: Keypair
  ): Promise<{ signature: string; rawAmount: bigint }> {
    const authority = mintAuthorityKeypair || this.payer;
    const mintInfo = await this.getMintInfo(mint);

    if (!mintInfo.mintAuthority) {
      throw new Error(`У токена ${mint.toBase58()} отключена возможность минтинга (mint authority = null).`);
    }

    if (mintInfo.mintAuthority.toBase58() !== authority.publicKey.toBase58()) {
      throw new Error(
        `Недостаточно полномочий: указанный authority ${authority.publicKey.toBase58()} не совпадает с mint authority токена ${mintInfo.mintAuthority.toBase58()}`
      );
    }

    const rawAmount = parseTokenAmount(amount, mintInfo.decimals);

    const signature = await mintTo(
      this.connection,
      this.payer,
      mint,
      destinationAta,
      authority,
      rawAmount,
      [],
      this.confirmOptions,
      TOKEN_2022_PROGRAM_ID
    );

    return { signature, rawAmount };
  }

  /**
   * Выполняет безопасный перевод токенов с использованием `transferChecked`.
   * Автоматически создает ATA получателя, если он еще не существует.
   */
  async transferTokens(
    mint: PublicKey,
    destinationOwner: PublicKey,
    amount: string | number,
    senderKeypair?: Keypair
  ): Promise<{ signature: string; rawAmount: bigint; destinationAta: PublicKey }> {
    const sender = senderKeypair || this.payer;
    const mintInfo = await this.getMintInfo(mint);
    const rawAmount = parseTokenAmount(amount, mintInfo.decimals);

    const senderAta = getAssociatedTokenAddressSync(
      mint,
      sender.publicKey,
      false,
      TOKEN_2022_PROGRAM_ID
    );

    // Проверяем баланс отправителя
    const senderAccount = await this.getAccountInfo(senderAta);
    if (senderAccount.rawAmount < rawAmount) {
      throw new Error(
        `Недостаточно токенов для перевода: баланс ${senderAccount.formattedAmount}, требуется ${amount}`
      );
    }

    // Получаем или создаем ATA получателя
    const destinationAta = await this.getOrCreateAta(mint, destinationOwner);

    const signature = await transferChecked(
      this.connection,
      this.payer,
      senderAta,
      mint,
      destinationAta,
      sender,
      rawAmount,
      mintInfo.decimals,
      [],
      this.confirmOptions,
      TOKEN_2022_PROGRAM_ID
    );

    return { signature, rawAmount, destinationAta };
  }

  /**
   * Получает полную информацию о Mint аккаунте и его метаданных.
   */
  async getMintInfo(mint: PublicKey): Promise<MintInfo> {
    const mintAccount = await getMint(
      this.connection,
      mint,
      this.confirmOptions.commitment,
      TOKEN_2022_PROGRAM_ID
    );

    const metadata = await this.getTokenMetadataInfo(mint);

    return {
      address: mint,
      decimals: mintAccount.decimals,
      supply: mintAccount.supply,
      formattedSupply: formatTokenAmount(mintAccount.supply, mintAccount.decimals),
      mintAuthority: mintAccount.mintAuthority,
      freezeAuthority: mintAccount.freezeAuthority,
      isInitialized: mintAccount.isInitialized,
      metadata,
    };
  }

  /**
   * Считывает метаданные из Token-2022 Token Metadata Extension.
   */
  async getTokenMetadataInfo(mint: PublicKey): Promise<TokenMetadataInfo | null> {
    try {
      const metadata = await getTokenMetadata(
        this.connection,
        mint,
        this.confirmOptions.commitment,
        TOKEN_2022_PROGRAM_ID
      );

      if (!metadata) return null;

      return {
        name: metadata.name,
        symbol: metadata.symbol,
        uri: metadata.uri,
        updateAuthority: metadata.updateAuthority || null,
        mint: metadata.mint,
      };
    } catch {
      return null;
    }
  }

  /**
   * Получает информацию о токен-аккаунте (ATA).
   */
  async getAccountInfo(ata: PublicKey): Promise<TokenAccountInfo> {
    const account = await getAccount(
      this.connection,
      ata,
      this.confirmOptions.commitment,
      TOKEN_2022_PROGRAM_ID
    );

    const mint = await getMint(
      this.connection,
      account.mint,
      this.confirmOptions.commitment,
      TOKEN_2022_PROGRAM_ID
    );

    return {
      address: ata,
      owner: account.owner,
      mint: account.mint,
      rawAmount: account.amount,
      formattedAmount: formatTokenAmount(account.amount, mint.decimals),
      decimals: mint.decimals,
    };
  }
}
