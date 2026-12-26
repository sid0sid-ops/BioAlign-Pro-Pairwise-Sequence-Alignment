import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    detectAccessionType,
    validateAccessionForMode,
    buildEfetchUrl,
    parseFastaResponse,
    fetchSequenceFromNCBI
} from '../services/ncbiApi.js';

describe('NCBI E-utilities API Service (services/ncbiApi.js)', () => {
    it('classifies protein and nucleotide accessions accurately', () => {
        assert.equal(detectAccessionType('NP_000509'), 'protein');
        assert.equal(detectAccessionType('XP_011514921.1'), 'protein');
        assert.equal(detectAccessionType('NM_000518'), 'nucleotide');
        assert.equal(detectAccessionType('NC_000011.10'), 'nucleotide');
        assert.equal(detectAccessionType('AB123456'), 'nucleotide');
        assert.equal(detectAccessionType('x'), 'unknown');
    });

    it('rejects mismatched accession types for active sequence mode', () => {
        assert.equal(validateAccessionForMode('NP_000509', 'protein').valid, true);
        assert.equal(validateAccessionForMode('NM_000518', 'protein').valid, false);
        assert.equal(validateAccessionForMode('NM_000518', 'dna').valid, true);
        assert.equal(validateAccessionForMode('NP_000509', 'dna').valid, false);
        assert.equal(validateAccessionForMode('AB', 'dna').valid, false);
    });

    it('builds efetch URLs with optional API key and metadata', () => {
        const url = buildEfetchUrl({
            accession: 'NP_000509',
            seqType: 'protein',
            apiKey: 'TEST_KEY',
            email: 'user@example.org'
        });
        assert.ok(url.includes('db=protein'));
        assert.ok(url.includes('id=NP_000509'));
        assert.ok(url.includes('rettype=fasta'));
        assert.ok(url.includes('api_key=TEST_KEY'));
        assert.ok(url.includes('email=user%40example.org'));
    });

    it('parses valid FASTA and rejects invalid responses', () => {
        const parsed = parseFastaResponse('>NP_000509.1 hemoglobin subunit beta\nmvhltp\neeksav\n');
        assert.equal(parsed.description, 'NP_000509.1 hemoglobin subunit beta');
        assert.equal(parsed.sequence, 'MVHLTPEEKSAV');
        assert.equal(parsed.length, 12);

        assert.throws(() => parseFastaResponse('Error: ID not found'), /Invalid FASTA/);
        assert.throws(() => parseFastaResponse('>EMPTY_HEADER\n   \n'), /no sequence residues/);
    });

    it('fetches sequences via injectable fetchFn and handles HTTP errors', async () => {
        const mockOk = async () => ({
            ok: true,
            status: 200,
            text: async () => '>NM_000518.5 Homo sapiens HBB\nACATTTGCTTCTGACACAAC\n'
        });

        const res = await fetchSequenceFromNCBI('NM_000518.5', 'dna', { fetchFn: mockOk });
        assert.equal(res.accession, 'NM_000518.5');
        assert.equal(res.db, 'nuccore');
        assert.equal(res.sequence, 'ACATTTGCTTCTGACACAAC');
        assert.equal(res.length, 20);

        const mockFail = async () => ({ ok: false, status: 429, text: async () => '' });
        await assert.rejects(
            () => fetchSequenceFromNCBI('NM_000518', 'dna', { fetchFn: mockFail }),
            /HTTP Error: 429/
        );
    });
});
