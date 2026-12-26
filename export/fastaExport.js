/**
 * @file export/fastaExport.js
 * @description Converts aligned sequence strings into standard 80-column FASTA formatting.
 * @pipelineLocation Post-processing phase. Called when the user clicks "Download FASTA".
 */

export function formatAlignmentFASTA(res, names = {}) {
    if (!res || !res.additional_metrics) {
        throw new Error('Invalid alignment result');
    }

    const s1Name = names.s1Name || (typeof window !== 'undefined' ? window.currentS1Name : '') || 'Sequence_1';
    const s2Name = names.s2Name || (typeof window !== 'undefined' ? window.currentS2Name : '') || 'Sequence_2';

    const cleanName = (name) => String(name).replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 30);
    const safeS1 = cleanName(s1Name);
    const safeS2 = cleanName(s2Name);

    const m = res.additional_metrics || {};
    const algoName = m.algoType || 'alignment';

    const chunkString = (str, length) => {
        if (!str) return [];
        return str.match(new RegExp('.{1,' + length + '}', 'g')) || [];
    };

    const seq1Lines = chunkString(m.alignedSeq1 || '', 80).join('\n');
    const seq2Lines = chunkString(m.alignedSeq2 || '', 80).join('\n');

    const stats = res.stats || {};
    const rawEval = stats.eValue ?? m.e_value;
    const rawBit = stats.bitScore ?? m.bit_score;
    const eVal = rawEval !== undefined && rawEval !== null
        ? ` | E-Value: ${Number(rawEval) < 0.001 ? Number(rawEval).toExponential(2) : Number(rawEval).toFixed(4)}`
        : '';
    const bScore = rawBit !== undefined && rawBit !== null
        ? ` | Bit-Score: ${Number(rawBit).toFixed(1)}`
        : '';
    const gapMath = res.metadata?.gapModel || 'affine';
    const gaps = res.metadata?.gapOpen !== undefined
        ? ` | Gaps: ${res.metadata.gapOpen}/${res.metadata.gapExtend} (${gapMath})`
        : '';

    const rawScore = stats.rawScore ?? res.alignment_score ?? 0;
    const simPct = res.similarity_percent ?? res.identity_percent ?? '0.00';
    const idenPct = res.identity_percent ?? stats.identity ?? '0.00';
    const alignLen = res.alignment_length ?? stats.alignmentLength ?? 0;

    const headerBase = `[Algorithm: ${algoName.toUpperCase()}] [Matrix: ${res.metadata?.matrix || m.matrixName || 'Unknown'}] [Score: ${rawScore}]${bScore}${eVal}${gaps} [Len: ${alignLen}] [Iden: ${idenPct}%] [Sim: ${simPct}%]`;

    const content = `>${safeS1} ${headerBase}\n${seq1Lines}\n>${safeS2} ${headerBase}\n${seq2Lines}\n`;

    const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 8);
    const fileSafe = (name) => String(name).replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 20);
    const filename = `alignment_${algoName}_${fileSafe(s1Name)}_vs_${fileSafe(s2Name)}_${timestamp}.fasta`;

    return { content, filename };
}

export function downloadAlignmentFASTA(res) {
    if (!res || !res.additional_metrics) {
        if (typeof window !== 'undefined' && typeof window.alert === 'function') window.alert('Invalid alignment result');
        return;
    }

    const { content, filename } = formatAlignmentFASTA(res);
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();

    setTimeout(() => URL.revokeObjectURL(url), 100);
}
