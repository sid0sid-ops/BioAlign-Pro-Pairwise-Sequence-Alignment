/**
 * @file services/ncbiApi.js
 * @description Modular client for the NCBI Entrez E-utilities API (efetch / esummary).
 * @pipelineLocation Service layer — completely decoupled from DOM and DP math modules.
 * @note Never embed private API keys directly in client-side bundles. Pass optional
 *       `apiKey` via runtime configuration (see `.env.example`).
 */

const NCBI_EUTILS_BASE = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Classifies an NCBI accession string as 'protein', 'nucleotide', or 'unknown'.
 * @param {string} rawAccession
 * @returns {'protein'|'nucleotide'|'unknown'}
 */
export function detectAccessionType(rawAccession) {
    if (!rawAccession || typeof rawAccession !== 'string') return 'unknown';
    const acc = rawAccession.trim().toUpperCase();
    if (acc.length < 4) return 'unknown';

    const isProt = acc.includes('_')
        ? /^[ANXWY]P_/.test(acc)
        : /^[A-Z]{3}\d{5,7}(\.\d+)?$/.test(acc);

    const isNuc = acc.includes('_')
        ? /^[NX][MRCGTW]_/.test(acc)
        : (
            /^[A-Z]{1}\d{5}(\.\d+)?$/.test(acc) ||
            /^[A-Z]{2}\d{6}(\.\d+)?$/.test(acc) ||
            /^[A-Z]{4}\d{8,9}(\.\d+)?$/.test(acc)
        );

    if (isProt) return 'protein';
    if (isNuc) return 'nucleotide';
    return 'unknown';
}

/**
 * Validates that an accession ID is well-formed and matches the active sequence mode.
 * @param {string} rawAccession
 * @param {'protein'|'dna'} seqType
 * @returns {{ valid: boolean, error?: string, accessionType?: string }}
 */
export function validateAccessionForMode(rawAccession, seqType) {
    const trimmed = typeof rawAccession === 'string' ? rawAccession.trim() : '';
    if (trimmed.length < 4) {
        return { valid: false, error: 'Please enter a valid Accession ID (minimum 4 characters).' };
    }

    const accessionType = detectAccessionType(trimmed);
    if (seqType === 'protein' && accessionType === 'nucleotide') {
        return { valid: false, error: 'Error: DNA/RNA accession in Protein mode.', accessionType };
    }
    if (seqType === 'dna' && accessionType === 'protein') {
        return { valid: false, error: 'Error: Protein accession in DNA/RNA mode.', accessionType };
    }

    return { valid: true, accessionType };
}

/**
 * Builds an NCBI E-utilities efetch URL for retrieving a FASTA sequence.
 * @param {{ accession: string, seqType: 'protein'|'dna', apiKey?: string, tool?: string, email?: string }} params
 * @returns {string}
 */
export function buildEfetchUrl({ accession, seqType, apiKey = '', tool = 'bioalign-pro', email = '' }) {
    const db = seqType === 'protein' ? 'protein' : 'nuccore';
    const qs = new URLSearchParams({
        db,
        id: accession.trim(),
        rettype: 'fasta',
        retmode: 'text'
    });
    if (tool) qs.set('tool', tool);
    if (email) qs.set('email', email);
    if (apiKey) qs.set('api_key', apiKey);
    return `${NCBI_EUTILS_BASE}/efetch.fcgi?${qs.toString()}`;
}

/**
 * Parses a plain-text FASTA response returned by NCBI efetch.
 * @param {string} rawText
 * @returns {{ description: string, sequence: string, length: number }}
 */
export function parseFastaResponse(rawText) {
    if (!rawText || typeof rawText !== 'string') {
        throw new Error('Empty response received from NCBI.');
    }
    const trimmed = rawText.trim();
    if (!trimmed.startsWith('>')) {
        throw new Error('Invalid FASTA format or Accession ID not found.');
    }

    let description = '';
    let sequence = '';
    for (const line of trimmed.split(/\r?\n/)) {
        const clean = line.trim();
        if (!clean) continue;
        if (clean.startsWith('>')) {
            if (!description) description = clean.substring(1).trim();
            continue;
        }
        sequence += clean.toUpperCase();
    }

    if (!sequence) {
        throw new Error('NCBI returned a FASTA header with no sequence residues.');
    }

    return { description, sequence, length: sequence.length };
}

/**
 * Fetches a biological sequence from NCBI E-utilities in FASTA format.
 * Supports injectable `fetchFn` for deterministic unit testing and optional
 * timeout / API key configuration.
 *
 * @param {string} accession
 * @param {'protein'|'dna'} seqType
 * @param {{ fetchFn?: typeof fetch, apiKey?: string, email?: string, tool?: string, timeoutMs?: number }} [options]
 * @returns {Promise<{ accession: string, db: string, description: string, sequence: string, length: number, url: string }>}
 */
export async function fetchSequenceFromNCBI(accession, seqType, options = {}) {
    const check = validateAccessionForMode(accession, seqType);
    if (!check.valid) {
        throw new Error(check.error);
    }

    const {
        fetchFn = globalThis.fetch,
        apiKey = '',
        email = '',
        tool = 'bioalign-pro',
        timeoutMs = DEFAULT_TIMEOUT_MS
    } = options;

    if (typeof fetchFn !== 'function') {
        throw new Error('No fetch implementation available in this environment.');
    }

    const cleanAcc = accession.trim();
    const db = seqType === 'protein' ? 'protein' : 'nuccore';
    const url = buildEfetchUrl({ accession: cleanAcc, seqType, apiKey, tool, email });

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller && timeoutMs > 0
        ? setTimeout(() => controller.abort(), timeoutMs)
        : null;

    try {
        const response = await fetchFn(url, controller ? { signal: controller.signal } : undefined);
        if (!response.ok) {
            throw new Error(`HTTP Error: ${response.status}`);
        }
        const text = await response.text();
        const parsed = parseFastaResponse(text);
        return {
            accession: cleanAcc.toUpperCase(),
            db,
            description: parsed.description,
            sequence: parsed.sequence,
            length: parsed.length,
            url
        };
    } catch (err) {
        if (err?.name === 'AbortError') {
            throw new Error(`NCBI request timed out after ${timeoutMs}ms.`, { cause: err });
        }
        throw err;
    } finally {
        if (timer) clearTimeout(timer);
    }
}
