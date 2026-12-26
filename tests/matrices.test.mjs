import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parsedMatrices } from '../core/scoringMatricesData.js';
import { getMatrixScore } from '../core/scoringMatrix.js';

const ALL_PROTEIN_MATRICES = [
    'BLOSUM45', 'BLOSUM50', 'BLOSUM62', 'BLOSUM80', 'BLOSUM90',
    'PAM30', 'PAM70', 'PAM250'
];
const ALL_DNA_MATRICES = ['BLASTN', 'DNAFULL'];

describe('Substitution Matrices — Symmetry & Integrity', () => {
    for (const name of [...ALL_PROTEIN_MATRICES, ...ALL_DNA_MATRICES]) {
        it(`${name} is completely symmetric with positive diagonal scores`, () => {
            const m = parsedMatrices[name];
            assert.ok(m, `Matrix ${name} should exist in parsedMatrices`);
            const keys = Object.keys(m);
            assert.ok(keys.length >= 5, `${name} should contain standard residues`);

            for (const r of keys) {
                for (const c of keys) {
                    if (m[r][c] !== undefined && m[c] && m[c][r] !== undefined) {
                        assert.equal(
                            m[r][c],
                            m[c][r],
                            `${name}[${r}][${c}]=${m[r][c]} != ${name}[${c}][${r}]=${m[c][r]}`
                        );
                    }
                }
            }

            // Standard amino acids / nucleotides must have positive self-scores
            const stdAlphabet = ALL_PROTEIN_MATRICES.includes(name)
                ? 'ACDEFGHIKLMNPQRSTVWY'.split('')
                : 'ACGT'.split('');
            for (const ch of stdAlphabet) {
                assert.ok(
                    m[ch][ch] > 0,
                    `${name} diagonal (${ch},${ch}) should be positive, got ${m[ch][ch]}`
                );
            }
        });
    }
});

describe('Substitution Matrices — Standard NCBI / EMBOSS Spot Checks', () => {
    it('BLOSUM62 matches canonical NCBI values', () => {
        assert.equal(getMatrixScore('W', 'W', 'BLOSUM62'), 11);
        assert.equal(getMatrixScore('C', 'C', 'BLOSUM62'), 9);
        assert.equal(getMatrixScore('A', 'A', 'BLOSUM62'), 4);
        assert.equal(getMatrixScore('D', 'E', 'BLOSUM62'), 2);
        assert.equal(getMatrixScore('I', 'L', 'BLOSUM62'), 2);
        assert.equal(getMatrixScore('A', 'W', 'BLOSUM62'), -3);
        assert.equal(getMatrixScore('A', '*', 'BLOSUM62'), -4);
    });

    it('BLOSUM45, BLOSUM50, BLOSUM80, BLOSUM90 match canonical diagonal values', () => {
        assert.equal(getMatrixScore('W', 'W', 'BLOSUM45'), 15);
        assert.equal(getMatrixScore('C', 'C', 'BLOSUM50'), 13);
        assert.equal(getMatrixScore('W', 'W', 'BLOSUM80'), 16);
        assert.equal(getMatrixScore('W', 'W', 'BLOSUM90'), 11);
        assert.equal(getMatrixScore('D', 'D', 'BLOSUM90'), 7);
    });

    it('PAM30, PAM70, PAM250 match canonical values', () => {
        assert.equal(getMatrixScore('W', 'W', 'PAM30'), 13);
        assert.equal(getMatrixScore('M', 'M', 'PAM30'), 11);
        assert.equal(getMatrixScore('W', 'W', 'PAM70'), 13);
        assert.equal(getMatrixScore('M', 'M', 'PAM70'), 10);
        assert.equal(getMatrixScore('W', 'W', 'PAM250'), 17);
        assert.equal(getMatrixScore('C', 'C', 'PAM250'), 12);
        assert.equal(getMatrixScore('A', 'A', 'PAM250'), 2);
        assert.equal(getMatrixScore('D', 'E', 'PAM250'), 3);
    });

    it('DNAFULL and EDNAFULL alias return identical EMBOSS DNA scores', () => {
        assert.equal(getMatrixScore('A', 'A', 'DNAFULL'), 5);
        assert.equal(getMatrixScore('A', 'T', 'DNAFULL'), -4);
        assert.equal(getMatrixScore('A', 'A', 'EDNAFULL'), 5);
        assert.equal(getMatrixScore('A', 'T', 'EDNAFULL'), -4);
        assert.equal(getMatrixScore('G', 'R', 'EDNAFULL'), 1);
    });

    it('BLASTN / CUSTOM honors numeric and string custom match/mismatch scores', () => {
        assert.equal(getMatrixScore('A', 'A', 'BLASTN', 2, -3), 2);
        assert.equal(getMatrixScore('A', 'G', 'BLASTN', 2, -3), -3);
        assert.equal(getMatrixScore('A', 'A', 'BLASTN', '5', '-4'), 5);
        assert.equal(getMatrixScore('A', 'C', 'BLASTN', '5', '-4'), -4);
        assert.equal(getMatrixScore('A', 'N', 'BLASTN', 2, -3), 0);
        assert.equal(getMatrixScore('A', 'A', 'CUSTOM', 1, -2), 1);
        assert.equal(getMatrixScore('A', 'T', 'CUSTOM', 1, -2), -2);
    });

    it('Protein matrices ignore stray customMatch/customMismatch values', () => {
        assert.equal(getMatrixScore('W', 'W', 'BLOSUM62', 2, -3), 11);
        assert.equal(getMatrixScore('W', 'W', 'PAM250', 1, -3), 17);
        assert.equal(getMatrixScore('A', 'W', 'BLOSUM62', 2, -3), -3);
    });

    it('IDENTITY matrix returns 1 for match and 0 for mismatch', () => {
        assert.equal(getMatrixScore('A', 'A', 'IDENTITY'), 1);
        assert.equal(getMatrixScore('A', 'T', 'IDENTITY'), 0);
    });

    it('Normalizes RNA uracil (U) to thymine (T) for nucleotide matrices', () => {
        assert.equal(getMatrixScore('U', 'U', 'EDNAFULL'), 5);
        assert.equal(getMatrixScore('U', 'T', 'DNAFULL'), 5);
        assert.equal(getMatrixScore('U', 'A', 'DNAFULL'), -4);
        assert.equal(getMatrixScore('U', 'T', 'BLASTN', 2, -3), 2);
        assert.equal(getMatrixScore('U', 'G', 'CUSTOM', 1, -2), -2);
    });

    it('Handles ambiguous IUPAC codes cleanly', () => {
        // R = [A, G] vs A => avg(2, -3) = -0.5 => rounded -0
        const rVsA = getMatrixScore('R', 'A', 'BLASTN', 2, -3);
        assert.equal(Number.isFinite(rVsA), true);
        // B = [N, D] vs N in BLOSUM62 => avg(6, 1) = 3.5 => 4
        assert.equal(getMatrixScore('B', 'N', 'BLOSUM62'), 4);
    });
});
