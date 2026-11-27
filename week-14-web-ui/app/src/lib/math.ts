// Те же формулы, что в контракте (lib.rs), для подсказки «сколько получите».
// Деление целочисленное, с округлением вниз — как u128 в Rust.

export const DEPOSIT_FEE_BPS = 100n;
export const BPS_DENOMINATOR = 10_000n;

/** Комиссия 1% с депозита (в минимальных единицах). */
export function calcDepositFee(amount: bigint): bigint {
  return (amount * DEPOSIT_FEE_BPS) / BPS_DENOMINATOR;
}

/** Подробный расчёт депозита с учётом комиссии 1%. */
export function previewDeposit(
  amount: bigint,
  totalTokens: bigint,
  totalShares: bigint
): { fee: bigint; net: bigint; shares: bigint } {
  const fee = calcDepositFee(amount);
  const net = amount - fee;
  const shares = totalShares === 0n || totalTokens === 0n ? net : (net * totalShares) / totalTokens;
  return { fee, net, shares };
}

/** deposit: сколько shares напечатает контракт за `amount` токенов (после 1% комиссии). */
export function previewShares(amount: bigint, totalTokens: bigint, totalShares: bigint): bigint {
  return previewDeposit(amount, totalTokens, totalShares).shares;
}

/** withdraw: сколько токенов отдаст контракт за `shares`. */
export function previewWithdraw(shares: bigint, totalTokens: bigint, totalShares: bigint): bigint {
  if (totalShares === 0n) return 0n;
  return (shares * totalTokens) / totalShares;
}
