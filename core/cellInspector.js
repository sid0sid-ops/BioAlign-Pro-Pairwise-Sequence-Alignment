/**
 * @file core/cellInspector.js
 * @description Pure mathematical explainer for any cell (i, j) in the DP score matrix.
 * Powers the click-to-inspect "Explain This Cell" recurrence card — something neither
 * EMBOSS nor NCBI web tools expose.
 */

import { getMatrixScore } from './scoringMatrix.js';

const DIR_LABELS = {
    0: 'STOP (local zero floor / origin)',
    1: 'DIAGONAL (match / mismatch)',
    2: 'UP (gap in Sequence 2)',
    3: 'LEFT (gap in Sequence 1)'
};

/**
 * Explains how DP cell (i, j) obtained its score and traceback direction.
 * @param {Object} result - Result returned by runAlignmentSync
 * @param {number} i - Row index (0..n)
 * @param {number} j - Column index (0..m)
 * @returns {Object|null}
 */
export function explainDPCell(result, i, j) {
    const dp = result?.dp || result?.additional_metrics;
    if (!dp || !dp.H || !dp.TB) return null;

    const { H, TB, n, m } = dp;
    if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || i > n || j < 0 || j > m) {
        return null;
    }

    const W = m + 1;
    const idx = i * W + j;
    const cellScore = H[idx];
    const tb = TB[idx] & 3;
    const traceSet = new Set((result.tracePath || []).map(([r, c]) => `${r},${c}`));
    const onOptimalPath = traceSet.has(`${i},${j}`);

    const meta = result.metadata || {};
    const metrics = result.additional_metrics || {};
    const seq1 = metrics.rawSeq1 || (result.alignedSeq1 ? result.alignedSeq1.replace(/-/g, '') : '');
    const seq2 = metrics.rawSeq2 || (result.alignedSeq2 ? result.alignedSeq2.replace(/-/g, '') : '');
    const matrix = meta.matrix || metrics.matrixName || 'BLOSUM62';
    const gapModel = meta.gapModel || metrics.gapMath || 'affine';
    const gapOpen = Number(meta.gapOpen ?? 10);
    const gapExtend = Number(meta.gapExtend ?? 0.5);
    const firstGapPenalty = gapModel === 'ncbi_affine' ? (gapOpen + gapExtend) : gapOpen;

    if (i === 0 && j === 0) {
        return {
            row: 0,
            col: 0,
            char1: '-',
            char2: '-',
            cellScore,
            substitutionScore: null,
            directionCode: 0,
            direction: 'ORIGIN (base case)',
            onOptimalPath,
            matrix,
            gapModel,
            formula: 'H(0, 0) = 0',
            candidates: null
        };
    }

    const char1 = i > 0 ? (seq1[i - 1] || '?') : '-';
    const char2 = j > 0 ? (seq2[j - 1] || '?') : '-';
    const subScore = (i > 0 && j > 0)
        ? getMatrixScore(char1, char2, matrix, meta.customMatch, meta.customMismatch)
        : null;

    const diagPrev = (i > 0 && j > 0) ? H[(i - 1) * W + (j - 1)] : null;
    const upPrev = i > 0 ? H[(i - 1) * W + j] : null;
    const leftPrev = j > 0 ? H[i * W + (j - 1)] : null;

    const diagCandidate = diagPrev !== null ? Number((diagPrev + subScore).toFixed(2)) : null;
    const upPenalty = gapModel === 'linear' ? gapOpen : firstGapPenalty;
    const leftPenalty = gapModel === 'linear' ? gapOpen : firstGapPenalty;
    const upCandidate = upPrev !== null ? Number((upPrev - upPenalty).toFixed(2)) : null;
    const leftCandidate = leftPrev !== null ? Number((leftPrev - leftPenalty).toFixed(2)) : null;

    let formula = '';
    if (i === 0) {
        formula = `Boundary H(0, ${j}) = ${cellScore}`;
    } else if (j === 0) {
        formula = `Boundary H(${i}, 0) = ${cellScore}`;
    } else if (tb === 0) {
        formula = `Local zero-floor reset → H(${i}, ${j}) = 0`;
    } else if (tb === 1) {
        formula = `H(${i - 1}, ${j - 1}) [${diagPrev}] + S(${char1}, ${char2}) [${subScore}] = ${diagCandidate}`;
    } else if (tb === 2) {
        formula = `From UP (${i - 1}, ${j}) [${upPrev}] using ${gapModel} gap (open=${gapOpen}, ext=${gapExtend}) → ${cellScore}`;
    } else {
        formula = `From LEFT (${i}, ${j - 1}) [${leftPrev}] using ${gapModel} gap (open=${gapOpen}, ext=${gapExtend}) → ${cellScore}`;
    }

    return {
        row: i,
        col: j,
        char1,
        char2,
        cellScore: Number(cellScore.toFixed(2)),
        substitutionScore: subScore,
        directionCode: tb,
        direction: DIR_LABELS[tb] || 'UNKNOWN',
        onOptimalPath,
        matrix,
        gapModel,
        formula,
        candidates: {
            diag: diagCandidate,
            up: upCandidate,
            left: leftCandidate
        }
    };
}
