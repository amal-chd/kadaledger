/** "5 Dec" (this year) or "5 Dec 2025" for a YYYY-MM-DD day or an ISO timestamp. */
export function formatDay(value: string | Date | null | undefined): string {
    if (!value) return '';
    const d = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}
