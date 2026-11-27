import { PublicKey } from "@solana/web3.js";

/**
 * Параметры для создания нового токена Token-2022 с метаданными.
 */
export interface CreateTokenOptions {
  /** Название токена (например, "Skillora Coin") */
  name: string;
  /** Символ / тикер токена (например, "SKILL") */
  symbol: string;
  /** URI метаданных (JSON по стандарту Metaplex/Token-2022) */
  uri: string;
  /** Количество знаков после запятой (decimals, от 0 до 9) */
  decimals: number;
  /** Первоначальная эмиссия в человекочитаемом формате (например, "1000000") */
  initialSupply?: string | number;
  /** Публичный ключ с правами обновления метаданных (по умолчанию payer) */
  updateAuthority?: PublicKey;
}

/**
 * Информация о метаданных токена Token-2022.
 */
export interface TokenMetadataInfo {
  name: string;
  symbol: string;
  uri: string;
  updateAuthority: PublicKey | null;
  mint: PublicKey;
}

/**
 * Информация о Mint аккаунте Token-2022.
 */
export interface MintInfo {
  address: PublicKey;
  decimals: number;
  supply: bigint;
  formattedSupply: string;
  mintAuthority: PublicKey | null;
  freezeAuthority: PublicKey | null;
  isInitialized: boolean;
  metadata?: TokenMetadataInfo | null;
}

/**
 * Информация о токен-аккаунте (ATA).
 */
export interface TokenAccountInfo {
  address: PublicKey;
  owner: PublicKey;
  mint: PublicKey;
  rawAmount: bigint;
  formattedAmount: string;
  decimals: number;
}
