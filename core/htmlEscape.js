/**
 * @file core/htmlEscape.js
 * @description Escapes untrusted strings (FASTA headers, descriptions, error messages)
 * before injecting into DOM innerHTML to prevent layout breakage and XSS.
 */
export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
