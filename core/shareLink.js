/**
 * @file core/shareLink.js
 * @description Zero-backend shareable reproducibility permalink encoder/decoder.
 * Encodes ONLY non-sensitive parameters and public NCBI accession IDs — raw pasted
 * sequences are NEVER placed in the URL to protect sequence privacy.
 */

const VALID_ALGOS = new Set(['global', 'local', 'blast', 'compare']);
const VALID_TYPES = new Set(['protein', 'dna']);
const VALID_GAP_MODELS = new Set(['affine', 'ncbi_affine', 'linear']);

const ALGO_TO_ROUTE = {
    global: 'global-alignment',
    local: 'local-alignment',
    blast: 'blast-like-search',
    compare: 'global-alignment'
};

/**
 * Builds a shareable URL hash containing only parameters and optional public accessions.
 * @param {{
 *   algo?: string,
 *   seqType?: string,
 *   matrix?: string,
 *   gapMath?: string,
 *   gapOpen?: number|string,
 *   gapExtend?: number|string,
 *   penalizeEndGaps?: boolean,
 *   queryAcc?: string,
 *   subjectAcc?: string
 * }} config
 * @returns {string} Hash string starting with "#/"
 */
export function buildShareHash(config = {}) {
    const algo = VALID_ALGOS.has(config.algo) ? config.algo : 'global';
    const route = ALGO_TO_ROUTE[algo] || 'global-alignment';
    const params = new URLSearchParams();

    if (config.seqType && VALID_TYPES.has(config.seqType)) params.set('type', config.seqType);
    if (algo === 'compare') params.set('compare', '1');
    if (config.matrix) params.set('matrix', String(config.matrix).toUpperCase());
    if (config.gapMath && VALID_GAP_MODELS.has(config.gapMath)) params.set('gap', config.gapMath);
    if (config.gapOpen !== undefined && config.gapOpen !== null) params.set('go', String(config.gapOpen));
    if (config.gapExtend !== undefined && config.gapExtend !== null) params.set('ge', String(config.gapExtend));
    if (config.penalizeEndGaps !== undefined) params.set('end', config.penalizeEndGaps ? '1' : '0');

    // Only allow safe accession-like strings (never raw sequences!)
    const safeAcc = (val) => {
        if (!val || typeof val !== 'string') return '';
        const clean = val.trim().toUpperCase();
        return /^[A-Z0-9_.-]{4,20}$/.test(clean) ? clean : '';
    };
    const qAcc = safeAcc(config.queryAcc);
    const sAcc = safeAcc(config.subjectAcc);
    if (qAcc) params.set('q', qAcc);
    if (sAcc) params.set('s', sAcc);

    const qs = params.toString();
    return qs ? `#/${route}?${qs}` : `#/${route}`;
}

/**
 * Parses a hash string created by buildShareHash.
 * @param {string} hashStr
 * @returns {Object|null}
 */
export function parseShareHash(hashStr) {
    if (!hashStr || typeof hashStr !== 'string') return null;
    const raw = hashStr.replace(/^#\/?/, '');
    const qIdx = raw.indexOf('?');
    if (qIdx === -1) return null;

    const route = raw.slice(0, qIdx);
    const params = new URLSearchParams(raw.slice(qIdx + 1));

    let algo = null;
    if (route === 'global-alignment') algo = 'global';
    else if (route === 'local-alignment') algo = 'local';
    else if (route === 'blast-like-search' || route === 'blast-search') algo = 'blast';

    const seqType = params.get('type');
    const gapMath = params.get('gap');
    const goRaw = params.get('go');
    const geRaw = params.get('ge');

    return {
        algo,
        compare: params.get('compare') === '1',
        seqType: VALID_TYPES.has(seqType) ? seqType : null,
        matrix: params.get('matrix') ? params.get('matrix').toUpperCase() : null,
        gapMath: VALID_GAP_MODELS.has(gapMath) ? gapMath : null,
        gapOpen: goRaw !== null && Number.isFinite(Number(goRaw)) ? Number(goRaw) : null,
        gapExtend: geRaw !== null && Number.isFinite(Number(geRaw)) ? Number(geRaw) : null,
        penalizeEndGaps: params.has('end') ? params.get('end') === '1' : null,
        queryAcc: params.get('q') || null,
        subjectAcc: params.get('s') || null
    };
}
