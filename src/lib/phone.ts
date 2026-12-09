import { COUNTRIES, country, countryForPhone, type CountryId } from "./countries";

/**
 * Returns the number as E.164 (+15551234567), or null when it isn't a valid number for the country.
 * A number typed with a leading + picks its own country.
 */
export function normalizePhone(input: string, countryId: CountryId = "US"): string | null {
  const trimmed = input.trim();
  let digits = trimmed.replace(/\D/g, "");
  let c = country(countryId);
  if (trimmed.startsWith("+") || trimmed.startsWith("00")) {
    if (trimmed.startsWith("00")) digits = digits.slice(2);
    const match = [...COUNTRIES]
      .sort((a, b) => b.dial.length - a.dial.length)
      .find((x) => digits.startsWith(x.dial.slice(1)));
    if (!match) return null;
    c = match;
    digits = digits.slice(c.dial.length - 1);
  } else if (c.dial === "+1" && digits.length === 11 && digits.startsWith("1")) {
    digits = digits.slice(1);
  } else if (c.dial !== "+1" && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return c.national.test(digits) ? `${c.dial}${digits}` : null;
}

export function formatPhone(e164: string): string {
  const c = countryForPhone(e164);
  const d = e164.slice(c.dial.length);
  if (c.dial === "+1" && d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  return `${c.dial} ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

/** The number as someone in that country would type it, for editing. */
export function localPhone(e164: string): string {
  const c = countryForPhone(e164);
  const d = e164.slice(c.dial.length);
  return c.dial === "+1" ? formatPhone(e164) : `0${d}`;
}
