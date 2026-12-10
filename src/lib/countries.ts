export type CountryId = "US" | "GB" | "NG";

/** Phone formats and emergency lines. Whether a country can be called is the admin switch in the countries table. */
export type Country = {
  id: CountryId;
  name: string;
  /** International dial code, e.g. "+1". */
  dial: string;
  /** The national number, digits only, after the dial code and without a leading 0. */
  national: RegExp;
  /** Placeholder in the phone field. */
  example: string;
  /** What the closing line says, written the way it should be spoken. */
  emergency: { number: string; spoken: string };
  crisis?: { number: string; spoken: string; name: string };
  defaultZone: string;
};

export const COUNTRIES: Country[] = [
  {
    id: "US",
    name: "United States or Canada",
    dial: "+1",
    // Not the Caribbean area codes that share +1, or 900/976 premium lines.
    national:
      /^(?!(242|246|264|268|284|345|441|473|649|658|664|721|758|767|784|809|829|849|868|869|876|900|976))[2-9]\d{2}[2-9]\d{6}$/,
    example: "(319) 555-0123",
    emergency: { number: "911", spoken: "nine one one" },
    crisis: { number: "988", spoken: "nine eight eight", name: "988 Suicide & Crisis Lifeline" },
    defaultZone: "America/Chicago",
  },
  {
    id: "GB",
    name: "United Kingdom",
    dial: "+44",
    // Landlines, 03 and mobiles; not 09 premium, 08 revenue share or 070 personal numbers.
    national: /^(1\d{8,9}|[23]\d{9}|7[1-57-9]\d{8})$/,
    example: "07700 900123",
    emergency: { number: "999", spoken: "nine nine nine" },
    crisis: { number: "116 123", spoken: "one one six, one two three", name: "Samaritans" },
    defaultZone: "Europe/London",
  },
  {
    id: "NG",
    name: "Nigeria",
    dial: "+234",
    national: /^[789][01]\d{8}$/,
    example: "0803 123 4567",
    emergency: { number: "112", spoken: "one one two" },
    defaultZone: "Africa/Lagos",
  },
];

export function country(id: CountryId): Country {
  return COUNTRIES.find((c) => c.id === id) ?? COUNTRIES[0];
}

/** The country a stored E.164 number belongs to; longest dial code wins. */
export function countryForPhone(e164: string): Country {
  return (
    [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find((c) => e164.startsWith(c.dial)) ??
    COUNTRIES[0]
  );
}
