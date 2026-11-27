/**
 * Утилиты для высокоточной работы с токенами и исключения ошибок округления чисел с плавающей точкой (IEEE-754).
 */

/**
 * Преобразует пользовательский ввод количества токенов (например, "10.5", 100)
 * в неделимые атомарные единицы блокчейна (BigInt) с учетом decimals.
 *
 * @param amount Строковое или числовое представление количества токенов
 * @param decimals Количество десятичных знаков токена (0-18)
 * @returns Количество атомарных единиц токена (BigInt)
 *
 * @example
 * parseTokenAmount("1.5", 6) // => 1500000n
 * parseTokenAmount("100", 9) // => 100000000000n
 */
export function parseTokenAmount(
  amount: string | number,
  decimals: number
): bigint {
  if (decimals < 0 || decimals > 18 || !Number.isInteger(decimals)) {
    throw new Error(`Некорректное значение decimals: ${decimals}. Допустимо от 0 до 18.`);
  }

  const cleanStr = amount.toString().trim();
  if (!cleanStr) {
    throw new Error("Количество токенов не может быть пустым.");
  }

  if (!/^\d+(\.\d+)?$/.test(cleanStr)) {
    throw new Error(
      `Некорректный формат числа: "${cleanStr}". Ожидается положительное число без экспонент.`
    );
  }

  const [integerPart, fractionalPart = ""] = cleanStr.split(".");

  if (fractionalPart.length > decimals) {
    throw new Error(
      `Слишком много знаков после запятой (${fractionalPart.length}). Токен поддерживает максимум ${decimals} знаков.`
    );
  }

  const paddedFraction = fractionalPart.padEnd(decimals, "0");
  const fullRawString = integerPart + paddedFraction;

  return BigInt(fullRawString);
}

/**
 * Преобразует атомарные единицы блокчейна (BigInt) в форматированную строку для отображения пользователю.
 *
 * @param rawAmount Количество в минимальных неделимых единицах
 * @param decimals Количество знаков после запятой
 * @returns Человекочитаемая строка
 *
 * @example
 * formatTokenAmount(1500000n, 6) // => "1.5"
 * formatTokenAmount(100000000000n, 9) // => "100"
 */
export function formatTokenAmount(
  rawAmount: bigint | number | string,
  decimals: number
): string {
  if (decimals < 0 || decimals > 18 || !Number.isInteger(decimals)) {
    throw new Error(`Некорректное значение decimals: ${decimals}.`);
  }

  const rawBigInt = BigInt(rawAmount.toString());
  if (rawBigInt < 0n) {
    throw new Error("Количество токенов не может быть отрицательным.");
  }

  const str = rawBigInt.toString();
  if (decimals === 0) {
    return str;
  }

  const padded = str.padStart(decimals + 1, "0");
  const integerPart = padded.slice(0, -decimals);
  const fractionalPart = padded.slice(-decimals).replace(/0+$/, "");

  return fractionalPart.length > 0 ? `${integerPart}.${fractionalPart}` : integerPart;
}
