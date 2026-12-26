import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runAlignmentSync } from '../core/alignmentEngine.js';
import { getMatrixScore } from '../core/scoringMatrix.js';
import { calculateSimilarityDetailed } from '../metrics/similarityCalculator.js';

/**
 * Completely independent textbook Gotoh / Smith-Waterman / Needleman-Wunsch oracle.
 * Shares ZERO code with core/dpMatrix.js or core/traceback.js.
 */
function oracleAlign(s1, s2, { isLocal, gapModel, gapOpen, gapExtend, matrix, customMatch, customMismatch, penalizeEndGaps = false }) {
    const n = s1.length;
    const m = s2.length;

    if (gapModel === 'linear') {
        const H = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
        for (let i = 1; i <= n; i++) H[i][0] = isLocal ? 0 : -i * gapOpen;
        for (let j = 1; j <= m; j++) H[0][j] = isLocal ? 0 : -j * gapOpen;
        let best = 0;
        for (let i = 1; i <= n; i++) {
            for (let j = 1; j <= m; j++) {
                const sc = getMatrixScore(s1[i - 1], s2[j - 1], matrix, customMatch, customMismatch);
                let v = Math.max(
                    H[i - 1][j - 1] + sc,
                    H[i - 1][j] - gapOpen,
                    H[i][j - 1] - gapOpen
                );
                if (isLocal && v < 0) v = 0;
                H[i][j] = v;
                if (isLocal && v > best) best = v;
            }
        }
        return isLocal ? best : H[n][m];
    }

    // Affine: 'affine' (EMBOSS: k-gap = go + (k-1)*ge) or 'ncbi_affine' (NCBI: k-gap = go + k*ge)
    const openCost = gapModel === 'ncbi_affine' ? gapOpen + gapExtend : gapOpen;
    const extCost = gapExtend;
    const NEG = -Infinity;

    const M = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(NEG));
    const Ix = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(NEG));
    const Iy = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(NEG));

    M[0][0] = 0;
    for (let i = 1; i <= n; i++) {
        if (isLocal) M[i][0] = 0;
        else Ix[i][0] = penalizeEndGaps ? -(openCost + (i - 1) * extCost) : 0;
    }
    for (let j = 1; j <= m; j++) {
        if (isLocal) M[0][j] = 0;
        else Iy[0][j] = penalizeEndGaps ? -(openCost + (j - 1) * extCost) : 0;
    }

    let bestLocal = 0;
    for (let i = 1; i <= n; i++) {
        for (let j = 1; j <= m; j++) {
            const sc = getMatrixScore(s1[i - 1], s2[j - 1], matrix, customMatch, customMismatch);
            let prev = Math.max(M[i - 1][j - 1], Ix[i - 1][j - 1], Iy[i - 1][j - 1]);
            if (isLocal && prev < 0) prev = 0;
            M[i][j] = prev + sc;

            const isTrailX = !isLocal && j === m;
            const xo = isTrailX ? (penalizeEndGaps ? openCost : 0) : openCost;
            const xe = isTrailX ? (penalizeEndGaps ? extCost : 0) : extCost;
            Ix[i][j] = Math.max(M[i - 1][j] - xo, Ix[i - 1][j] - xe);

            const isTrailY = !isLocal && i === n;
            const yo = isTrailY ? (penalizeEndGaps ? openCost : 0) : openCost;
            const ye = isTrailY ? (penalizeEndGaps ? extCost : 0) : extCost;
            Iy[i][j] = Math.max(M[i][j - 1] - yo, Iy[i][j - 1] - ye);

            if (isLocal) bestLocal = Math.max(bestLocal, M[i][j], Ix[i][j], Iy[i][j]);
        }
    }
    return isLocal ? bestLocal : Math.max(M[n][m], Ix[n][m], Iy[n][m]);
}

// Deterministic LCG PRNG so CI is 100% reproducible
function makeRng(seed = 42) {
    let s = seed >>> 0;
    return () => {
        s = (1664525 * s + 1013904223) >>> 0;
        return s / 0x100000000;
    };
}

function randSeq(rng, alphabet, len) {
    let out = '';
    for (let i = 0; i < len; i++) out += alphabet[Math.floor(rng() * alphabet.length)];
    return out;
}

describe('Independent Gotoh Oracle — Exhaustive Score & Invariant Parity', () => {
    const rng = makeRng(20261225);
    const DNA = 'ACGT';
    const RNA = 'ACGU';
    const AA = 'ACDEFGHIKLMNPQRSTVWY';

    it('EMBOSS Global Affine (free & penalized ends) matches independent oracle on 20 random protein pairs', () => {
        const matrices = ['BLOSUM45', 'BLOSUM62', 'BLOSUM80', 'PAM70', 'PAM250'];
        for (let t = 0; t < 20; t++) {
            const s1 = randSeq(rng, AA, 5 + (t % 25));
            const s2 = randSeq(rng, AA, 4 + ((t * 7) % 27));
            const matrix = matrices[t % matrices.length];
            const go = 8 + (t % 5);
            const ge = [0.5, 1, 2][t % 3];

            for (const penalizeEndGaps of [false, true]) {
                const res = runAlignmentSync(s1, s2, 'protein', 'affine', go, ge, matrix, undefined, undefined, 'global', null, null, null, { penalizeEndGaps, endGapOpen: go, endGapExtend: ge });
                const expected = oracleAlign(s1, s2, { isLocal: false, gapModel: 'affine', gapOpen: go, gapExtend: ge, matrix, penalizeEndGaps });
                assert.ok(Math.abs(res.stats.rawScore - expected) < 1e-9, `Global ${matrix} end=${penalizeEndGaps} pair#${t}: got ${res.stats.rawScore}, oracle ${expected}`);
                assert.equal(res.alignedSeq1.replace(/-/g, ''), s1);
                assert.equal(res.alignedSeq2.replace(/-/g, ''), s2);
                assert.equal(Number(res.stats.queryCoverage.toFixed(1)), 100.0);
            }
        }
    });

    it('EMBOSS Local Water (affine) matches independent oracle on 20 random protein & DNA/RNA pairs', () => {
        for (let t = 0; t < 20; t++) {
            const isDna = t % 2 === 0;
            const alpha = t % 4 === 0 ? RNA : (isDna ? DNA : AA);
            const s1 = randSeq(rng, alpha, 4 + (t % 22));
            const s2 = randSeq(rng, alpha, 4 + ((t * 5) % 24));
            const matrix = isDna ? 'EDNAFULL' : ['BLOSUM62', 'PAM250', 'BLOSUM80'][t % 3];
            const go = 6 + (t % 6);
            const ge = [0.5, 1, 2][t % 3];

            const res = runAlignmentSync(s1, s2, isDna ? 'dna' : 'protein', 'affine', go, ge, matrix, undefined, undefined, 'local', null, null);
            const expected = oracleAlign(s1, s2, { isLocal: true, gapModel: 'affine', gapOpen: go, gapExtend: ge, matrix });
            assert.ok(Math.abs(res.stats.rawScore - expected) < 1e-9, `Local ${matrix} pair#${t}: got ${res.stats.rawScore}, oracle ${expected}`);
            assert.ok(res.stats.rawScore >= 0, 'Local score must never be negative');
            assert.ok(res.stats.queryCoverage >= 0 && res.stats.queryCoverage <= 100);
        }
    });

    it('NCBI Affine (BLASTP & BLASTN) matches independent oracle and satisfies Shannon 2-bit/bp DNA ceiling', () => {
        for (let t = 0; t < 20; t++) {
            const isDna = t % 2 === 0;
            const s1 = randSeq(rng, isDna ? DNA : AA, 8 + (t % 30));
            const s2 = isDna ? s1.slice(0, 5) + 'A' + s1.slice(6) : randSeq(rng, AA, 8 + ((t * 3) % 30));
            const matrix = isDna ? 'BLASTN' : 'BLOSUM62';
            const go = isDna ? 5 : 11;
            const ge = isDna ? 2 : 1;
            const cm = isDna ? [2, 1, 1][t % 3] : undefined;
            const cmm = isDna ? [-3, -2, -3][t % 3] : undefined;

            const res = runAlignmentSync(s1, s2, isDna ? 'dna' : 'protein', 'ncbi_affine', go, ge, matrix, cm, cmm, 'blast', null, null, null, { wordSize: isDna ? 11 : 3 });
            const expected = oracleAlign(s1, s2, { isLocal: true, gapModel: 'ncbi_affine', gapOpen: go, gapExtend: ge, matrix, customMatch: cm, customMismatch: cmm });
            assert.ok(Math.abs(res.stats.rawScore - expected) < 1e-9, `BLAST ${matrix} pair#${t}: got ${res.stats.rawScore}, oracle ${expected}`);

            if (isDna && res.stats.bitScore !== null && res.stats.alignmentLength > 0) {
                const shannonMax = res.stats.alignmentLength * 2.0 + 3.0; // allow small -ln(K)/ln2 intercept
                assert.ok(res.stats.bitScore <= shannonMax, `DNA bit score ${res.stats.bitScore} exceeded Shannon ceiling ${shannonMax}`);
            }
        }
    });

    it('Mathematical invariants: Symmetry, Local >= Global, FreeEnds >= PenalizedEnds, Positives Exact', () => {
        const s1 = 'MVLSPADKTNVKAAWGKVGAHAGEYGAEALER';
        const s2 = 'MVHLTPEEKSAVTALWGKVNVDEVGGEALGRL';

        const gFreeAB = runAlignmentSync(s1, s2, 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'global', null, null, null, { penalizeEndGaps: false, endGapOpen: 10, endGapExtend: 0.5 });
        const gFreeBA = runAlignmentSync(s2, s1, 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'global', null, null, null, { penalizeEndGaps: false, endGapOpen: 10, endGapExtend: 0.5 });
        const gPenAB = runAlignmentSync(s1, s2, 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'global', null, null, null, { penalizeEndGaps: true, endGapOpen: 10, endGapExtend: 0.5 });
        const locAB = runAlignmentSync(s1, s2, 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'local', null, null);
        const locBA = runAlignmentSync(s2, s1, 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'local', null, null);

        // Symmetry
        assert.equal(gFreeAB.stats.rawScore, gFreeBA.stats.rawScore);
        assert.equal(locAB.stats.rawScore, locBA.stats.rawScore);
        // Ordering invariants
        assert.ok(gFreeAB.stats.rawScore >= gPenAB.stats.rawScore);
        assert.ok(locAB.stats.rawScore >= gFreeAB.stats.rawScore);
        // Positives count must match similarityCalculator exactly
        const simCheck = calculateSimilarityDetailed(gFreeAB.alignedSeq1, gFreeAB.alignedSeq2, 'BLOSUM62', true);
        assert.equal(gFreeAB.stats.positives, simCheck.positives);
        assert.equal(gFreeAB.similarity_percent, simCheck.similarity);
    });

    it('Database size scaling multiplies E-value monotonically in local/BLAST mode', () => {
        const s1 = 'MVLSPADKTNVKAAWGKVGAHAGEYGAEALER';
        const s2 = 'MVHLTPEEKSAVTALWGKVNVDEVGGEALGRL';
        const small = runAlignmentSync(s1, s2, 'protein', 'ncbi_affine', 11, 1, 'BLOSUM62', undefined, undefined, 'blast', null, null);
        const big = runAlignmentSync(s1, s2, 'protein', 'ncbi_affine', 11, 1, 'BLOSUM62', undefined, undefined, 'blast', 1_000_000, null);
        assert.equal(small.stats.bitScore, big.stats.bitScore);
        assert.ok(big.stats.eValue > small.stats.eValue * 1000);
    });

    it('Handles edge cases: length-1 sequences, zero-homology local alignment, and linear symmetry', () => {
        const oneMatch = runAlignmentSync('W', 'W', 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'global', null, null);
        assert.equal(oneMatch.stats.rawScore, 11);
        assert.equal(oneMatch.stats.identity, '100.00');

        const noHomology = runAlignmentSync('AAAA', 'CCCC', 'dna', 'affine', 10, 0.5, 'EDNAFULL', undefined, undefined, 'local', null, null);
        assert.equal(noHomology.stats.rawScore, 0);
        assert.equal(noHomology.alignedSeq1, '');

        const linAB = runAlignmentSync('GATTACA', 'GCATGCT', 'dna', 'linear', 2, 0, 'BLASTN', 1, -1, 'global', null, null);
        const linOracle = oracleAlign('GATTACA', 'GCATGCT', { isLocal: false, gapModel: 'linear', gapOpen: 2, gapExtend: 0, matrix: 'BLASTN', customMatch: 1, customMismatch: -1 });
        assert.equal(linAB.stats.rawScore, linOracle);

        // Regression guard: global + ncbi_affine + penalized end gaps must charge (endGapOpen + endGapExtend)
        const ncbiGlob = runAlignmentSync('CCCCCCACGTACGTGGGGGG', 'ACGTACGT', 'dna', 'ncbi_affine', 5, 2, 'EDNAFULL', undefined, undefined, 'global', null, null, null, { penalizeEndGaps: true, endGapOpen: 5, endGapExtend: 2 });
        const ncbiGlobOracle = oracleAlign('CCCCCCACGTACGTGGGGGG', 'ACGTACGT', { isLocal: false, gapModel: 'ncbi_affine', gapOpen: 5, gapExtend: 2, matrix: 'EDNAFULL', penalizeEndGaps: true });
        assert.equal(ncbiGlob.stats.rawScore, ncbiGlobOracle);
    });
});
