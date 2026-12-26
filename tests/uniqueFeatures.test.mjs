import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compareAllModes, compareMatrices, formatComparisonMarkdown, formatComparisonCSV } from '../core/comparisonEngine.js';
import { explainDPCell } from '../core/cellInspector.js';
import { buildShareHash, parseShareHash } from '../core/shareLink.js';
import { runAlignmentSync } from '../core/alignmentEngine.js';

const HBA = 'MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSHGSAQVKGHGKKVADALTNAVAHVDDMPNALSALSDLHAHKLRVDPVNFKLLSHCLLVTLAAHLPAEFTPAVHASLDKFLASVSTVLTSKYR';
const HBB = 'MVHLTPEEKSAVTALWGKVNVDEVGGEALGRLLVVYPWTQRFFESFGDLSTPDAVMGNPKVKAHGKKVLGAFSDGLAHLDNLKGTFATLSELHCDKLHVDPENFRLLGNVLVCVLAHHFGKEFTPPVQAAYQKVVAGVANALAHKYH';

describe('Compare All Showdown & Matrix Sweep (Phase 1)', () => {
    it('compareAllModes runs EMBOSS free/penalized, local water, and NCBI BLASTP side-by-side', () => {
        const cmp = compareAllModes(HBA, HBB, 'protein', { wordSize: 3 });
        assert.equal(cmp.rows.length, 4);
        assert.equal(cmp.rows[0].rawScore, 292.5);
        assert.equal(cmp.rows[0].penalizeEndGaps, false);
        assert.equal(cmp.rows[1].rawScore, 292.5);
        assert.equal(cmp.rows[1].penalizeEndGaps, true);
        assert.equal(cmp.rows[2].rawScore, 293.5);
        assert.equal(cmp.rows[2].similarity, '60.69');
        assert.equal(cmp.rows[3].rawScore, 285);
        assert.ok(cmp.rows[3].seedHits > 0);
        assert.ok(cmp.elapsedMs >= 0);

        const md = formatComparisonMarkdown(cmp);
        assert.ok(md.includes('### BioAlign-Pro Comparison (PROTEIN'));
        assert.ok(md.includes('293.5'));
        assert.ok(md.includes('285'));

        const csv = formatComparisonCSV(cmp);
        assert.ok(csv.startsWith('Mode,Engine,Matrix,'));
        assert.equal(csv.trim().split('\n').length, 5);
    });

    it('compareAllModes uses default DNA wordSize=11 (40 seeds on 146bp TP53, never 538)', () => {
        const d1 = 'ATGGACTATTCCTGAGTCTCCAGGTGAAATAGTGCCAACAATAAAAACTATCCCCCAGGCCCTCTCATCTAATCCTGTGAAAACCCAGGTCCAGGAGGCTTTCCAACTCCCACATCAGGCAACTCAAAACCTGGACCCTGCTTCTA';
        const d2 = 'ATGGATTATTCCTGAGTCCCAAGGTGAAATAGTGCGAACAATGAAGACTATCCCCCAAGCCCTCTCACCTAATCCCGTGAAAACCCAGGTCCAGGAGGCTTTCCAACTCCCACACCAGGCAACTCAAAACATGGACTCTTCTTCTA';
        const dnaCmp = compareAllModes(d1, d2, 'dna');
        const blastRow = dnaCmp.rows[3];
        assert.equal(blastRow.rawScore, 227);
        assert.equal(blastRow.seedHits, 40);
    });

    it('compareMatrices sweeps protein and DNA matrices cleanly', () => {
        const prot = compareMatrices(HBA, HBB, 'protein', 'local');
        assert.equal(prot.rows.length, 5);
        assert.ok(prot.rows.every((r) => Number.isFinite(r.rawScore)));

        const dna = compareMatrices('ATGGACTATTCCTGAGTCTCCAGG', 'ATGGATTATTCCTGAGTCCCAAGG', 'dna', 'local');
        assert.equal(dna.rows.length, 2);
        assert.equal(dna.rows[0].matrix, 'EDNAFULL');
        assert.equal(dna.rows[1].matrix, 'BLASTN');
    });
});

describe('DP Cell Math Inspector (Phase 2)', () => {
    it('explains origin, diagonal, and out-of-bounds cells accurately', () => {
        const res = runAlignmentSync('ACGT', 'ACAT', 'dna', 'affine', 10, 0.5, 'DNAFULL', undefined, undefined, 'local', null, null);

        const origin = explainDPCell(res, 0, 0);
        assert.equal(origin.formula, 'H(0, 0) = 0');
        assert.equal(origin.cellScore, 0);

        const firstMatch = explainDPCell(res, 1, 1);
        assert.equal(firstMatch.char1, 'A');
        assert.equal(firstMatch.char2, 'A');
        assert.equal(firstMatch.substitutionScore, 5);
        assert.equal(firstMatch.cellScore, 5);
        assert.equal(firstMatch.onOptimalPath, true);
        assert.ok(firstMatch.formula.includes('S(A, A) [5]'));

        assert.equal(explainDPCell(res, 99, 99), null);
    });
});

describe('Zero-Backend Shareable Permalinks (Phase 4)', () => {
    it('round-trips non-sensitive params and public NCBI accessions safely', () => {
        const hash = buildShareHash({
            algo: 'compare',
            seqType: 'protein',
            matrix: 'BLOSUM62',
            gapMath: 'affine',
            gapOpen: 10,
            gapExtend: 0.5,
            penalizeEndGaps: false,
            queryAcc: 'np_000549.1',
            subjectAcc: 'NP_000509.1'
        });
        assert.ok(hash.includes('compare=1'));
        assert.ok(hash.includes('q=NP_000549.1'));

        const parsed = parseShareHash(hash);
        assert.equal(parsed.compare, true);
        assert.equal(parsed.seqType, 'protein');
        assert.equal(parsed.matrix, 'BLOSUM62');
        assert.equal(parsed.gapOpen, 10);
        assert.equal(parsed.gapExtend, 0.5);
        assert.equal(parsed.penalizeEndGaps, false);
        assert.equal(parsed.queryAcc, 'NP_000549.1');
        assert.equal(parsed.subjectAcc, 'NP_000509.1');
    });

    it('rejects raw pasted sequences from ever appearing in share URLs', () => {
        const hash = buildShareHash({
            algo: 'global',
            seqType: 'protein',
            queryAcc: HBA // 142 aa sequence must be stripped!
        });
        assert.ok(!hash.includes('MVLSP'));
    });
});
