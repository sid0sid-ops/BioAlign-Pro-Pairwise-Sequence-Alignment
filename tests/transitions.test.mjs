import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getState, updateState } from '../ui/state.js';
import { getDerivedUIState } from '../ui/rulesEngine.js';
import { modeConfigs, determineMode } from '../ui/modeConfigs.js';
import { runAlignmentSync } from '../core/alignmentEngine.js';

const DNA_1 = 'ATGGACTATTCCTGAGTCTCCAGGTGAAATAGTGCCAACAATAAAAACTATCCCCCAGGCCCTCTCATCTAATCCTGTGAAA';
const DNA_2 = 'ATGGATTATTCCTGAGTCCCAAGGTGAAATAGTGCGAACAATGAAGACTATCCCCCAAGCCCTCTCACCTAATCCCGTGAAA';
const PROT_1 = 'MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSHGSAQVKGHG';
const PROT_2 = 'MVHLTPEEKSAVTALWGKVNVDEVGGEALGRLLVVYPWTQRFFESFGDLSTPDAVMGNPK';

describe('State Transitions — Algorithm & Sequence Type Switching', () => {
    it('Protein -> DNA in Global mode switches matrix to DNAFULL and runs cleanly', () => {
        updateState('SET_ALIGNMENT_TYPE', 'global');
        updateState('SET_SEQUENCE_TYPE', 'protein');
        assert.equal(getState().parameters.matrix, 'BLOSUM62');

        updateState('SET_SEQUENCE_TYPE', 'dna');
        const st = getState();
        assert.equal(st.sequenceType, 'dna');
        assert.equal(st.parameters.matrix, 'DNAFULL');
        assert.equal(st.parameters.wordSize, 11);
        assert.equal(st.gapMode, 'affine');

        const derived = getDerivedUIState(st);
        assert.equal(derived.visibility.dnaMatrices, true);
        assert.equal(derived.visibility.proteinMatrices, false);

        const res = runAlignmentSync(DNA_1, DNA_2, st.sequenceType, st.gapMode, st.parameters.gapOpen, st.parameters.gapExtend, st.parameters.matrix, undefined, undefined, st.alignmentType, null, null);
        assert.ok(res.stats.rawScore > 0);
        assert.equal(res.metadata.algorithm, 'dna_needle');
    });

    it('DNA -> Protein in Global mode switches matrix to BLOSUM62 and runs cleanly', () => {
        updateState('SET_SEQUENCE_TYPE', 'dna');
        updateState('SET_SEQUENCE_TYPE', 'protein');
        const st = getState();
        assert.equal(st.sequenceType, 'protein');
        assert.equal(st.parameters.matrix, 'BLOSUM62');
        assert.equal(st.scoringMode, 'MATRIX');

        const derived = getDerivedUIState(st);
        assert.equal(derived.visibility.proteinMatrices, true);
        assert.equal(derived.visibility.dnaMatrices, false);

        const res = runAlignmentSync(PROT_1, PROT_2, st.sequenceType, st.gapMode, st.parameters.gapOpen, st.parameters.gapExtend, st.parameters.matrix, undefined, undefined, st.alignmentType, null, null);
        assert.ok(Number.isFinite(res.stats.rawScore));
        assert.equal(res.metadata.algorithm, 'protein_needle');
    });

    it('Global -> Local -> BLAST -> Global resets gapMode and matrices correctly for DNA', () => {
        updateState('SET_SEQUENCE_TYPE', 'dna');
        updateState('SET_ALIGNMENT_TYPE', 'global');
        assert.equal(getState().gapMode, 'affine');
        assert.equal(getState().parameters.matrix, 'DNAFULL');

        updateState('SET_ALIGNMENT_TYPE', 'local');
        assert.equal(getState().gapMode, 'affine');
        assert.equal(getState().parameters.matrix, 'DNAFULL');
        assert.equal(getDerivedUIState(getState()).locks.gapMode, true);

        updateState('SET_ALIGNMENT_TYPE', 'blast');
        assert.equal(getState().gapMode, 'ncbi_affine');
        assert.equal(getState().parameters.matrix, 'BLASTN');
        assert.equal(getDerivedUIState(getState()).locks.gapMode, true);
        assert.equal(getDerivedUIState(getState()).visibility.wordSize, true);

        // Returning from BLAST to Global must NOT stay stuck on BLASTN mode
        updateState('SET_ALIGNMENT_TYPE', 'global');
        assert.equal(getState().gapMode, 'affine');
        assert.equal(getState().parameters.matrix, 'DNAFULL');
    });

    it('Protein -> DNA while inside BLAST mode selects BLASTN ncbi_affine mode', () => {
        updateState('SET_ALIGNMENT_TYPE', 'blast');
        updateState('SET_SEQUENCE_TYPE', 'protein');
        assert.equal(getState().gapMode, 'ncbi_affine');
        assert.equal(getState().parameters.matrix, 'BLOSUM62');

        updateState('SET_SEQUENCE_TYPE', 'dna');
        const st = getState();
        assert.equal(st.gapMode, 'ncbi_affine');
        assert.equal(st.parameters.matrix, 'BLASTN');

        const res = runAlignmentSync(DNA_1, DNA_2, st.sequenceType, st.gapMode, st.parameters.gapOpen, st.parameters.gapExtend, st.parameters.matrix, st.parameters.matchScore, st.parameters.mismatchPenalty, st.alignmentType, null, null);
        assert.ok(res.stats.rawScore > 0);
        assert.equal(res.metadata.algorithm, 'blastn');
    });

    it('Switching protein matrix updates recommended gap defaults unless user overrode them', () => {
        updateState('SET_ALIGNMENT_TYPE', 'global');
        updateState('SET_SEQUENCE_TYPE', 'protein');
        updateState('SET_PARAMETER', { key: 'matrix', value: 'PAM250' });
        assert.equal(getState().parameters.gapOpen, 14);
        assert.equal(getState().parameters.gapExtend, 2);

        updateState('SET_PARAMETER', { key: 'matrix', value: 'BLOSUM90' });
        assert.equal(getState().parameters.gapOpen, 10);
        assert.equal(getState().parameters.gapExtend, 0.5);

        // Manual override sets flag and reset clears it
        updateState('SET_PARAMETER', { key: 'gapOpen', value: 15 });
        assert.equal(getState().ui.userModifiedGap, true);
        updateState('RESET_GAP_OVERRIDES');
        assert.equal(getState().ui.userModifiedGap, false);
        assert.equal(getState().parameters.gapOpen, 10);
    });

    it('modeConfigs and determineMode cover all 7 biological modes', () => {
        assert.equal(determineMode('protein', false, 'affine', 'BLOSUM62'), 'protein_needle');
        assert.equal(determineMode('protein', false, 'linear', 'BLOSUM62'), 'protein_ncbi_global');
        assert.equal(determineMode('protein', true, 'affine', 'BLOSUM62'), 'protein_water');
        assert.equal(determineMode('protein', true, 'linear', 'BLOSUM62'), 'blastp_like');
        assert.equal(determineMode('dna', false, 'affine', 'EDNAFULL'), 'dna_needle');
        assert.equal(determineMode('dna', true, 'affine', 'DNAFULL'), 'dna_water');
        assert.equal(determineMode('dna', true, 'linear', 'BLASTN'), 'blastn');
        assert.equal(Object.keys(modeConfigs).length, 7);
    });
});
