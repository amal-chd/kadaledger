/**
 * Kada Ledger lockup: the ledger-"K" tile + lowercase Outfit wordmark,
 * in the family style (Sellix uses the same construction with its own mark).
 */
export default function BrandLockup({ size = 36, variant = 'light', className = '' }: { size?: number; variant?: 'light' | 'dark'; className?: string }) {
    return (
        <span className={`inline-flex items-center gap-2.5 ${className}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- static SVG; explicit size beats global img rules */}
            <img src="/brand/kada-mark.svg" alt="" width={size} height={size} style={{ width: size, height: size }} className="block shrink-0" />
            <span aria-label="Kada Ledger" className={`kada-wordmark text-[1.3rem] ${variant === 'dark' ? 'text-white' : 'text-ink'}`}>
                kada<span className={variant === 'dark' ? 'text-brand-wash' : 'text-brand'}>ledger</span>
            </span>
        </span>
    );
}
