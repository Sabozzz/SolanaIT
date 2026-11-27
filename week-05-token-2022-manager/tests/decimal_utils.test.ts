import { expect } from "chai";
import { formatTokenAmount, parseTokenAmount } from "../src/decimal_utils";

describe("Decimal Precision & Token Math Tests", () => {
  describe("parseTokenAmount()", () => {
    it("1. Корректно парсит целые числа для 6 decimals", () => {
      const raw = parseTokenAmount("100", 6);
      expect(raw).to.equal(100_000_000n);
    });

    it("2. Корректно парсит дробные числа с 6 decimals без потерь точности", () => {
      const raw = parseTokenAmount("10.5", 6);
      expect(raw).to.equal(10_500_000n);

      const rawTiny = parseTokenAmount("0.000001", 6);
      expect(rawTiny).to.equal(1n);
    });

    it("3. Корректно парсит 9 decimals (Solana standard)", () => {
      const raw = parseTokenAmount("1.123456789", 9);
      expect(raw).to.equal(1_123_456_789n);
    });

    it("4. Корректно парсит токен с 0 decimals (NFT / целые предметы)", () => {
      const raw = parseTokenAmount("42", 0);
      expect(raw).to.equal(42n);
    });

    it("5. Отклоняет количество знаков после запятой, превышающее decimals", () => {
      expect(() => parseTokenAmount("1.1234567", 6)).to.throw(
        /Слишком много знаков после запятой/
      );
    });

    it("6. Отклоняет отрицательные числа и невалидные строки", () => {
      expect(() => parseTokenAmount("-5", 6)).to.throw();
      expect(() => parseTokenAmount("abc", 6)).to.throw();
      expect(() => parseTokenAmount("", 6)).to.throw();
      expect(() => parseTokenAmount("1.2.3", 6)).to.throw();
    });

    it("7. Отклоняет недопустимые значения decimals", () => {
      expect(() => parseTokenAmount("10", -1)).to.throw();
      expect(() => parseTokenAmount("10", 19)).to.throw();
    });
  });

  describe("formatTokenAmount()", () => {
    it("1. Корректно форматирует целые суммы", () => {
      const str = formatTokenAmount(100_000_000n, 6);
      expect(str).to.equal("100");
    });

    it("2. Корректно форматирует дробные суммы без лишних хвостовых нулей", () => {
      const str = formatTokenAmount(10_500_000n, 6);
      expect(str).to.equal("10.5");

      const strTiny = formatTokenAmount(1n, 6);
      expect(strTiny).to.equal("0.000001");
    });

    it("3. Корректно форматирует 0 decimals", () => {
      const str = formatTokenAmount(42n, 0);
      expect(str).to.equal("42");
    });

    it("4. Выполняет полный round-trip (parse -> format -> parse)", () => {
      const original = "12345.6789";
      const raw = parseTokenAmount(original, 6);
      const formatted = formatTokenAmount(raw, 6);
      expect(formatted).to.equal(original);
    });
  });
});
