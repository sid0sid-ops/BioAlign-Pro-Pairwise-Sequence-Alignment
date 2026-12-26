import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getKAParams, isStatsValid, computeBitScore, computeEValue, computeEffectiveSearchSpace, solveDnaKarlinParams, calculateStatistics } from '../metrics/blastStatistics.js';
import { escapeHtml } from '../core/htmlEscape.js';
import { KARLIN_PARAMS, calculateBitScore, calculateEValue } from '../metrics/karlinParams.js';
import { calculateIdentity, calculateIdentityFromAlignment } from '../metrics/identityCalculator.js';
import { calculateSimilarity } from '../metrics/similarityCalculator.js';
import { calculateGapPercentage, calculateMismatches, analyzeGaps } from '../metrics/gapStatistics.js';
import { jukesCantorDistance, poissonDistance, computeEvolutionaryDistance } from '../metrics/phylogenetics.js';
import { runAlignmentSync } from '../core/alignmentEngine.js';

describe('Karlin-Altschul & BLAST Statistics', () => {
    it('returns published NCBI parameters for BLOSUM62, BLASTN (+2/-3, +1/-2) and EDNAFULL (+5/-4)', () => {
        const ka = getKAParams('BLOSUM62', 11, 1);
        assert.deepEqual(ka, { lambda: 0.267, K: 0.041, H: 0.14 });

        assert.equal(getKAParams('EDNAFULL', 10, 0.5).lambda, 0.1915);
        assert.equal(getKAParams('BLASTN', 5, 2, 2, -3).lambda, 0.625);
        assert.equal(getKAParams('BLASTN', 5, 2, 1, -2).lambda, 1.28);
        assert.ok(solveDnaKarlinParams(3, -5).lambda > 0);
        assert.equal(solveDnaKarlinParams(5, -1), null); // expected score >= 0 is invalid

        // Short sequences (K*m*n = 0.656 < 1) must not inflate effective search space beyond m * n
        assert.equal(computeEffectiveSearchSpace(4, 4, 0.041, 0.14), 16);
        assert.equal(escapeHtml('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
        assert.ok(KARLIN_PARAMS.EDNAFULL);
    });

    it('computes accurate Bit Score and E-value', () => {
        const ka = getKAParams('BLOSUM62', 11, 1);
        const bs = computeBitScore(100, ka.lambda, ka.K);
        assert.ok(Math.abs(bs - 43.13) < 0.05, `Expected ~43.13, got ${bs}`);

        const ev = computeEValue(bs, 100, 1000, ka.K, ka.H);
        assert.ok(ev > 0 && ev < 1e-6, `Expected very small E-value, got ${ev}`);

        const legacyBs = calculateBitScore(100, KARLIN_PARAMS.BLOSUM62);
        const legacyEv = calculateEValue(100, 100, 1000, KARLIN_PARAMS.BLOSUM62);
        assert.ok(legacyBs > 0 && legacyEv > 0);
    });

    it('disables KA stats for global alignment and enables them for local affine & BLAST linear', () => {
        assert.equal(isStatsValid('affine', 'global', 'BLOSUM62', 10, 0.5).valid, false);
        assert.equal(isStatsValid('affine', 'local', 'BLOSUM62', 10, 0.5).valid, true);
        assert.equal(isStatsValid('linear', 'blast', 'BLASTN', 5, 2).valid, true);

        const globalRes = runAlignmentSync('MVLSPADKTNVKAAWGK', 'MVLSPADKTNVKAAWGK', 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'global', null, null);
        assert.equal(globalRes.stats.statsAvailable, false);
        assert.equal(globalRes.stats.bitScore, null);

        const localRes = runAlignmentSync('MVLSPADKTNVKAAWGK', 'MVLSPADKTNVKAAWGK', 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'local', null, null);
        assert.equal(localRes.stats.statsAvailable, true);
        assert.ok(localRes.stats.bitScore > 0);
        assert.ok(Number.isFinite(localRes.stats.eValue));

        const statsObj = calculateStatistics(100, 150, 200, 'BLOSUM62', 11, 1);
        assert.ok(statsObj && Number(statsObj.bitScore) > 0);
    });
});

describe('Identity, Similarity, Gap & Phylogenetic Metrics', () => {
    it('calculates identity accurately', () => {
        assert.equal(calculateIdentity(8, 10), '80.00');
        assert.equal(calculateIdentity(0, 0), '0.00');
        const detailed = calculateIdentityFromAlignment('ACGT', 'ACAT');
        assert.equal(detailed.matches, 3);
        assert.equal(detailed.identity, '75.00');
    });

    it('calculates protein similarity using official EMBOSS/NCBI denominator (total alignment length)', () => {
        // D vs E in BLOSUM62 has score +2 (positive/similar), A vs W is -3
        assert.equal(calculateSimilarity('DA', 'EW', 'BLOSUM62'), '50.00');
        // With 2 gap columns: total length = 4, positives = 1 => 25.00% (EMBOSS/NCBI official)
        assert.equal(calculateSimilarity('D-A-', 'E-W-', 'BLOSUM62', true), '25.00');
        // Optional non-gap mode: 1 / 2 => 50.00%
        assert.equal(calculateSimilarity('D-A-', 'E-W-', 'BLOSUM62', false), '50.00');

        const HBA = 'MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSHGSAQVKGHGKKVADALTNAVAHVDDMPNALSALSDLHAHKLRVDPVNFKLLSHCLLVTLAAHLPAEFTPAVHASLDKFLASVSTVLTSKYR';
        const HBB = 'MVHLTPEEKSAVTALWGKVNVDEVGGEALGRLLVVYPWTQRFFESFGDLSTPDAVMGNPKVKAHGKKVLGAFSDGLAHLDNLKGTFATLSELHCDKLHVDPENFRLLGNVLVCVLAHHFGKEFTPPVQAAYQKVVAGVANALAHKYH';
        const glob = runAlignmentSync(HBA, HBB, 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'global', null, null);
        assert.equal(glob.similarity_percent, '60.40'); // 90/149 matches official EMBOSS 60.4%
        const loc = runAlignmentSync(HBA, HBB, 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'local', null, null);
        assert.equal(loc.similarity_percent, '60.69'); // 88/145 matches official EMBOSS 60.7%
    });

    it('analyzes gap blocks and mismatches accurately', () => {
        assert.equal(calculateGapPercentage(2, 10), '20.00');
        assert.equal(calculateMismatches(10, 6, 2), 2);
        const gapInfo = analyzeGaps('AC--GT---A');
        assert.equal(gapInfo.totalGaps, 5);
        assert.equal(gapInfo.gapBlocks, 2);
        assert.equal(gapInfo.avgGapLength, '2.50');
    });

    it('computes Jukes-Cantor and Poisson distances and guards saturation', () => {
        assert.equal(jukesCantorDistance(1.0), 0);
        assert.equal(jukesCantorDistance(0.2), '∞ (Saturation)');
        assert.ok(jukesCantorDistance(0.8) > 0);

        assert.equal(poissonDistance(1.0), 0);
        assert.equal(poissonDistance(0.0), '∞ (Saturation)');
        assert.ok(poissonDistance(0.7) > 0);

        assert.equal(computeEvolutionaryDistance(0.9, 'dna').model, 'Jukes-Cantor');
        assert.equal(computeEvolutionaryDistance(0.9, 'protein').model, 'Poisson');
    });
});
