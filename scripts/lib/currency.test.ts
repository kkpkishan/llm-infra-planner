import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const RATES = {
  EUR: 0.91, GBP: 0.76, JPY: 161, INR: 92, CNY: 6.7, KRW: 1319,
  CAD: 1.42, AUD: 1.51, SGD: 1.29, BRL: 5.68, CHF: 0.85, SEK: 10.3,
};

const ok = (rates: Record<string, number>) =>
  new Response(JSON.stringify({ base: "USD", rates }), { status: 200 });

describe("fetchExchangeRates", () => {
  const root = process.cwd();
  let dir: string;

  // The cache path is resolved from cwd on import, so import from a temp dir.
  const load = async () => {
    vi.resetModules();
    return (await import("./currency.js")).fetchExchangeRates;
  };
  const written = () =>
    JSON.parse(fs.readFileSync(path.join(dir, "src/data/exchange-rates.json"), "utf-8"));

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "rates-"));
    process.chdir(dir);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    process.chdir(root);
    fs.rmSync(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("stops at the first source when it answers", async () => {
    const fetchMock = vi.fn(async () => ok(RATES));
    vi.stubGlobal("fetch", fetchMock);
    const rates = await (await load())();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(rates).toEqual({ USD: 1, ...RATES });
  });

  it("uses the second source when the first is unreachable", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(ok(RATES));
    vi.stubGlobal("fetch", fetchMock);
    await (await load())();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(written().rates).toEqual({ USD: 1, ...RATES });
  });

  it("skips a table that lacks a supported currency", async () => {
    const partial: Record<string, number> = { ...RATES };
    delete partial.SEK;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(ok(partial)).mockResolvedValueOnce(ok(RATES)));
    const rates = await (await load())();
    expect(rates.SEK).toBe(10.3);
  });

  it("writes the hardcoded rates when no source answers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await (await load())();
    expect(written().rates.EUR).toBe(0.92);
  });
});
