/**
 * Bill / receipt attachments on khata entries.
 *
 * Files live in Firebase Storage under vendors/{vendorId}/attachments/{id}
 * and are only reachable through the API (storage.rules deny clients), which
 * checks the signed-in business. The type is decided from the file's first
 * bytes, never from the name or the client's Content-Type.
 */

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_ENTRY = 5;

export type AttachmentType = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf' | 'image/heic';

/** Detects an allowed type from magic bytes; null when not allowed. */
export function sniffType(b: Uint8Array): AttachmentType | null {
    const at = (i: number, ...bytes: number[]) => bytes.every((x, k) => b[i + k] === x);
    const ascii = (i: number, s: string) => at(i, ...[...s].map((c) => c.charCodeAt(0)));
    if (b.length < 12) return null;
    if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
    if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
    if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'image/webp';
    if (ascii(0, '%PDF-')) return 'application/pdf';
    // iPhone camera photos: ISO-BMFF "ftyp" box with a HEIF brand.
    if (ascii(4, 'ftyp') && ['heic', 'heix', 'mif1', 'msf1', 'heim', 'heis'].some((brand) => ascii(8, brand))) return 'image/heic';
    return null;
}

export const EXTENSION: Record<AttachmentType, string> = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf', 'image/heic': 'heic',
};

/** A safe display name: no paths, no control characters, ≤ 120 chars. */
export function safeFileName(raw: unknown, type: AttachmentType): string {
    const base = String(raw ?? '').split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f"<>]/g, '').trim().slice(0, 100);
    const stem = base.replace(/\.[A-Za-z0-9]{1,5}$/, '') || 'attachment';
    return `${stem}.${EXTENSION[type]}`;
}
