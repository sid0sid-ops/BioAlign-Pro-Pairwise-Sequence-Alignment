/**
 * @file export/embossFormatter.js
 * @description Formats raw alignment score and sequence strings into standard EMBOSS Needle/Water, CSV, and JSON reports.
 * @pipelineLocation Post-processing phase. Takes final computed data and prepares it for user download.
 */

const matrixCitations = {
    'BLOSUM45': 'Henikoff & Henikoff, PNAS 1992',
    'BLOSUM50': 'Henikoff & Henikoff, PNAS 1992',
    'BLOSUM62': 'Henikoff & Henikoff, PNAS 1992',
    'BLOSUM80': 'Henikoff & Henikoff, PNAS 1992',
    'BLOSUM90': 'Henikoff & Henikoff, PNAS 1992',
    'PAM30': 'Dayhoff et al. 1978',
    'PAM70': 'Dayhoff et al. 1978',
    'PAM250': 'Dayhoff et al. 1978',
    'DNAFULL': 'EMBOSS / EDNAFULL',
    'EDNAFULL': 'EMBOSS / EDNAFULL',
    'BLASTN': 'Altschul et al. 1990'
};

function generateFilename(extension, s1Name, s2Name, algo) {
    const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 8);
    const clean = (s) => String(s).replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 20);
    return `alignment_${algo}_${clean(s1Name)}_vs_${clean(s2Name)}_${timestamp}.${extension}`;
}

function getExportStats(res) {
    const m = res.additional_metrics || {};
    const al1 = m.alignedSeq1 ?? res.alignedSeq1 ?? '';
    const al2 = m.alignedSeq2 ?? res.alignedSeq2 ?? '';
    const ml = m.matchLine ?? res.matchLine ?? '';

    const rawSeq1 = m.rawSeq1 || al1.replace(/-/g, '');
    const rawSeq2 = m.rawSeq2 || al2.replace(/-/g, '');
    const alignedRes1 = al1.replace(/-/g, '').length;
    const alignedRes2 = al2.replace(/-/g, '').length;

    const cov1 = rawSeq1.length > 0 ? ((alignedRes1 / rawSeq1.length) * 100).toFixed(1) : '0.0';
    const cov2 = rawSeq2.length > 0 ? ((alignedRes2 / rawSeq2.length) * 100).toFixed(1) : '0.0';

    const alignLen = res.alignment_length ?? res.stats?.alignmentLength ?? al1.length;
    const score = res.alignment_score ?? res.stats?.rawScore ?? 0;
    const gaps = res.gaps ?? res.stats?.gaps ?? 0;
    const matches = m.matches ?? 0;
    const identityPct = res.identity_percent ?? res.stats?.identity ?? '0.00';
    const similarityPct = res.similarity_percent ?? identityPct;
    const matrixName = m.matrixName ?? res.metadata?.matrix ?? 'Unknown';
    const gapOp = res.metadata?.gapOpen ?? 10.0;
    const gapEx = res.metadata?.gapExtend ?? 0.5;
    const gapModel = res.metadata?.gapModel ?? m.gapMath ?? 'affine';
    const penalizeEndGaps = res.metadata?.penalizeEndGaps ?? true;
    const endGapOpen = res.metadata?.endGapOpen ?? gapOp;
    const endGapExtend = res.metadata?.endGapExtend ?? gapEx;
    const algoType = m.algoType ?? 'global';
    const algoName = algoType === 'global' ? 'needle' : (algoType === 'local' ? 'water' : 'blast');

    const statsAvail = Boolean(m.statsAvailable ?? res.stats?.statsAvailable);
    const rawBit = m.bit_score ?? res.stats?.bitScore;
    const rawEval = m.e_value ?? res.stats?.eValue;
    const hasKA = statsAvail && rawBit !== null && rawBit !== undefined && rawEval !== null && rawEval !== undefined;

    return {
        al1, al2, ml, rawSeq1, rawSeq2, alignedRes1, alignedRes2,
        cov1, cov2, alignLen, score, gaps, matches, identityPct,
        similarityPct, matrixName, gapOp, gapEx, gapModel,
        penalizeEndGaps, endGapOpen, endGapExtend,
        algoType, algoName, hasKA, bitScore: rawBit, eValue: rawEval,
        startI: m.startI ?? 0, startJ: m.startJ ?? 0
    };
}

export function formatEmbossTXT(res, names = {}) {
    const s1Name = names.s1Name || (typeof window !== 'undefined' ? window.currentS1Name : '') || 'Sequence_1';
    const s2Name = names.s2Name || (typeof window !== 'undefined' ? window.currentS2Name : '') || 'Sequence_2';
    const isProtein = res.sequence_type === 'protein';
    const typeStr = isProtein ? 'Protein' : 'DNA';
    const s = getExportStats(res);
    const timestamp = res.metadata?.timestamp || new Date().toISOString();
    const gapPct = s.alignLen > 0 ? ((s.gaps / s.alignLen) * 100).toFixed(1) : '0.0';
    const simCount = Math.round((parseFloat(s.similarityPct) / 100) * s.alignLen);
    const endWeightFlag = s.algoName === 'needle' && s.gapModel === 'affine'
        ? `#    -endweight ${s.penalizeEndGaps ? 'true' : 'false'}\n${s.penalizeEndGaps ? `#    -endopen ${s.endGapOpen}\n#    -endextend ${s.endGapExtend}\n` : ''}`
        : '';

    let content = `########################################
# BioAlign-Pro Alignment Report
# Program: ${s.algoName}
# Rundate: ${timestamp}
# Commandline: ${s.algoName}
#    -datafile ${s.matrixName}
#    -gapopen ${s.gapOp}
#    -gapextend ${s.gapEx}
${endWeightFlag}# Align_format: pair
########################################

#=======================================
# Aligned_sequences: 2
# 1: ${s1Name}
# 2: ${s2Name}
# Matrix: ${s.matrixName}
# Gap_penalty: ${s.gapOp}
# Extend_penalty: ${s.gapEx}
#
# Length: ${s.alignLen}
# Identity: ${s.matches}/${s.alignLen} (${s.identityPct}%)
# Similarity: ${simCount}/${s.alignLen} (${s.similarityPct}%)
# Gaps: ${s.gaps}/${s.alignLen} (${gapPct}%)
# Score: ${s.score}
${s.hasKA ? `# Bit_Score: ${Number(s.bitScore).toFixed(1)}\n# E_Value: ${Number(s.eValue) < 0.001 ? Number(s.eValue).toExponential(2) : Number(s.eValue).toFixed(4)}\n` : ''}#=======================================

# Sequence 1 Metadata
# Query: ${s1Name}
# Length: ${s.rawSeq1.length}
# Type: ${typeStr}

# Sequence 2 Metadata
# Subject: ${s2Name}
# Length: ${s.rawSeq2.length}
# Type: ${typeStr}

# Reproducibility Parameters
# Algorithm: ${s.algoName === 'needle' ? 'Needleman-Wunsch' : s.algoName === 'water' ? 'Smith-Waterman' : 'BLAST-like'}
# Gap_Model: ${s.gapModel}
# Matrix: ${s.matrixName}
# Gap open: ${s.gapOp}
# Gap extend: ${s.gapEx}
# Penalize_End_Gaps: ${s.algoName === 'needle' ? s.penalizeEndGaps : 'N/A'}
# Alignment type: ${s.algoType === 'global' ? 'Global' : 'Local'}
# Sequence_1_Length: ${s.rawSeq1.length}
# Sequence_2_Length: ${s.rawSeq2.length}
# Query_Coverage: ${s.cov1}%
# Subject_Coverage: ${s.cov2}%
# Matrix_Source: ${s.matrixName} (${matrixCitations[s.matrixName] || 'Custom / Standard'})

`;

    const CHUNK_SIZE = 50;
    let pos1 = s.startI + 1;
    let pos2 = s.startJ + 1;
    const leftPadLength = Math.max(s1Name.length, s2Name.length);
    const name1Pad = s1Name.padEnd(leftPadLength, ' ');
    const name2Pad = s2Name.padEnd(leftPadLength, ' ');

    for (let i = 0; i < s.al1.length; i += CHUNK_SIZE) {
        const chunk1 = s.al1.substring(i, i + CHUNK_SIZE);
        const chunkM = s.ml.substring(i, i + CHUNK_SIZE);
        const chunk2 = s.al2.substring(i, i + CHUNK_SIZE);

        const chars1 = chunk1.replace(/-/g, '').length;
        const chars2 = chunk2.replace(/-/g, '').length;
        const endPos1 = chars1 > 0 ? pos1 + chars1 - 1 : pos1 - 1;
        const endPos2 = chars2 > 0 ? pos2 + chars2 - 1 : pos2 - 1;

        const p1Str = (chars1 > 0 ? pos1 : endPos1).toString().padStart(5, ' ');
        const p1EndStr = chars1 === 0 ? '' : endPos1.toString();
        const p2Str = (chars2 > 0 ? pos2 : endPos2).toString().padStart(5, ' ');
        const p2EndStr = chars2 === 0 ? '' : endPos2.toString();

        content += `${name1Pad}   ${p1Str} ${chunk1}   ${p1EndStr}\n`;
        content += `${''.padEnd(leftPadLength + 9, ' ')}${chunkM}\n`;
        content += `${name2Pad}   ${p2Str} ${chunk2}   ${p2EndStr}\n\n`;

        pos1 = endPos1 + 1;
        pos2 = endPos2 + 1;
    }

    content += '#---------------------------------------\n#---------------------------------------\n';
    return { content, filename: generateFilename('txt', s1Name, s2Name, s.algoName) };
}

export function formatAlignmentCSV(res, names = {}) {
    const s1Name = names.s1Name || (typeof window !== 'undefined' ? window.currentS1Name : '') || 'Sequence_1';
    const s2Name = names.s2Name || (typeof window !== 'undefined' ? window.currentS2Name : '') || 'Sequence_2';
    const s = getExportStats(res);

    let csvContent = 'Metric,Value\n';
    csvContent += `Algorithm,${s.algoType}\n`;
    csvContent += `Sequence 1,${s1Name}\n`;
    csvContent += `Sequence 2,${s2Name}\n`;
    csvContent += `Score,${s.score}\n`;
    csvContent += `Length,${s.alignLen}\n`;
    csvContent += `Identity %,${s.identityPct}\n`;
    if (res.similarity_percent !== null && res.similarity_percent !== undefined) {
        csvContent += `Similarity %,${res.similarity_percent}\n`;
    }
    csvContent += `Matches,${s.matches}\n`;
    csvContent += `Gaps,${s.gaps}\n`;
    if (s.hasKA) {
        csvContent += `Bit Score,${Number(s.bitScore).toFixed(1)}\n`;
        csvContent += `E-Value,${Number(s.eValue) < 0.001 ? Number(s.eValue).toExponential(2) : Number(s.eValue).toFixed(4)}\n`;
    }
    csvContent += `Matrix,${s.matrixName}\n`;
    csvContent += `Gap Model,${s.gapModel}\n`;
    csvContent += `Gap Open,${s.gapOp}\n`;
    csvContent += `Gap Extend,${s.gapEx}\n`;
    if (s.algoName === 'needle') csvContent += `Penalize End Gaps,${s.penalizeEndGaps}\n`;
    csvContent += `Sequence_1_Length,${s.rawSeq1.length}\n`;
    csvContent += `Sequence_2_Length,${s.rawSeq2.length}\n`;
    csvContent += `Query_Coverage %,${s.cov1}\n`;
    csvContent += `Subject_Coverage %,${s.cov2}\n`;
    csvContent += `Matrix_Source,${matrixCitations[s.matrixName] || 'Custom / Standard'}\n`;

    return { content: csvContent, filename: generateFilename('csv', s1Name, s2Name, s.algoType) };
}

export function formatAlignmentJSON(res, names = {}) {
    const s1Name = names.s1Name || (typeof window !== 'undefined' ? window.currentS1Name : '') || 'Sequence_1';
    const s2Name = names.s2Name || (typeof window !== 'undefined' ? window.currentS2Name : '') || 'Sequence_2';
    const s = getExportStats(res);

    const exportObj = {
        metadata: {
            program: s.algoType,
            sequence1: s1Name,
            sequence2: s2Name,
            type: res.sequence_type,
            date: res.metadata?.timestamp || new Date().toISOString()
        },
        parameters: {
            matrix: s.matrixName,
            gap_model: s.gapModel,
            gap_open: Number(s.gapOp),
            gap_extend: Number(s.gapEx),
            ...(s.algoName === 'needle' ? {
                penalize_end_gaps: s.penalizeEndGaps,
                end_gap_open: Number(s.endGapOpen),
                end_gap_extend: Number(s.endGapExtend)
            } : {})
        },
        statistics: {
            score: s.score,
            length: s.alignLen,
            matches: s.matches,
            gaps: s.gaps,
            identity_percent: parseFloat(s.identityPct),
            similarity_percent: res.similarity_percent !== null && res.similarity_percent !== undefined
                ? parseFloat(res.similarity_percent)
                : null,
            ...(s.hasKA ? {
                bit_score: Number(Number(s.bitScore).toFixed(1)),
                e_value: Number(s.eValue)
            } : {}),
            sequence_1_length: s.rawSeq1.length,
            sequence_2_length: s.rawSeq2.length,
            query_coverage_percent: parseFloat(s.cov1),
            subject_coverage_percent: parseFloat(s.cov2),
            matrix_source: matrixCitations[s.matrixName] || 'Custom / Standard'
        },
        alignment: {
            start_1: s.startI + 1,
            start_2: s.startJ + 1,
            seq1: s.al1,
            match: s.ml,
            seq2: s.al2
        }
    };

    return {
        content: JSON.stringify(exportObj, null, 2),
        data: exportObj,
        filename: generateFilename('json', s1Name, s2Name, s.algoType)
    };
}

function triggerDownload(content, mimeType, filename) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

export function downloadAlignmentTXT(res) {
    const { content, filename } = formatEmbossTXT(res);
    triggerDownload(content, 'text/plain', filename);
}

export function downloadAlignmentCSV(res) {
    const { content, filename } = formatAlignmentCSV(res);
    triggerDownload(content, 'text/csv', filename);
}

export function downloadAlignmentJSON(res) {
    const { content, filename } = formatAlignmentJSON(res);
    triggerDownload(content, 'application/json', filename);
}
