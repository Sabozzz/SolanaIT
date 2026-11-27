import type { ConfirmedSignatureInfo, Connection, ParsedTransactionWithMeta, PublicKey } from "@solana/web3.js";

export type CardActionKind =
  | "create_user_card"
  | "deposit"
  | "withdraw"
  | "withdraw_all"
  | "close_user_card"
  | "unknown";

export interface CardHistoryEntry {
  signature: string;
  blockTime: number | null;
  ok: boolean;
  kind: CardActionKind;
  label: string;
  tokenAmount: bigint | null;
  feeAmount: bigint | null;
  sharesAmount: bigint | null;
}

const LABELS: Record<CardActionKind, string> = {
  create_user_card: "Создание карточки",
  deposit: "Депозит",
  withdraw: "Вывод",
  withdraw_all: "Вывод всего",
  close_user_card: "Закрытие карточки",
  unknown: "Операция",
};

/** Достаёт тип действия и суммы из логов программы simple_vault. */
export function parseCardLogs(logs: string[] | null | undefined): {
  kind: CardActionKind;
  tokenAmount: bigint | null;
  feeAmount: bigint | null;
  sharesAmount: bigint | null;
} {
  const joined = (logs ?? []).join("\n");

  const depositMatch = joined.match(
    /Deposit:\s+(\d+)\s+tokens\s+\(fee=(\d+),\s+net=(\d+)\)\s+->\s+(\d+)\s+shares/
  );
  if (depositMatch) {
    return {
      kind: "deposit",
      tokenAmount: BigInt(depositMatch[1]),
      feeAmount: BigInt(depositMatch[2]),
      sharesAmount: BigInt(depositMatch[4]),
    };
  }

  const legacyDepositMatch = joined.match(/Deposit:\s+(\d+)\s+tokens\s+->\s+(\d+)\s+shares/);
  if (legacyDepositMatch) {
    return {
      kind: "deposit",
      tokenAmount: BigInt(legacyDepositMatch[1]),
      feeAmount: null,
      sharesAmount: BigInt(legacyDepositMatch[2]),
    };
  }

  const withdrawAllMatch = joined.match(/WithdrawAll:\s+(\d+)\s+shares\s+->\s+(\d+)\s+tokens/);
  if (withdrawAllMatch) {
    return {
      kind: "withdraw_all",
      tokenAmount: BigInt(withdrawAllMatch[2]),
      feeAmount: null,
      sharesAmount: BigInt(withdrawAllMatch[1]),
    };
  }

  const withdrawMatch = joined.match(/Withdraw:\s+(\d+)\s+shares\s+->\s+(\d+)\s+tokens/);
  if (withdrawMatch) {
    return {
      kind: "withdraw",
      tokenAmount: BigInt(withdrawMatch[2]),
      feeAmount: null,
      sharesAmount: BigInt(withdrawMatch[1]),
    };
  }

  if (/Instruction:\s+CreateUserCard\b|User card created for:/.test(joined)) {
    return { kind: "create_user_card", tokenAmount: null, feeAmount: null, sharesAmount: null };
  }
  if (/Instruction:\s+CloseUserCard\b|User card closed/.test(joined)) {
    return { kind: "close_user_card", tokenAmount: null, feeAmount: null, sharesAmount: null };
  }
  if (/Instruction:\s+Deposit\b/.test(joined)) {
    return { kind: "deposit", tokenAmount: null, feeAmount: null, sharesAmount: null };
  }
  if (/Instruction:\s+WithdrawAll\b/.test(joined)) {
    return { kind: "withdraw_all", tokenAmount: null, feeAmount: null, sharesAmount: null };
  }
  if (/Instruction:\s+Withdraw\b/.test(joined)) {
    return { kind: "withdraw", tokenAmount: null, feeAmount: null, sharesAmount: null };
  }

  return { kind: "unknown", tokenAmount: null, feeAmount: null, sharesAmount: null };
}

export function buildHistoryEntry(
  sigInfo: Pick<ConfirmedSignatureInfo, "signature" | "blockTime" | "err">,
  parsedTx: Pick<ParsedTransactionWithMeta, "meta" | "blockTime"> | null | undefined
): CardHistoryEntry {
  const parsed = parseCardLogs(parsedTx?.meta?.logMessages);
  return {
    signature: sigInfo.signature,
    blockTime: sigInfo.blockTime ?? parsedTx?.blockTime ?? null,
    ok: sigInfo.err === null && !parsedTx?.meta?.err,
    kind: parsed.kind,
    label: LABELS[parsed.kind],
    tokenAmount: parsed.tokenAmount,
    feeAmount: parsed.feeAmount,
    sharesAmount: parsed.sharesAmount,
  };
}

/**
 * Загружает историю транзакций для карточки пользователя через `connection.getSignaturesForAddress`.
 */
export async function loadCardHistory(
  conn: Pick<Connection, "getSignaturesForAddress" | "getParsedTransactions">,
  cardAddress: PublicKey,
  limit = 20
): Promise<CardHistoryEntry[]> {
  const sigs = await conn.getSignaturesForAddress(cardAddress, { limit });
  if (sigs.length === 0) return [];

  let parsedTxs: (ParsedTransactionWithMeta | null)[] = [];
  try {
    parsedTxs = await conn.getParsedTransactions(
      sigs.map((s) => s.signature),
      { maxSupportedTransactionVersion: 0, commitment: "confirmed" }
    );
  } catch {
    // Если RPC ограничил batch getParsedTransactions, всё равно покажем список подписей
    parsedTxs = [];
  }

  return sigs.map((sig, i) => buildHistoryEntry(sig, parsedTxs[i]));
}
