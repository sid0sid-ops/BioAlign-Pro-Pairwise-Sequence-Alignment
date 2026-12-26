/**
 * @file metrics/blastStatistics.js
 * @description Computes E-values and Bit-scores using published Karlin-Altschul
 * statistics (NCBI BLAST tables + exact analytical DNA lambda solver fallback).
 */

const KA_PARAMS_TABLE = {
    'BLOSUM62': {
        default: { lambda: 0.267, K: 0.041, H: 0.14 },
        table: [
            { open: 11, extend: 2, lambda: 0.297, K: 0.082, H: 0.27 },
            { open: 11, extend: 1, lambda: 0.267, K: 0.041, H: 0.14 },
            { open: 10, extend: 2, lambda: 0.291, K: 0.075, H: 0.23 },
            { open: 10, extend: 1, lambda: 0.243, K: 0.033, H: 0.10 },
            { open: 9, extend: 2, lambda: 0.279, K: 0.058, H: 0.19 },
            { open: 8, extend: 2, lambda: 0.261, K: 0.045, H: 0.15 }
        ]
    },
    'BLOSUM45': {
        default: { lambda: 0.200, K: 0.033, H: 0.09 },
        table: [
            { open: 14, extend: 2, lambda: 0.210, K: 0.036, H: 0.09 },
            { open: 13, extend: 3, lambda: 0.207, K: 0.049, H: 0.14 }
        ]
    },
    'BLOSUM50': {
        default: { lambda: 0.232, K: 0.048, H: 0.14 },
        table: [
            { open: 13, extend: 2, lambda: 0.246, K: 0.061, H: 0.18 },
            { open: 12, extend: 2, lambda: 0.243, K: 0.057, H: 0.16 }
        ]
    },
    'BLOSUM80': {
        default: { lambda: 0.318, K: 0.087, H: 0.38 },
        table: [
            { open: 10, extend: 1, lambda: 0.299, K: 0.068, H: 0.25 },
            { open: 25, extend: 2, lambda: 0.342, K: 0.170, H: 0.67 }
        ]
    },
    'BLOSUM90': { default: { lambda: 0.342, K: 0.111, H: 0.46 } },
    'PAM30': { default: { lambda: 0.297, K: 0.110, H: 0.49 } },
    'PAM70': { default: { lambda: 0.284, K: 0.076, H: 0.31 } },
    'PAM250': { default: { lambda: 0.225, K: 0.038, H: 0.11 } },
    'BLASTP': { default: { lambda: 0.267, K: 0.041, H: 0.14 } },
    // Published NCBI BLASTN Karlin-Altschul tables keyed by (match, mismatch)
    'BLASTN': {
        default: { lambda: 0.625, K: 0.410, H: 0.780 },
        byRewardPenalty: {
            '2,-3': { lambda: 0.625, K: 0.410, H: 0.780 },
            '1,-2': { lambda: 1.280, K: 0.460, H: 0.850 },
            '1,-3': { lambda: 1.370, K: 0.711, H: 1.310 },
            '5,-4': { lambda: 0.1915, K: 0.173, H: 0.3567 }
        }
    },
    // EMBOSS EDNAFULL / NUC.4.4 (+5 / -4): exact solution to 0.25*e^(5l) + 0.75*e^(-4l) = 1
    'DNAFULL': { default: { lambda: 0.1915, K: 0.173, H: 0.3567 } },
    'EDNAFULL': { default: { lambda: 0.1915, K: 0.173, H: 0.3567 } }
};

/**
 * Solves exact ungapped Karlin-Altschul lambda and relative entropy H (in nats)
 * for a uniform-base DNA scoring scheme: 0.25*e^(lambda*r) + 0.75*e^(lambda*m) = 1.
 * Returns null if expected score >= 0 (invalid local scoring scheme).
 */
export function solveDnaKarlinParams(matchScore, mismatchScore) {
    const r = Number(matchScore);
    const m = Number(mismatchScore);
    if (!Number.isFinite(r) || !Number.isFinite(m) || r <= 0 || m >= 0) return null;
    if (0.25 * r + 0.75 * m >= 0) return null; // Expected score must be negative

    let lo = 1e-6;
    let hi = 5;
    for (let i = 0; i < 100; i++) {
        const mid = (lo + hi) / 2;
        const f = 0.25 * Math.exp(mid * r) + 0.75 * Math.exp(mid * m) - 1;
        if (f > 0) hi = mid;
        else lo = mid;
    }
    const lambda = (lo + hi) / 2;
    const H = lambda * (0.25 * r * Math.exp(lambda * r) + 0.75 * m * Math.exp(lambda * m));
    return {
        lambda: Number(lambda.toFixed(4)),
        K: 0.41,
        H: Number(H.toFixed(4))
    };
}

export function getKAParams(matrixName, gapOpen, gapExtend, customMatch = undefined, customMismatch = undefined) {
    const entry = KA_PARAMS_TABLE[matrixName];
    if (matrixName === 'BLASTN' || matrixName === 'CUSTOM') {
        if (customMatch !== undefined && customMismatch !== undefined) {
            const key = `${Number(customMatch)},${Number(customMismatch)}`;
            if (KA_PARAMS_TABLE.BLASTN.byRewardPenalty[key]) {
                return KA_PARAMS_TABLE.BLASTN.byRewardPenalty[key];
            }
            const solved = solveDnaKarlinParams(customMatch, customMismatch);
            if (solved) return solved;
        }
        return KA_PARAMS_TABLE.BLASTN.default;
    }
    if (!entry) return null;
    if (entry.table) {
        const go = Math.round(gapOpen);
        const ge = Math.round(gapExtend * 10) / 10;
        const hit = entry.table.find(r => r.open === go && r.extend === ge);
        if (hit) return { lambda: hit.lambda, K: hit.K, H: hit.H };
    }
    return entry.default || null;
}

export function isStatsValid(gapMath, algoType, matrixName, gapOpen, gapExtend, customMatch = undefined, customMismatch = undefined) {
    if (algoType === 'global' || algoType === 'needleman_wunsch') {
        return { valid: false, reason: 'Global alignment — KA stats not applicable' };
    }

    const ka = getKAParams(matrixName, gapOpen, gapExtend, customMatch, customMismatch);
    if (!ka) return { valid: false, reason: `No published λ/K for ${matrixName}` };
    if (!ka.K || !ka.lambda) return { valid: false, reason: 'Invalid K or λ in lookup table' };

    return { valid: true, reason: '' };
}

export function computeEffectiveSearchSpace(m, n, K, H) {
    const safeH = H > 0 ? H : 0.1;
    // Clamp expected HSP length >= 0 so short sequences never inflate effective space
    const expectedHSPLength = Math.max(0, Math.log(Math.max(1e-300, K * m * n)) / safeH);
    const effM = Math.max(1, m - expectedHSPLength);
    const effN = Math.max(1, n - expectedHSPLength);
    return effM * effN;
}

export function computeBitScore(rawScore, lambda, K) {
    return (lambda * rawScore - Math.log(K)) / Math.LN2;
}

export function computeEValue(bitScore, m, n, K, H, databaseSize = null) {
    const N = databaseSize ? databaseSize : n;
    const effectiveSpace = computeEffectiveSearchSpace(m, N, K, H);
    return effectiveSpace * Math.pow(2, -bitScore);
}

export function calculateStatistics(rawScore, m, n, matrixName, gapOpen, gapExtend, databaseSize = null, customMatch = undefined, customMismatch = undefined) {
    const ka = getKAParams(matrixName, gapOpen, gapExtend, customMatch, customMismatch);
    if (!ka || rawScore <= 0) return null;

    const { lambda, K, H } = ka;
    const bitScore = computeBitScore(rawScore, lambda, K);
    const eVal = computeEValue(bitScore, m, n, K, H, databaseSize);

    return {
        bitScore: bitScore > 0 ? bitScore.toFixed(1) : '0.0',
        eValue: eVal < 1e-99 ? '0.0' : eVal < 0.001 ? eVal.toExponential(2) : eVal.toFixed(4)
    };
}
