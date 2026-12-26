import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runAlignmentSync } from '../core/alignmentEngine.js';
import { getState, updateState } from '../ui/state.js';
import { getDerivedUIState } from '../ui/rulesEngine.js';
import { formatEmbossTXT, formatAlignmentCSV, formatAlignmentJSON } from '../export/embossFormatter.js';
import { formatAlignmentFASTA } from '../export/fastaExport.js';

const HBA = 'MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSHGSAQVKGHGKKVADALTNAVAHVDDMPNALSALSDLHAHKLRVDPVNFKLLSHCLLVTLAAHLPAEFTPAVHASLDKFLASVSTVLTSKYR';
const HBB = 'MVHLTPEEKSAVTALWGKVNVDEVGGEALGRLLVVYPWTQRFFESFGDLSTPDAVMGNPKVKAHGKKVLGAFSDGLAHLDNLKGTFATLSELHCDKLHVDPENFRLLGNVLVCVLAHHFGKEFTPPVQAAYQKVVAGVANALAHKYH';

describe('EMBOSS End-Gap Penalty Parity (penalizeEndGaps)', () => {
    it('Global affine with penalizeEndGaps=false leaves terminal overhangs unpenalized (EMBOSS -endweight false)', () => {
        // Core ACGTACGT (8 matches * 5 = 40), flanking CC/GG overhangs cost 0 when end gaps are free
        const resFree = runAlignmentSync(
            'CCCCACGTACGTGGGG', 'ACGTACGT', 'dna', 'affine', 10, 0.5, 'DNAFULL',
            undefined, undefined, 'global', null, null, null,
            { penalizeEndGaps: false, endGapOpen: 10, endGapExtend: 0.5 }
        );
        const resPen = runAlignmentSync(
            'CCCCACGTACGTGGGG', 'ACGTACGT', 'dna', 'affine', 10, 0.5, 'DNAFULL',
            undefined, undefined, 'global', null, null, null,
            { penalizeEndGaps: true, endGapOpen: 10, endGapExtend: 0.5 }
        );
        assert.equal(resFree.stats.rawScore, 40);
        assert.equal(resFree.metadata.penalizeEndGaps, false);
        // Penalized terminal gaps: 40 - 2 * (10 + 3 * 0.5) = 40 - 23 = 17
        assert.equal(resPen.stats.rawScore, 17);
        assert.equal(resPen.metadata.penalizeEndGaps, true);
    });

    it('Global affine on HBA_HUMAN vs HBB_HUMAN matches exact EMBOSS score (292.5)', () => {
        const res = runAlignmentSync(
            HBA, HBB, 'protein', 'affine', 10, 0.5, 'BLOSUM62',
            undefined, undefined, 'global', null, null, null,
            { penalizeEndGaps: true, endGapOpen: 10, endGapExtend: 0.5 }
        );
        assert.equal(res.stats.rawScore, 292.5);
        assert.equal(res.metadata.penalizeEndGaps, true);
    });

    it('endGaps control is visible in global affine and hidden in local mode', () => {
        updateState('SET_SEQUENCE_TYPE', 'protein');
        updateState('SET_ALIGNMENT_TYPE', 'global');
        assert.equal(getDerivedUIState(getState()).visibility.endGaps, true);

        updateState('SET_ALIGNMENT_TYPE', 'local');
        assert.equal(getDerivedUIState(getState()).visibility.endGaps, false);
    });
});

describe('DP Heatmap Matrix Integrity & Export Formats', () => {
    it('DP matrix dimensions and tracePath coordinates are exact and in bounds', () => {
        const res = runAlignmentSync(HBA, HBB, 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'local', null, null);
        const { H, n, m, maxI, maxJ } = res.dp;
        assert.equal(n, HBA.length);
        assert.equal(m, HBB.length);
        assert.equal(H.length, (n + 1) * (m + 1));
        assert.equal(H[maxI * (m + 1) + maxJ], res.stats.rawScore);

        assert.ok(res.tracePath.length > 0);
        for (const [i, j] of res.tracePath) {
            assert.ok(i >= 0 && i <= n && j >= 0 && j <= m, `Out of bounds trace coord: (${i},${j})`);
        }
    });

    it('TXT, CSV, JSON & FASTA exports omit null KA stats in global mode and compute true coverage', () => {
        const res = runAlignmentSync(
            HBA, HBB, 'protein', 'affine', 10, 0.5, 'BLOSUM62',
            undefined, undefined, 'global', null, null, null,
            { penalizeEndGaps: false, endGapOpen: 10, endGapExtend: 0.5 }
        );
        const names = { s1Name: 'HBA_HUMAN', s2Name: 'HBB_HUMAN' };

        const txt = formatEmbossTXT(res, names).content;
        assert.ok(txt.includes('# Score: 292.5'));
        assert.ok(txt.includes('#    -endweight false'));
        assert.ok(!txt.includes('Bit_Score: null'));
        assert.ok(!txt.includes('E_Value: null'));
        assert.ok(txt.includes('# Query_Coverage: 100.0%'));
        assert.ok(txt.includes('# Subject_Coverage: 100.0%'));

        const csv = formatAlignmentCSV(res, names).content;
        assert.ok(csv.includes('Score,292.5'));
        assert.ok(!csv.includes('null'));
        assert.ok(csv.includes('Query_Coverage %,100.0'));

        const json = formatAlignmentJSON(res, names).data;
        assert.equal(json.parameters.penalize_end_gaps, false);
        assert.equal(json.statistics.score, 292.5);
        assert.equal(json.statistics.query_coverage_percent, 100.0);
        assert.equal('bit_score' in json.statistics, false);

        const fasta = formatAlignmentFASTA(res, names).content;
        assert.ok(fasta.includes('>HBA_HUMAN'));
        assert.ok(fasta.includes('[Score: 292.5]'));
        assert.ok(!fasta.includes('Bit-Score:'));
    });

    it('Local exports include raw sequence lengths, true sub-100% coverage, and valid KA stats', () => {
        const q = 'WWWWW' + 'MVLSPADKTNVKAAWGKV' + 'YYYYY';
        const s = 'PPPPP' + 'MVLSPADKTNVKAAWGKV' + 'DDDDD';
        const res = runAlignmentSync(q, s, 'protein', 'affine', 10, 0.5, 'BLOSUM62', undefined, undefined, 'local', null, null);

        const json = formatAlignmentJSON(res, { s1Name: 'Q', s2Name: 'S' }).data;
        assert.equal(json.statistics.sequence_1_length, q.length);
        assert.equal(json.statistics.sequence_2_length, s.length);
        assert.ok(json.statistics.query_coverage_percent < 100);
        assert.ok(Number.isFinite(json.statistics.bit_score) && json.statistics.bit_score > 0);
        assert.ok(Number.isFinite(json.statistics.e_value));

        const txt = formatEmbossTXT(res, { s1Name: 'Q', s2Name: 'S' }).content;
        assert.ok(txt.includes('# Bit_Score:'));
        assert.ok(txt.includes('# E_Value:'));
    });
});
