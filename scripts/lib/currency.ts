/**
 * Task 6: Currency conversion utility for scripts.
 * Fetches exchange rates (Frankfurter, then a second host) and caches to src/data/exchange-rates.json.
 */

import * as fs from "node:fs";
import * as path from "node:path";

export const SUPPORTED_CURRENCIES = [
  "USD", "EUR", "GBP", "JPY", "INR", "CNY",
  "KRW", "CAD", "AUD", "SGD", "BRL", "CHF", "SEK",
] as const;

export type SupportedCurrency = typeof SUPPORTED_CURRENCIES[number];

export interface ExchangeRates {
  base: "USD";
  fetchedAt: string;
  rates: Record<string, number>;
}

/** Tried in order. Each returns `{ rates: { EUR: 0.92, ... } }` for a USD base. */
const RATE_URLS = [
  "https://api.frankfurter.app/latest?from=USD",
  "https://allratestoday.com/api/compat/frankfurter/latest?from=USD",
];
const FETCH_TIMEOUT_MS = 15_000;
const CACHE_PATH = path.resolve(process.cwd(), "src/data/exchange-rates.json");

/** Fetches one rate table, rejecting it if any supported currency is missing. */
async function fetchRatesFrom(url: string): Promise<Record<string, number>> {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as { rates?: Record<string, number> };
  const rates: Record<string, number> = { USD: 1, ...data.rates };
  const missing = SUPPORTED_CURRENCIES.filter((c) => !(rates[c] > 0));
  if (missing.length > 0) {
    throw new Error(`missing ${missing.join(", ")}`);
  }
  return rates;
}

/**
 * Fetches current exchange rates (USD base) from the first source that answers.
 * Caches result to src/data/exchange-rates.json with fetchedAt timestamp.
 *
 * @returns Record of currency code → rate (USD = 1.0 always)
 */
export async function fetchExchangeRates(): Promise<Record<string, number>> {
  let rates: Record<string, number> | undefined;

  for (const url of RATE_URLS) {
    try {
      rates = await fetchRatesFrom(url);
      break;
    } catch (err) {
      console.warn(`[currency] ${new URL(url).host} failed: ${err}`);
    }
  }

  if (!rates) {
    console.warn("[currency] No exchange rate source answered. Using fallback rates.");
    rates = getFallbackRates();
  }

  const payload: ExchangeRates = {
    base: "USD",
    fetchedAt: new Date().toISOString(),
    rates,
  };

  // Ensure directory exists
  const dir = path.dirname(CACHE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(CACHE_PATH, JSON.stringify(payload, null, 2) + "\n");
  console.log(`[currency] Exchange rates cached to ${CACHE_PATH}`);

  return rates;
}

/**
 * Converts a USD amount to the target currency.
 *
 * @param amount         - Amount in USD
 * @param targetCurrency - Target currency code (e.g. "EUR")
 * @param rates          - Exchange rates map (USD base)
 * @returns Converted amount, or original amount if currency not found
 */
export function convertUSD(
  amount: number,
  targetCurrency: string,
  rates: Record<string, number>
): number {
  if (targetCurrency === "USD") return amount;
  const rate = rates[targetCurrency];
  if (rate === undefined || rate === 0) return amount;
  return amount * rate;
}

/**
 * Fallback exchange rates (approximate, used when API is unavailable).
 * Last updated: 2026-04-16
 */
function getFallbackRates(): Record<string, number> {
  return {
    USD: 1,
    EUR: 0.92,
    GBP: 0.79,
    JPY: 149.5,
    INR: 83.2,
    CNY: 7.24,
    KRW: 1325.0,
    CAD: 1.36,
    AUD: 1.53,
    SGD: 1.34,
    BRL: 4.97,
    CHF: 0.90,
    SEK: 10.42,
  };
}
