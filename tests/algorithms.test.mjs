import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { needlemanWunsch } from '../algorithms/needlemanWunsch.js';
import { smithWaterman } from '../algorithms/smithWaterman.js';
import { blastSeedExtend } from '../algorithms/blastSeedExtend.js';
import { runAlignmentSync } from '../core/alignmentEngine.js';
import { getMatrixScore } from '../core/scoringMatrix.js';
import { validateAlignment } from '../core/alignmentValidator.js';

/**
 * Independently recomputes the alignment score straight from the aligned strings.
 * Enforces exact EMBOSS affine convention: first gap residue = gapOpen, extension = gapExtend.
 */
function recomputeScore(aligned1, aligned2, gapModel, gapOpen, gapExtend, matrixName, customMatch, customMismatch) {
    let score = 0;
    let inGap1 = false;
    let inGap2 = false;

    for (let i = 0; i < aligned1.length; i++) {
        const a = aligned1[i];
        const b = aligned2[i];
        assert.ok(!(a === '-' && b === '-'), 'Double gap column is illegal in pairwise DP');

        if (a === '-') {
            score -= gapModel === 'affine' ? (inGap1 ? gapExtend : gapOpen) : gapOpen;
            inGap1 = true;
            inGap2 = false;
        } else if (b === '-') {
            score -= gapModel === 'affine' ? (inGap2 ? gapExtend : gapOpen) : gapOpen;
            inGap2 = true;
            inGap1 = false;
        } else {
            score += getMatrixScore(a, b, matrixName, customMatch, customMismatch);
            inGap1 = false;
            inGap2 = false;
        }
    }
    return score;
}

describe('DP Algorithms — Exact Score & Traceback Self-Consistency', () => {
    const HBA = 'MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSHGSAQVKGHGKKVADALTNAVAHVDDMPNALSALSDLHAHKLRVDPVNFKLLSHCLLVTLAAHLPAEFTPAVHASLDKFLASVSTVLTSKYR';
    const HBB = 'MVHLTPEEKSAVTALWGKVNVDEVGGEALGRLLVVYPWTQRFFESFGDLSTPDAVMGNPKVKAHGKKVLGAFSDGLAHLDNLKGTFATLSELHCDKLHVDPENFRLLGNVLVCVLAHHFGKEFTPPVQAAYQKVVAGVANALAHKYH';

    it('Needleman-Wunsch (Global Linear) matches exact hand-computed score on DNA', () => {
        const res = runAlignmentSync('GATTACA', 'GCATGCA', 'dna', 'linear', 2, 0, 'BLASTN', 2, -3, 'global', null, null);
        assert.equal(res.alignedSeq1.replace(/-/g, ''), 'GATTACA');
        assert.equal(res.alignedSeq2.replace(/-/g, ''), 'GCATGCA');
        const check = recomputeScore(res.alignedSeq1, res.alignedSeq2, 'linear', 2, 0, 'BLASTN', 2, -3);
        assert.ok(Math.abs(check - res.stats.rawScore) < 1e-9, `Expected ${check}, got ${res.stats.rawScore}`);
        assert.equal(validateAlignment(res), true);
    });

    it('Needleman-Wunsch (Global Affine — EMBOSS parity) matches exact gap penalty formula', () => {
        // Single 1-bp deletion: 7 matches * 5 - 1 gapOpen(10) = 25
        const res = needlemanWunsch('ACGTACGT', 'ACGTCGT', 'affine', 10, 0.5, 'DNAFULL');
        assert.equal(res.dp.rawScore, 25);
        assert.equal(res.tb.alignedSeq1, 'ACGTACGT');
        assert.equal(res.tb.alignedSeq2, 'ACGT-CGT');

        // Single 3-bp internal deletion: 7 matches * 5 - (10 + 2 * 0.5) = 35 - 11 = 24
        const res3 = needlemanWunsch('ACGTAAACGT', 'ACGTCGT', 'affine', 10, 0.5, 'DNAFULL');
        assert.equal(res3.dp.rawScore, 24);
        assert.equal(res3.tb.gaps, 3);
    });

    it('Needleman-Wunsch Global Affine on Protein (BLOSUM62 & PAM250) validates cleanly', () => {
        for (const matrix of ['BLOSUM45', 'BLOSUM50', 'BLOSUM62', 'BLOSUM80', 'BLOSUM90', 'PAM30', 'PAM70', 'PAM250']) {
            const res = runAlignmentSync(HBA, HBB, 'protein', 'affine', 10, 0.5, matrix, undefined, undefined, 'global', null, null, null, { penalizeEndGaps: true, endGapOpen: 10, endGapExtend: 0.5 });
            assert.equal(res.alignedSeq1.replace(/-/g, ''), HBA, `${matrix} dropped query residues`);
            assert.equal(res.alignedSeq2.replace(/-/g, ''), HBB, `${matrix} dropped subject residues`);
            const check = recomputeScore(res.alignedSeq1, res.alignedSeq2, 'affine', 10, 0.5, matrix);
            assert.ok(Math.abs(check - res.stats.rawScore) < 1e-9, `${matrix} mismatch: recomputed=${check}, dp=${res.stats.rawScore}`);
            assert.equal(validateAlignment(res), true);
        }
    });

    it('Smith-Waterman (Local Affine) stops cleanly at zero floor without trailing gaps', () => {
        const res = smithWaterman('QQQHEAGAWGHEEQQQ', 'ZZZPAWHEAEZZZ', 'affine', 10, 0.5, 'BLOSUM62');
        assert.ok(res.dp.rawScore > 0);
        assert.ok(!res.tb.alignedSeq1.startsWith('-'), 'Local alignment must not start with gap');
        assert.ok(!res.tb.alignedSeq2.startsWith('-'), 'Local alignment must not start with gap');
        const check = recomputeScore(res.tb.alignedSeq1, res.tb.alignedSeq2, 'affine', 10, 0.5, 'BLOSUM62');
        assert.ok(Math.abs(check - res.dp.rawScore) < 1e-9, `SW affine mismatch: recomputed=${check}, dp=${res.dp.rawScore}`);
    });

    it('Smith-Waterman (Local Linear) extracts exact conserved motif', () => {
        const res = smithWaterman('TTTTACGTACGTGGGG', 'CCCCACGTACGTAAAA', 'linear', 2, 0, 'BLASTN', 2, -3);
        assert.equal(res.tb.alignedSeq1, 'ACGTACGT');
        assert.equal(res.tb.alignedSeq2, 'ACGTACGT');
        assert.equal(res.dp.rawScore, 16);
    });

    it('BLAST Seed-Extend (NCBI affine 11/1) gives exact 285 on HBA/HBB and records k-mer seed hits', () => {
        const dna = blastSeedExtend('AAAACGTACGTACGTAAA', 'GGGACGTACGTACGTGGG', 'linear', 5, 2, 'BLASTN', 2, -3, null, { wordSize: 11 });
        assert.equal(dna.tb.alignedSeq1, 'ACGTACGTACGT');
        assert.equal(dna.dp.rawScore, 24);
        assert.equal(dna.wordSize, 11);
        assert.equal(dna.seedHits, 2); // Two overlapping 11-mers inside the 12-bp match

        const prot = runAlignmentSync(HBA, HBB, 'protein', 'ncbi_affine', 11, 1, 'BLOSUM62', undefined, undefined, 'blast', null, null, null, { wordSize: 3 });
        assert.equal(prot.stats.rawScore, 285);
        assert.ok(prot.metadata.seedHits > 0);
        assert.equal(validateAlignment(prot), true);
    });

    it('Handles identical sequences with 100% identity and 0 gaps', () => {
        const prot = runAlignmentSync('MKTAYIAKQRQISFVK', 'MKTAYIAKQRQISFVK', 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'global', null, null);
        assert.equal(prot.stats.identity, '100.00');
        assert.equal(prot.stats.gaps, 0);
        assert.equal(prot.stats.rawScore, 77);

        const dna = runAlignmentSync('ACGTACGTACGT', 'ACGTACGTACGT', 'dna', 'affine', 10, 0.5, 'EDNAFULL', undefined, undefined, 'global', null, null);
        assert.equal(dna.stats.identity, '100.00');
        assert.equal(dna.stats.gaps, 0);
        assert.equal(dna.stats.rawScore, 60);
    });

    it('Parameter sweep across gapOpen/gapExtend preserves exact score consistency', () => {
        const s1 = 'ACGTACGTGATTACA';
        const s2 = 'ACGTTTGATTACG';
        for (const gapOpen of [4, 8, 10, 12]) {
            for (const gapExtend of [0.5, 1, 2]) {
                const nw = runAlignmentSync(s1, s2, 'dna', 'affine', gapOpen, gapExtend, 'DNAFULL', undefined, undefined, 'global', null, null);
                const nwCheck = recomputeScore(nw.alignedSeq1, nw.alignedSeq2, 'affine', gapOpen, gapExtend, 'DNAFULL');
                assert.ok(Math.abs(nwCheck - nw.stats.rawScore) < 1e-9, `NW (${gapOpen},${gapExtend}): ${nwCheck} vs ${nw.stats.rawScore}`);

                const sw = runAlignmentSync(s1, s2, 'dna', 'affine', gapOpen, gapExtend, 'DNAFULL', undefined, undefined, 'local', null, null);
                const swCheck = recomputeScore(sw.alignedSeq1, sw.alignedSeq2, 'affine', gapOpen, gapExtend, 'DNAFULL');
                assert.ok(Math.abs(swCheck - sw.stats.rawScore) < 1e-9, `SW (${gapOpen},${gapExtend}): ${swCheck} vs ${sw.stats.rawScore}`);
            }
        }
    });

    it('DNA custom match/mismatch string values never cause string concatenation', () => {
        const res = runAlignmentSync('ACGT', 'ACGT', 'dna', 'linear', '5', '2', 'BLASTN', '2', '-3', 'blast', null, null);
        assert.equal(typeof res.stats.rawScore, 'number');
        assert.equal(res.stats.rawScore, 8);
    });
});
