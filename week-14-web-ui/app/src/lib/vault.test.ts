import { describe, expect, it, vi } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import { cardPda, subscribeVaultChanges, vaultPda } from "./vault";

describe("subscribeVaultChanges (onAccountChange)", () => {
  it("без кошелька подписывается только на vaultPda и отписывается при cleanup", () => {
    const listeners: Array<{ pubkey: PublicKey; cb: () => void }> = [];
    const removeAccountChangeListener = vi.fn(async () => {});
    const conn = {
      onAccountChange: vi.fn((pubkey: PublicKey, cb: () => void) => {
        listeners.push({ pubkey, cb });
        return listeners.length;
      }),
      removeAccountChangeListener,
    };

    const onChange = vi.fn();
    const unsubscribe = subscribeVaultChanges(onChange, undefined, conn as any);

    expect(conn.onAccountChange).toHaveBeenCalledTimes(1);
    expect(listeners[0].pubkey.equals(vaultPda)).toBe(true);

    listeners[0].cb();
    expect(onChange).toHaveBeenCalledTimes(1);

    unsubscribe();
    expect(removeAccountChangeListener).toHaveBeenCalledWith(1);
  });

  it("с кошельком подписывается на vaultPda, карточку и аккаунты пользователя", () => {
    const user = Keypair.generate().publicKey;
    const subscribedKeys: string[] = [];
    const removeAccountChangeListener = vi.fn(async () => {});
    let nextId = 10;
    const conn = {
      onAccountChange: vi.fn((pubkey: PublicKey) => {
        subscribedKeys.push(pubkey.toBase58());
        return nextId++;
      }),
      removeAccountChangeListener,
    };

    const unsubscribe = subscribeVaultChanges(() => {}, user, conn as any);
    expect(subscribedKeys).toContain(vaultPda.toBase58());
    expect(subscribedKeys).toContain(cardPda(user).toBase58());
    expect(subscribedKeys).toContain(user.toBase58());
    expect(subscribedKeys).toHaveLength(5);

    unsubscribe();
    expect(removeAccountChangeListener).toHaveBeenCalledTimes(5);
  });
});
