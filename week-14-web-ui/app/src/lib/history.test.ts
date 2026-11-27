import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { buildHistoryEntry, loadCardHistory, parseCardLogs } from "./history";

describe("parseCardLogs", () => {
  it("разбирает deposit с 1% комиссией", () => {
    const res = parseCardLogs([
      "Program log: Instruction: Deposit",
      "Program log: Deposit: 100000000 tokens (fee=1000000, net=99000000) -> 99000000 shares (total_tokens=99000000, total_shares=99000000)",
    ]);
    expect(res).toEqual({
      kind: "deposit",
      tokenAmount: 100_000_000n,
      feeAmount: 1_000_000n,
      sharesAmount: 99_000_000n,
    });
  });

  it("разбирает withdraw и withdraw_all", () => {
    expect(
      parseCardLogs([
        "Program log: Instruction: Withdraw",
        "Program log: Withdraw: 50000000 shares -> 50000000 tokens (total_tokens=49000000, total_shares=49000000)",
      ])
    ).toEqual({
      kind: "withdraw",
      tokenAmount: 50_000_000n,
      feeAmount: null,
      sharesAmount: 50_000_000n,
    });

    expect(
      parseCardLogs([
        "Program log: Instruction: WithdrawAll",
        "Program log: WithdrawAll: 49000000 shares -> 49000000 tokens (total_tokens=0, total_shares=0)",
        "Program log: User card closed for: ...",
      ])
    ).toEqual({
      kind: "withdraw_all",
      tokenAmount: 49_000_000n,
      feeAmount: null,
      sharesAmount: 49_000_000n,
    });
  });

  it("разбирает create_user_card и close_user_card", () => {
    expect(parseCardLogs(["Program log: Instruction: CreateUserCard"]).kind).toBe("create_user_card");
    expect(parseCardLogs(["Program log: Instruction: CloseUserCard"]).kind).toBe("close_user_card");
  });
});

describe("loadCardHistory", () => {
  const cardAddr = Keypair.generate().publicKey;

  it("загружает подписи и разбирает операции в нужном порядке", async () => {
    const conn = {
      getSignaturesForAddress: async () => [
        { signature: "sig2", blockTime: 1700000200, err: null },
        { signature: "sig1", blockTime: 1700000100, err: null },
      ],
      getParsedTransactions: async () => [
        {
          blockTime: 1700000200,
          meta: {
            err: null,
            logMessages: [
              "Program log: Instruction: Deposit",
              "Program log: Deposit: 10000000 tokens (fee=100000, net=9900000) -> 9900000 shares",
            ],
          },
        },
        {
          blockTime: 1700000100,
          meta: {
            err: null,
            logMessages: ["Program log: Instruction: CreateUserCard"],
          },
        },
      ],
    } as any;

    const history = await loadCardHistory(conn, cardAddr);
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({
      signature: "sig2",
      ok: true,
      kind: "deposit",
      label: "Депозит",
      tokenAmount: 10_000_000n,
      feeAmount: 100_000n,
      sharesAmount: 9_900_000n,
    });
    expect(history[1]).toMatchObject({
      signature: "sig1",
      ok: true,
      kind: "create_user_card",
      label: "Создание карточки",
    });
  });

  it("при сбое getParsedTransactions возвращает базовый список подписей без падения", async () => {
    const conn = {
      getSignaturesForAddress: async () => [{ signature: "sigErr", blockTime: 1700000300, err: { InstructionError: [0, "Custom"] } }],
      getParsedTransactions: async () => {
        throw new Error("429 Too Many Requests");
      },
    } as any;

    const history = await loadCardHistory(conn, cardAddr);
    expect(history).toHaveLength(1);
    expect(history[0]).toEqual(buildHistoryEntry({ signature: "sigErr", blockTime: 1700000300, err: { x: 1 } }, null));
    expect(history[0].ok).toBe(false);
    expect(history[0].kind).toBe("unknown");
  });
});
