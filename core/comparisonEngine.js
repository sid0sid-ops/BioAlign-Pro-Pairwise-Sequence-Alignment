/**
 * @file core/comparisonEngine.js
 * @description Side-by-side Algorithm & Matrix Showdown engine.
 * Runs identical sequences across EMBOSS global (free/penalized end gaps),
 * EMBOSS local (water), and NCBI BLAST (ncbi_affine + k-mer seeds) locally in ms.
 * Pure, zero-DOM module — safe for Node.js, Web Workers, and browser UI.
 */

import { runAlignmentSync } from './alignmentEngine.js';

function summarizeRow(label, engineLabel, res) {
    return {
        label,
        engine: engineLabel,
        algorithm: res.metadata.algorithm,
        matrix: res.metadata.matrix,
        gapModel: res.metadata.gapModel,
        gapOpen: res.metadata.gapOpen,
        gapExtend: res.metadata.gapExtend,
        penalizeEndGaps: res.metadata.penalizeEndGaps,
        rawScore: res.stats.rawScore,
        alignmentLength: res.stats.alignmentLength,
        identity: res.stats.identity,
        similarity: res.similarity_percent ?? 'N/A',
        gaps: res.stats.gaps,
        queryCoverage: Number(res.stats.queryCoverage.toFixed(1)),
        bitScore: res.stats.bitScore,
        eValue: res.stats.eValue,
        distance: res.stats.phylogeneticDistance,
        seedHits: res.metadata.seedHits,
        alignedSeq1: res.alignedSeq1,
        alignedSeq2: res.alignedSeq2,
        matchLine: res.matchLine
    };
}

/**
 * Compares all major pairwise modes side-by-side on the exact same two sequences.
 * @param {string} seq1
 * @param {string} seq2
 * @param {'protein'|'dna'} seqType
 * @param {{ databaseSize?: number|null, wordSize?: number|null }} [options]
 */
export function compareAllModes(seq1, seq2, seqType, options = {}) {
    const isProtein = seqType === 'protein';
    const dbSize = options.databaseSize ?? null;
    // Enforce NCBI default word sizes (11 DNA, 3 Protein) when caller passes null/auto
    const wordSize = options.wordSize ?? (isProtein ? 3 : 11);
    const defaultMatrix = isProtein ? 'BLOSUM62' : 'EDNAFULL';
    const blastMatrix = isProtein ? 'BLOSUM62' : 'BLASTN';
    const blastOpen = isProtein ? 11 : 5;
    const blastExt = isProtein ? 1 : 2;
    const blastMatch = isProtein ? undefined : 2;
    const blastMismatch = isProtein ? undefined : -3;

    const specs = [
        {
            label: 'Global (EMBOSS needle, free ends)',
            engine: 'EMBOSS',
            gapMath: 'affine',
            gapOp: 10,
            gapEx: 0.5,
            matrix: defaultMatrix,
            algo: 'global',
            endOpts: { penalizeEndGaps: false, endGapOpen: 10, endGapExtend: 0.5 }
        },
        {
            label: 'Global (Textbook NW, penalized ends)',
            engine: 'EMBOSS',
            gapMath: 'affine',
            gapOp: 10,
            gapEx: 0.5,
            matrix: defaultMatrix,
            algo: 'global',
            endOpts: { penalizeEndGaps: true, endGapOpen: 10, endGapExtend: 0.5 }
        },
        {
            label: 'Local (EMBOSS water)',
            engine: 'EMBOSS',
            gapMath: 'affine',
            gapOp: 10,
            gapEx: 0.5,
            matrix: defaultMatrix,
            algo: 'local',
            endOpts: null
        },
        {
            label: isProtein ? 'BLASTP (NCBI affine, 11/1)' : 'BLASTN (NCBI affine, 5/2, +2/-3)',
            engine: 'NCBI',
            gapMath: 'ncbi_affine',
            gapOp: blastOpen,
            gapEx: blastExt,
            matrix: blastMatrix,
            match: blastMatch,
            mismatch: blastMismatch,
            algo: 'blast',
            endOpts: { wordSize }
        }
    ];

    const startTime = Date.now();
    const rows = specs.map((sp) => {
        const res = runAlignmentSync(
            seq1, seq2, seqType,
            sp.gapMath, sp.gapOp, sp.gapEx,
            sp.matrix, sp.match, sp.mismatch,
            sp.algo, dbSize, null, null, sp.endOpts
        );
        return summarizeRow(sp.label, sp.engine, res);
    });

    return {
        kind: 'modes',
        seqType,
        queryLength: seq1.length,
        subjectLength: seq2.length,
        elapsedMs: Date.now() - startTime,
        rows
    };
}

/**
 * Sweeps multiple substitution matrices side-by-side on the exact same pair.
 * @param {string} seq1
 * @param {string} seq2
 * @param {'protein'|'dna'} seqType
 * @param {'global'|'local'|'blast'} [algoType='local']
 * @param {string[]|null} [matrices=null]
 */
export function compareMatrices(seq1, seq2, seqType, algoType = 'local', matrices = null) {
    const isProtein = seqType === 'protein';
    const list = matrices || (isProtein
        ? ['BLOSUM45', 'BLOSUM62', 'BLOSUM80', 'PAM70', 'PAM250']
        : ['EDNAFULL', 'BLASTN']);

    const defaultGaps = {
        BLOSUM45: [14, 2],
        BLOSUM62: [10, 0.5],
        BLOSUM80: [10, 1],
        PAM70: [10, 1],
        PAM250: [10, 0.5],
        EDNAFULL: [10, 0.5],
        DNAFULL: [10, 0.5],
        BLASTN: [5, 2]
    };

    const startTime = Date.now();
    const rows = list.map((mat) => {
        const [gapOp, gapEx] = defaultGaps[mat] || [10, 0.5];
        const isBlastMat = mat === 'BLASTN';
        const effectiveAlgo = isBlastMat ? 'blast' : algoType;
        const effectiveGapMath = isBlastMat ? 'ncbi_affine' : 'affine';
        const cm = isBlastMat ? 2 : undefined;
        const cmm = isBlastMat ? -3 : undefined;
        const res = runAlignmentSync(
            seq1, seq2, seqType,
            effectiveGapMath, gapOp, gapEx,
            mat, cm, cmm,
            effectiveAlgo, null, null, null,
            { penalizeEndGaps: false, endGapOpen: gapOp, endGapExtend: gapEx }
        );
        return summarizeRow(`${mat} (${gapOp}/${gapEx})`, isBlastMat ? 'NCBI' : 'EMBOSS', res);
    });

    return {
        kind: 'matrices',
        seqType,
        algoType,
        queryLength: seq1.length,
        subjectLength: seq2.length,
        elapsedMs: Date.now() - startTime,
        rows
    };
}

/**
 * Formats a comparison result into a clean GitHub-Flavored Markdown table.
 */
export function formatComparisonMarkdown(comparison) {
    const header = '| Mode | Engine | Matrix | Gap (O/E) | Score | Len | Id% | Sim% | Gaps | Cov% | Bit | E-value | Seeds |';
    const sep = '| :--- | :---: | :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |';
    const body = comparison.rows.map((r) => {
        const ev = r.eValue !== null && r.eValue !== undefined ? Number(r.eValue).toExponential(2) : 'N/A';
        const bit = r.bitScore !== null && r.bitScore !== undefined ? r.bitScore : 'N/A';
        const seeds = r.seedHits !== null && r.seedHits !== undefined ? r.seedHits : '—';
        return `| ${r.label} | ${r.engine} | \`${r.matrix}\` | \`${r.gapOpen}/${r.gapExtend}\` | **${r.rawScore}** | ${r.alignmentLength} | ${r.identity}% | ${r.similarity}${r.similarity === 'N/A' ? '' : '%'} | ${r.gaps} | ${r.queryCoverage}% | ${bit} | ${ev} | ${seeds} |`;
    });
    return [
        `### BioAlign-Pro Comparison (${comparison.seqType.toUpperCase()} · ${comparison.queryLength} vs ${comparison.subjectLength})`,
        '',
        header,
        sep,
        ...body,
        '',
        `*Computed locally in ${comparison.elapsedMs} ms — sequences never left the browser.*`
    ].join('\n');
}

/**
 * Formats a comparison result into RFC-4180 CSV.
 */
export function formatComparisonCSV(comparison) {
    const cols = ['Mode', 'Engine', 'Matrix', 'GapModel', 'GapOpen', 'GapExtend', 'Score', 'Length', 'IdentityPct', 'SimilarityPct', 'Gaps', 'QueryCoveragePct', 'BitScore', 'EValue', 'Distance', 'SeedHits'];
    const escapeCsv = (v) => {
        const s = String(v ?? '');
        return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [cols.join(',')];
    for (const r of comparison.rows) {
        lines.push([
            r.label, r.engine, r.matrix, r.gapModel, r.gapOpen, r.gapExtend,
            r.rawScore, r.alignmentLength, r.identity, r.similarity, r.gaps,
            r.queryCoverage, r.bitScore ?? '', r.eValue ?? '', r.distance ?? '', r.seedHits ?? ''
        ].map(escapeCsv).join(','));
    }
    return lines.join('\n') + '\n';
}
