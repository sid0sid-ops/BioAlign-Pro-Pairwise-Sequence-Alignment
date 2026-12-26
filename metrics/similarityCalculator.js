/**
 * @file metrics/similarityCalculator.js
 * @description Determines 'similarity' (positives) by looking up aligned pairs in a scoring matrix and checking if their score is greater than zero.
 * @pipelineLocation Post-computation metrics phase.
 *
 * Denominator conventions:
 * - Official EMBOSS (`needle`/`water`) and NCBI BLAST (`includeGaps = true`, default):
 *     positives / totalAlignmentLength * 100
 * - Non-gap residue pairs only (`includeGaps = false`):
 *     positives / nonGapPositions * 100
 */
import { getMatrixScore } from '../core/scoringMatrix.js';

export function calculateSimilarity(alignedSeq1, alignedSeq2, matrixName, includeGaps = true) {
    return calculateSimilarityDetailed(alignedSeq1, alignedSeq2, matrixName, includeGaps).similarity;
}

export function calculateSimilarityDetailed(alignedSeq1, alignedSeq2, matrixName, includeGaps = true) {
    let positives = 0;
    let validPositions = 0;
    const totalLength = alignedSeq1 ? alignedSeq1.length : 0;

    for (let i = 0; i < totalLength; i++) {
        const a = alignedSeq1[i];
        const b = alignedSeq2[i];

        if (a === '-' || b === '-') continue;

        validPositions++;

        try {
            const score = getMatrixScore(a, b, matrixName);
            if (score > 0) positives++;
        } catch {
            continue;
        }
    }

    const denominator = includeGaps ? totalLength : validPositions;
    const pct = denominator > 0 ? (positives / denominator) * 100 : 0;
    const similarity = isFinite(pct) ? pct.toFixed(2) : '0.00';

    return { positives, validPositions, totalLength, denominator, similarity };
}
