import { currencyDecimals } from '@/lib/accounting/money';
import { getLocalDateInputValue } from '@/lib/client-time';

type Line = { date: string; description: string; type: string; amount: number };

const table = { theme: 'grid' as const, headStyles: { fillColor: [184, 74, 34] as [number, number, number] }, alternateRowStyles: { fillColor: [250, 247, 244] as [number, number, number] }, styles: { fontSize: 9 } };
const pdfDay = (date: string | Date) => new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** The built-in PDF font has no ₹, so amounts use the currency code. */
const pdfMoney = (n: number, currency: string) => `${n < 0 ? '-' : ''}${currency} ${Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: currencyDecimals(currency), maximumFractionDigits: currencyDecimals(currency) })}`;

/** Downloads one customer's or supplier's khata as a PDF. */
export async function downloadStatement(opts: { title: string; name: string; phone?: string | null; balance: number; status: string; currency: string; lines: Line[] }) {
    const { jsPDF } = await import('jspdf');
    const autoTable = (await import('jspdf-autotable')).default;
    const money = (n: number) => pdfMoney(n, opts.currency);
    const doc = new jsPDF();
    doc.setFontSize(20);
    doc.text(opts.title, 14, 22);
    doc.setFontSize(11);
    doc.text(`Name: ${opts.name}`, 14, 30);
    doc.text(`Phone: ${opts.phone || '-'}`, 14, 36);
    doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 14, 42);
    doc.setFontSize(12);
    doc.text(`Balance: ${money(Math.abs(opts.balance))} (${opts.status})`, 14, 52);
    autoTable(doc, {
        startY: 60,
        head: [['Date', 'Description', 'Type', 'Amount']],
        body: opts.lines.map((l) => [pdfDay(l.date), l.description, l.type, money(Number(l.amount))]),
        ...table,
    });
    doc.save(`${opts.name}_Statement_${getLocalDateInputValue()}.pdf`);
}

/** Downloads every khata entry in a period, with the period's totals. */
export async function downloadPeriodStatement(opts: { from: string; to: string; currency: string; credit: number; payment: number; net: number; lines: (Line & { customer: string })[] }) {
    const { jsPDF } = await import('jspdf');
    const autoTable = (await import('jspdf-autotable')).default;
    const money = (n: number) => pdfMoney(n, opts.currency);
    const day = (d: string) => pdfDay(`${d}T00:00:00`);
    const doc = new jsPDF();
    doc.setFontSize(20);
    doc.text('Business statement', 14, 22);
    doc.setFontSize(11);
    doc.text(`Period: ${day(opts.from)} to ${day(opts.to)}`, 14, 30);
    doc.text(`Generated on: ${pdfDay(new Date())}`, 14, 36);
    doc.text(`Credit given: ${money(opts.credit)}`, 14, 46);
    doc.text(`Collected: ${money(opts.payment)}`, 14, 52);
    doc.text(`Credit less collections: ${money(opts.net)}`, 14, 58);
    autoTable(doc, {
        startY: 66,
        head: [['Date', 'Customer', 'Description', 'Type', 'Amount']],
        body: opts.lines.map((l) => [pdfDay(l.date), l.customer, l.description, l.type, money(Number(l.amount))]),
        ...table,
    });
    doc.save(`Statement_${opts.from}_${opts.to}.pdf`);
}
