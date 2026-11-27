import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { cardPdaFor, vaultPdaFor } from "./vault";

// Реальные аккаунты на devnet, которые создал сам контракт (наш демо-vault и карточка
// тестового кошелька). Mint зашит здесь, а не взят из vault-config.json: после
// `yarn setup-demo` конфиг меняется, а проверка seeds должна остаться.
const DEMO_MINT = new PublicKey("2dR2KwY7ukpaXv5UQwWGhqCZ6f26ttYxEZvVQGgAeboa");
const DEMO_VAULT = "HfkZmWNf4F89bgrjpUZC7MfhpJ4EzHLcsHRfaJrSYonU";

describe("PDA совпадают с теми, что создал контракт", () => {
  it("vault: seeds [vault, token_mint]", () => {
    expect(vaultPdaFor(DEMO_MINT).toBase58()).toBe(DEMO_VAULT);
  });

  it("карточка: seeds [user_card, vault, user], а не [user_card, user, vault]", () => {
    const user = new PublicKey("9dxphrAwvbknrvjBnGg3FsN5nQooW3uLeK2kzJy9WiLG");
    expect(cardPdaFor(new PublicKey(DEMO_VAULT), user).toBase58()).toBe("9cD2XPtZLFRR9KUQXzDXpz5y7ZqQCXP8BZEUdXSwk4PL");
  });
});
