// Money typed by staff: accepts "2,188", "HK$2,188.50", " 2188 ". Returns a Number (NaN when it isn't one).
// Money inputs are type="text" inputMode="decimal" so commas can be typed (type="number" rejects them,
// and a `step` there rejects amounts that aren't multiples of it, e.g. 2188 with step 10).
export function parseMoney(value) {
  const s = String(value ?? "").replace(/hk\$|\$|,|\s/gi, "");
  if (s === "") return NaN;
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/** Props for a money <input>. */
export const moneyInputProps = { type: "text", inputMode: "decimal", autoComplete: "off" };
