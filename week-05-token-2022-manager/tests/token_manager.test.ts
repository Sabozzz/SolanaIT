import { expect } from "chai";
import { Keypair } from "@solana/web3.js";
import {
  ExtensionType,
  getMintLen,
  TYPE_SIZE,
  LENGTH_SIZE,
} from "@solana/spl-token";
import { pack, TokenMetadata } from "@solana/spl-token-metadata";

describe("Token-2022 Extensions & Metadata Layout Tests", () => {
  it("1. Рассчитывает базовый размер Mint с MetadataPointer", () => {
    const mintLenWithPointer = getMintLen([ExtensionType.MetadataPointer]);
    // Базовый размер минта (82) + заголовок расширений (1) + указатель на метаданные (68) = 234
    expect(mintLenWithPointer).to.equal(234);
  });

  it("2. Корректно упаковывает метаданные (TokenMetadata) через pack()", () => {
    const authority = Keypair.generate().publicKey;
    const mint = Keypair.generate().publicKey;

    const metadata: TokenMetadata = {
      updateAuthority: authority,
      mint: mint,
      name: "Skillora Token",
      symbol: "SKILL",
      uri: "https://example.com/meta.json",
      additionalMetadata: [],
    };

    const packed = pack(metadata);
    expect(packed.length).to.be.greaterThan(0);

    // Полный размер расширения: TYPE_SIZE (2) + LENGTH_SIZE (2) + packed
    const totalExtensionSize = TYPE_SIZE + LENGTH_SIZE + packed.length;
    expect(totalExtensionSize).to.be.greaterThan(packed.length);
  });

  it("3. Проверяет детерминированность размера метаданных при одинаковых входных данных", () => {
    const authority = Keypair.generate().publicKey;
    const mint = Keypair.generate().publicKey;

    const meta1: TokenMetadata = {
      updateAuthority: authority,
      mint: mint,
      name: "Token A",
      symbol: "TKA",
      uri: "https://uri.com",
      additionalMetadata: [],
    };

    const meta2: TokenMetadata = {
      updateAuthority: authority,
      mint: mint,
      name: "Token A",
      symbol: "TKA",
      uri: "https://uri.com",
      additionalMetadata: [],
    };

    expect(pack(meta1).length).to.equal(pack(meta2).length);
  });

  it("4. Увеличивает размер при добавлении кастомных полей в additionalMetadata", () => {
    const authority = Keypair.generate().publicKey;
    const mint = Keypair.generate().publicKey;

    const baseMeta: TokenMetadata = {
      updateAuthority: authority,
      mint: mint,
      name: "Token",
      symbol: "TKN",
      uri: "https://uri.com",
      additionalMetadata: [],
    };

    const extendedMeta: TokenMetadata = {
      ...baseMeta,
      additionalMetadata: [["twitter", "@skillora"], ["website", "https://skillora.io"]],
    };

    expect(pack(extendedMeta).length).to.be.greaterThan(pack(baseMeta).length);
  });
});
