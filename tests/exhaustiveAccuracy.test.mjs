import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runAlignmentSync } from '../core/alignmentEngine.js';
import { getMatrixScore } from '../core/scoringMatrix.js';

function referenceDP(s1, s2, isLocal, gm, go, ge, mat, cm, cmm, penEnd) {
    const n = s1.length;
    const m = s2.length;
    if (gm === 'linear') {
        const H = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
        for (let i = 1; i <= n; i++) H[i][0] = isLocal ? 0 : -i * go;
        for (let j = 1; j <= m; j++) H[0][j] = isLocal ? 0 : -j * go;
        let best = 0;
        for (let i = 1; i <= n; i++) {
            for (let j = 1; j <= m; j++) {
                const sc = getMatrixScore(s1[i - 1], s2[j - 1], mat, cm, cmm);
                let v = Math.max(H[i - 1][j - 1] + sc, H[i - 1][j] - go, H[i][j - 1] - go);
                if (isLocal && v < 0) v = 0;
                H[i][j] = v;
                if (isLocal && v > best) best = v;
            }
        }
        return isLocal ? best : H[n][m];
    }

    const openCost = gm === 'ncbi_affine' ? go + ge : go;
    const M = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(-Infinity));
    const Ix = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(-Infinity));
    const Iy = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(-Infinity));
    M[0][0] = 0;
    for (let i = 1; i <= n; i++) {
        if (isLocal) M[i][0] = 0;
        else Ix[i][0] = penEnd ? -(openCost + (i - 1) * ge) : 0;
    }
    for (let j = 1; j <= m; j++) {
        if (isLocal) M[0][j] = 0;
        else Iy[0][j] = penEnd ? -(openCost + (j - 1) * ge) : 0;
    }
    let best = 0;
    for (let i = 1; i <= n; i++) {
        for (let j = 1; j <= m; j++) {
            const sc = getMatrixScore(s1[i - 1], s2[j - 1], mat, cm, cmm);
            let prev = Math.max(M[i - 1][j - 1], Ix[i - 1][j - 1], Iy[i - 1][j - 1]);
            if (isLocal && prev < 0) prev = 0;
            M[i][j] = prev + sc;
            const tx = !isLocal && j === m;
            const ty = !isLocal && i === n;
            Ix[i][j] = Math.max(
                M[i - 1][j] - (tx ? (penEnd ? openCost : 0) : openCost),
                Ix[i - 1][j] - (tx ? (penEnd ? ge : 0) : ge)
            );
            Iy[i][j] = Math.max(
                M[i][j - 1] - (ty ? (penEnd ? openCost : 0) : openCost),
                Iy[i][j - 1] - (ty ? (penEnd ? ge : 0) : ge)
            );
            if (isLocal) best = Math.max(best, M[i][j], Ix[i][j], Iy[i][j]);
        }
    }
    return isLocal ? best : Math.max(M[n][m], Ix[n][m], Iy[n][m]);
}

function assertCase(label, s1, s2, st, gm, go, ge, mat, cm, cmm, algo, penEnd = false) {
    const isLocal = algo !== 'global';
    const res = runAlignmentSync(s1, s2, st, gm, go, ge, mat, cm, cmm, algo, null, null, null, {
        penalizeEndGaps: penEnd,
        endGapOpen: go,
        endGapExtend: ge
    });
    const exp = referenceDP(s1, s2, isLocal, gm, go, ge, mat, cm, cmm, penEnd);
    assert.ok(Math.abs(res.stats.rawScore - exp) < 1e-9, `${label}: got ${res.stats.rawScore}, expected ${exp}`);

    const a1 = res.alignedSeq1;
    const a2 = res.alignedSeq2;
    assert.equal(a1.length, a2.length, `${label}: aligned length mismatch`);
    if (!isLocal) {
        assert.equal(a1.replace(/-/g, ''), s1, `${label}: dropped query residues`);
        assert.equal(a2.replace(/-/g, ''), s2, `${label}: dropped subject residues`);
    }
    let matches = 0;
    let gaps = 0;
    for (let k = 0; k < a1.length; k++) {
        assert.ok(!(a1[k] === '-' && a2[k] === '-'), `${label}: illegal double-gap at ${k}`);
        if (a1[k] === '-' || a2[k] === '-') gaps++;
        else if (a1[k] === a2[k]) matches++;
    }
    assert.equal(res.additional_metrics.matches, matches, `${label}: matches count mismatch`);
    assert.equal(res.stats.gaps, gaps, `${label}: gaps count mismatch`);
    const expId = a1.length > 0 ? ((matches / a1.length) * 100).toFixed(2) : '0.00';
    assert.equal(res.stats.identity, expId, `${label}: identity mismatch`);
}

describe('Exhaustive 288-Case Accuracy & Metric Suite', () => {
    it('All 8 protein matrices x 8 mode/gap variants (64 cases) match reference DP and metrics', () => {
        const protMats = ['BLOSUM45', 'BLOSUM50', 'BLOSUM62', 'BLOSUM80', 'BLOSUM90', 'PAM30', 'PAM70', 'PAM250'];
        const p1 = 'HEAGAWGHEE';
        const p2 = 'PAWHEAE';
        for (const mat of protMats) {
            for (const [algo, gm, go, ge, pen] of [
                ['global', 'affine', 10, 0.5, false],
                ['global', 'affine', 10, 0.5, true],
                ['global', 'ncbi_affine', 11, 1, true],
                ['global', 'linear', 8, 0, true],
                ['local', 'affine', 10, 0.5, false],
                ['local', 'ncbi_affine', 11, 1, false],
                ['local', 'linear', 8, 0, false],
                ['blast', 'ncbi_affine', 11, 1, false]
            ]) {
                assertCase(`${mat}_${algo}_${gm}`, p1, p2, 'protein', gm, go, ge, mat, undefined, undefined, algo, pen);
            }
        }
    });

    it('All DNA matrices & custom reward/penalty schemes x 6 modes (48 cases) match reference DP and metrics', () => {
        const d1 = 'GATTACAGGCATGCT';
        const d2 = 'GCATGCTGATTACA';
        const schemes = [
            ['DNAFULL', undefined, undefined],
            ['EDNAFULL', undefined, undefined],
            ['IDENTITY', undefined, undefined],
            ['BLASTN', 2, -3],
            ['BLASTN', 1, -2],
            ['BLASTN', 1, -3],
            ['BLASTN', 3, -5],
            ['BLASTN', 5, -4]
        ];
        for (const [mat, cm, cmm] of schemes) {
            for (const [algo, gm, go, ge, pen] of [
                ['global', 'affine', 10, 0.5, false],
                ['global', 'affine', 10, 0.5, true],
                ['global', 'ncbi_affine', 5, 2, true],
                ['global', 'linear', 4, 0, true],
                ['local', 'affine', 10, 0.5, false],
                ['blast', 'ncbi_affine', 5, 2, false]
            ]) {
                assertCase(`${mat}_${algo}_${gm}`, d1, d2, 'dna', gm, go, ge, mat, cm, cmm, algo, pen);
            }
        }
    });

    it('All 22 biological & structural edge cases x 8 modes (176 cases) match reference DP and metrics', () => {
        const edges = [
            ['identical_prot', 'MKTAYIAK', 'MKTAYIAK', 'protein', 'BLOSUM62'],
            ['identical_dna', 'ACGTACGTACGT', 'ACGTACGTACGT', 'dna', 'EDNAFULL'],
            ['rna_vs_dna', 'ACGUACGU', 'ACGTACGT', 'dna', 'EDNAFULL'],
            ['no_homology_dna', 'AAAA', 'CCCC', 'dna', 'EDNAFULL'],
            ['no_homology_prot', 'WWWW', 'DDDD', 'protein', 'BLOSUM62'],
            ['len_1x1_match', 'W', 'W', 'protein', 'BLOSUM62'],
            ['len_1x1_mismatch', 'W', 'D', 'protein', 'BLOSUM62'],
            ['len_1x10', 'A', 'TTTTACGTAA', 'dna', 'EDNAFULL'],
            ['len_10x1', 'TTTTACGTAA', 'A', 'dna', 'EDNAFULL'],
            ['leading_overhang', 'CCCCCCACGTACGT', 'ACGTACGT', 'dna', 'EDNAFULL'],
            ['trailing_overhang', 'ACGTACGTTTTTTT', 'ACGTACGT', 'dna', 'EDNAFULL'],
            ['both_overhangs', 'CCCCCCACGTACGTGGGGGG', 'ACGTACGT', 'dna', 'EDNAFULL'],
            ['single_del', 'ACGTACGT', 'ACGTCGT', 'dna', 'EDNAFULL'],
            ['multi_del_5', 'ACGTGGGGGTACGT', 'ACGTTACGT', 'dna', 'EDNAFULL'],
            ['multi_ins_5', 'ACGTTACGT', 'ACGTGGGGGTACGT', 'dna', 'EDNAFULL'],
            ['homopolymer', 'AAAAAAAAAAAA', 'AAAA', 'dna', 'EDNAFULL'],
            ['iupac_dna', 'ACGTRYSWKMBDHVN', 'ACGTACGTTACGTAC', 'dna', 'EDNAFULL'],
            ['iupac_prot', 'ACDEFGBZX*', 'ACDEFGNDQA', 'protein', 'BLOSUM62'],
            ['unequal_5x60', 'MVLSP', 'MVLSP'.repeat(12), 'protein', 'BLOSUM62'],
            ['unequal_60x5', 'MVLSP'.repeat(12), 'MVLSP', 'protein', 'BLOSUM62'],
            ['hba_vs_hbb', 'MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSHGSAQVKGHGKKVADALTNAVAHVDDMPNALSALSDLHAHKLRVDPVNFKLLSHCLLVTLAAHLPAEFTPAVHASLDKFLASVSTVLTSKYR', 'MVHLTPEEKSAVTALWGKVNVDEVGGEALGRLLVVYPWTQRFFESFGDLSTPDAVMGNPKVKAHGKKVLGAFSDGLAHLDNLKGTFATLSELHCDKLHVDPENFRLLGNVLVCVLAHHFGKEFTPPVQAAYQKVVAGVANALAHKYH', 'protein', 'BLOSUM62'],
            ['tp53_dna', 'ATGGACTATTCCTGAGTCTCCAGGTGAAATAGTGCCAACAATAAAAACTATCCCCCAGGCCCTCTCATCTAATCCTGTGAAA', 'ATGGATTATTCCTGAGTCCCAAGGTGAAATAGTGCGAACAATGAAGACTATCCCCCAAGCCCTCTCACCTAATCCCGTGAAA', 'dna', 'EDNAFULL']
        ];
        for (const [name, s1, s2, st, mat] of edges) {
            for (const [algo, gm, go, ge, pen] of [
                ['global', 'affine', 10, 0.5, false],
                ['global', 'affine', 10, 0.5, true],
                ['global', 'ncbi_affine', 11, 1, true],
                ['global', 'affine', 1, 0.1, true],
                ['global', 'affine', 20, 5, true],
                ['local', 'affine', 10, 0.5, false],
                ['local', 'ncbi_affine', 11, 1, false],
                ['blast', 'ncbi_affine', 5, 2, false]
            ]) {
                assertCase(`${name}_${algo}_${gm}`, s1, s2, st, gm, go, ge, mat, undefined, undefined, algo, pen);
            }
        }
    });
});
