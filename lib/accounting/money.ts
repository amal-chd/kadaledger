/**
 * Integer Money & Multi-Currency Engine
 *
 * All monetary values are bigint amounts in the currency's minor unit
 * (cents, paise, fils...). Parsing, multiplication and allocation are done
 * with decimal-string / bigint arithmetic only — no IEEE-754 floats touch an
 * amount. `toMajor()` returns a JS number and exists for display/legacy
 * interop only; never feed its result back into a calculation.
 */

export interface CurrencyConfig {
    code: string;
    symbol: string;
    name: string;
    decimals: number;
    flag?: string;
}

/** Display metadata for common currencies. Precision is NOT taken from here
 * (see `currencyDecimals`), so an unlisted currency is never silently
 * treated as 2-decimal. */
export const SUPPORTED_CURRENCIES: Record<string, CurrencyConfig> = {
    USD: { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2 },
    INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', decimals: 2 },
    EUR: { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2 },
    GBP: { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2 },
    AED: { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', decimals: 2 },
    SAR: { code: 'SAR', symbol: '﷼', name: 'Saudi Riyal', decimals: 2 },
    SGD: { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimals: 2 },
    MYR: { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', decimals: 2 },
    KWD: { code: 'KWD', symbol: 'KD', name: 'Kuwaiti Dinar', decimals: 3 },
    BHD: { code: 'BHD', symbol: 'BD', name: 'Bahraini Dinar', decimals: 3 },
    OMR: { code: 'OMR', symbol: 'OMR', name: 'Omani Rial', decimals: 3 },
    JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0 }
};

export class InvalidAmountError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'InvalidAmountError';
    }
}

const decimalsCache = new Map<string, number>();
let isoCodes: Set<string> | null = null;

function isoCurrencyCodes(): Set<string> {
    if (!isoCodes) {
        const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
        isoCodes = new Set(supported ? supported('currency') : Object.keys(SUPPORTED_CURRENCIES));
    }
    return isoCodes;
}

/**
 * ISO-4217 minor-unit precision for a currency code. Throws for codes the
 * runtime does not recognise rather than guessing.
 */
export function currencyDecimals(currency: string): number {
    const code = String(currency || '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) {
        throw new InvalidAmountError(`Invalid currency code: "${currency}"`);
    }
    const cached = decimalsCache.get(code);
    if (cached !== undefined) return cached;

    const known = SUPPORTED_CURRENCIES[code];
    let decimals: number;
    if (known) {
        decimals = known.decimals;
    } else {
        // Intl.NumberFormat accepts ANY well-formed 3-letter code (e.g. "ZZZ"),
        // so check membership in the runtime's ISO-4217 list first.
        if (!isoCurrencyCodes().has(code)) {
            throw new InvalidAmountError(`Unsupported currency code: "${code}"`);
        }
        try {
            decimals = new Intl.NumberFormat('en', { style: 'currency', currency: code })
                .resolvedOptions().maximumFractionDigits ?? 2;
        } catch {
            throw new InvalidAmountError(`Unsupported currency code: "${code}"`);
        }
    }
    decimalsCache.set(code, decimals);
    return decimals;
}

const DECIMAL_RE = /^([+-])?(\d*)(?:\.(\d*))?$/;

/** Half-even rounding of `value / 10^drop` for a non-negative bigint. */
function divRoundHalfEven(value: bigint, divisor: bigint): bigint {
    const q = value / divisor;
    const r = value % divisor;
    const twice = r * 2n;
    if (twice > divisor || (twice === divisor && q % 2n !== 0n)) return q + 1n;
    return q;
}

/**
 * Parses a decimal amount ("1234.5", "-0.75", 49.5) into minor units.
 * - Rejects thousands separators, currency symbols, exponents, NaN, Infinity
 *   and empty input — ambiguous input must never become a wrong number.
 * - `rounding: 'reject'` throws when there are more fraction digits than the
 *   currency allows; `'half-even'` rounds them (banker's rounding).
 */
export function parseDecimalToMinor(
    input: string | number,
    decimals: number,
    rounding: 'reject' | 'half-even' = 'reject'
): bigint {
    let text: string;
    if (typeof input === 'number') {
        if (!Number.isFinite(input)) throw new InvalidAmountError(`Amount is not a finite number: ${input}`);
        // Shortest round-trip representation; reject exponent forms.
        text = input.toString();
        if (/e/i.test(text)) throw new InvalidAmountError(`Amount out of supported range: ${text}`);
    } else if (typeof input === 'string') {
        text = input.trim();
    } else {
        throw new InvalidAmountError(`Amount must be a string or number, got ${typeof input}`);
    }

    const m = DECIMAL_RE.exec(text);
    if (!m || (m[2] === '' && (m[3] === undefined || m[3] === ''))) {
        throw new InvalidAmountError(`Invalid decimal amount: "${text}"`);
    }
    const negative = m[1] === '-';
    const intPart = m[2] || '0';
    let frac = m[3] || '';

    let minor: bigint;
    if (frac.length <= decimals) {
        minor = BigInt(intPart + frac.padEnd(decimals, '0'));
    } else {
        if (rounding === 'reject') {
            throw new InvalidAmountError(
                `Amount "${text}" has more than ${decimals} decimal place(s) for this currency`
            );
        }
        const extra = frac.length - decimals;
        const raw = BigInt(intPart + frac);
        minor = divRoundHalfEven(raw, 10n ** BigInt(extra));
    }
    return negative ? -minor : minor;
}

/** Formats minor units as an exact decimal string, e.g. 123456n,2 -> "1234.56". */
export function minorToDecimalString(minor: bigint, decimals: number): string {
    const negative = minor < 0n;
    const abs = negative ? -minor : minor;
    let s = abs.toString();
    if (decimals > 0) {
        s = s.padStart(decimals + 1, '0');
        s = `${s.slice(0, -decimals)}.${s.slice(-decimals)}`;
    }
    return negative ? `-${s}` : s;
}

/** Parses a non-negative decimal factor/ratio into an exact rational num/10^scale. */
function parseFactor(factor: number | string | bigint, maxScale = 12): { num: bigint; scale: number } {
    if (typeof factor === 'bigint') return { num: factor, scale: 0 };
    const text = typeof factor === 'number' ? factor.toString() : factor.trim();
    const m = DECIMAL_RE.exec(text);
    if (!m || /e/i.test(text) || (m[2] === '' && !m[3])) {
        throw new InvalidAmountError(`Invalid factor: "${text}"`);
    }
    const frac = (m[3] || '').slice(0, maxScale);
    const num = BigInt((m[2] || '0') + frac) * (m[1] === '-' ? -1n : 1n);
    return { num, scale: frac.length };
}

export class Money {
    readonly amount: bigint;
    readonly currency: string;
    readonly decimals: number;

    /**
     * @param amount minor units. A number must be a safe integer; a string
     *   must be an integer literal. (Use `Money.parse` for decimal input.)
     */
    constructor(amount: bigint | number | string, currency: string = 'USD') {
        this.currency = String(currency).trim().toUpperCase();
        this.decimals = currencyDecimals(this.currency);

        if (typeof amount === 'bigint') {
            this.amount = amount;
        } else if (typeof amount === 'number') {
            if (!Number.isSafeInteger(amount)) {
                throw new InvalidAmountError(`Minor-unit amount must be a safe integer, got ${amount}`);
            }
            this.amount = BigInt(amount);
        } else if (typeof amount === 'string' && /^[+-]?\d+$/.test(amount.trim())) {
            this.amount = BigInt(amount.trim());
        } else {
            throw new InvalidAmountError(`Invalid minor-unit amount: ${String(amount)}`);
        }
    }

    /** Strict decimal parse: rejects excess precision and malformed input. */
    static parse(major: string | number, currency: string = 'USD'): Money {
        const d = currencyDecimals(currency);
        return new Money(parseDecimalToMinor(major, d, 'reject'), currency);
    }

    /** Lenient decimal parse: rounds excess precision half-even. */
    static fromMajor(major: number | string, currency: string = 'USD'): Money {
        const d = currencyDecimals(currency);
        return new Money(parseDecimalToMinor(major, d, 'half-even'), currency);
    }

    static zero(currency: string = 'USD'): Money {
        return new Money(0n, currency);
    }

    /** Display / legacy interop only. */
    toMajor(): number {
        return Number(this.toDecimalString());
    }

    toDecimalString(): string {
        return minorToDecimalString(this.amount, this.decimals);
    }

    isZero(): boolean { return this.amount === 0n; }
    isPositive(): boolean { return this.amount > 0n; }
    isNegative(): boolean { return this.amount < 0n; }

    add(other: Money): Money {
        this.assertSameCurrency(other);
        return new Money(this.amount + other.amount, this.currency);
    }

    subtract(other: Money): Money {
        this.assertSameCurrency(other);
        return new Money(this.amount - other.amount, this.currency);
    }

    /**
     * Multiplies by a decimal factor (prefer strings, e.g. "0.18") with
     * banker's rounding. Exact up to 12 fractional digits of the factor.
     */
    multiply(factor: number | string | bigint): Money {
        const { num, scale } = parseFactor(factor);
        const raw = this.amount * num;
        const sign = raw < 0n ? -1n : 1n;
        const rounded = divRoundHalfEven(raw * sign, 10n ** BigInt(scale));
        return new Money(rounded * sign, this.currency);
    }

    /**
     * Splits the amount by non-negative weights so the parts sum exactly to
     * the original. Leftover minor units go to the earliest parts.
     */
    allocate(ratios: Array<number | string | bigint>): Money[] {
        if (ratios.length === 0) throw new InvalidAmountError('allocate() needs at least one ratio');
        const parsed = ratios.map(r => parseFactor(r, 6));
        const scale = Math.max(...parsed.map(p => p.scale));
        const weights = parsed.map(p => p.num * 10n ** BigInt(scale - p.scale));
        if (weights.some(w => w < 0n)) throw new InvalidAmountError('Allocation ratios must be non-negative');
        const total = weights.reduce((s, w) => s + w, 0n);
        if (total <= 0n) throw new InvalidAmountError('Total allocation ratio must be positive');

        const sign = this.amount < 0n ? -1n : 1n;
        const abs = this.amount * sign;
        const shares = weights.map(w => (abs * w) / total);
        let remainder = abs - shares.reduce((s, x) => s + x, 0n);
        for (let i = 0; remainder > 0n; i = (i + 1) % shares.length) {
            if (weights[i] === 0n) continue;
            shares[i] += 1n;
            remainder -= 1n;
        }
        return shares.map(s => new Money(s * sign, this.currency));
    }

    format(locale: string = 'en-US'): string {
        const opts: Intl.NumberFormatOptions = {
            style: 'currency',
            currency: this.currency,
            minimumFractionDigits: this.decimals,
            maximumFractionDigits: this.decimals
        };
        try {
            // Intl accepts exact decimal strings in modern runtimes (no float rounding).
            return new Intl.NumberFormat(locale, opts).format(this.toDecimalString() as unknown as number);
        } catch {
            const symbol = SUPPORTED_CURRENCIES[this.currency]?.symbol ?? this.currency;
            return `${symbol}${this.toDecimalString()}`;
        }
    }

    private assertSameCurrency(other: Money) {
        if (this.currency !== other.currency) {
            throw new Error(`Currency mismatch: cannot operate on ${this.currency} and ${other.currency}`);
        }
    }
}
