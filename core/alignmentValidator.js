/**
 * @file core/alignmentValidator.js
 * @description Performs strict pre-validation of sequences (DNA/Protein alphabets) and configuration parameters before processing.
 * @pipelineLocation Early-pipeline. Acts as a gatekeeper immediately after UI input but before any heavy computation begins.
 * @changeImpact Weakening the regex or validations here can allow corrupt characters into the DP matrix, causing runtime exceptions during traceback or matrix indexing.
 */
import { getMatrixScore } from './scoringMatrix.js';

/**
 * Recomputes the score from aligned sequences to verify DP engine correctness.
 * @param {AlignmentResult} result 
 * @returns {boolean}
 */
export function validateAlignment(result) {
    const { alignedSeq1, alignedSeq2, stats, metadata } = result;
    const { gapOpen, gapExtend, gapModel, matrix, customMatch, customMismatch } = metadata;

    let recomputedScore = 0;
    let inGap1 = false;
    let inGap2 = false;

    for (let i = 0; i < alignedSeq1.length; i++) {
        const char1 = alignedSeq1[i];
        const char2 = alignedSeq2[i];

        if (char1 === '-' && char2 === '-') {
            // Should not happen in standard pairwise DP
            continue;
        }

        if (char1 === '-') {
            // Gap in Query
            if (gapModel === 'affine') {
                recomputedScore -= inGap1 ? gapExtend : gapOpen;
            } else if (gapModel === 'ncbi_affine') {
                recomputedScore -= inGap1 ? gapExtend : (gapOpen + gapExtend);
            } else {
                recomputedScore -= gapOpen;
            }
            inGap1 = true;
            inGap2 = false;
        } else if (char2 === '-') {
            // Gap in Subject
            if (gapModel === 'affine') {
                recomputedScore -= inGap2 ? gapExtend : gapOpen;
            } else if (gapModel === 'ncbi_affine') {
                recomputedScore -= inGap2 ? gapExtend : (gapOpen + gapExtend);
            } else {
                recomputedScore -= gapOpen;
            }
            inGap2 = true;
            inGap1 = false;
        } else {
            // Match/Mismatch
            recomputedScore += getMatrixScore(char1, char2, matrix, customMatch, customMismatch);
            inGap1 = false;
            inGap2 = false;
        }
    }

    const diff = Math.abs(recomputedScore - stats.rawScore);
    const isValid = diff <= 0.001;

    return isValid;
}

