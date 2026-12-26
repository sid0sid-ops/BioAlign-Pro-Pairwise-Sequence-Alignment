/**
 * @file ui/comparisonController.js
 * @description Renders the side-by-side Algorithm/Matrix Showdown table and
 * interactive click-to-inspect DP Cell Math card.
 */

import { formatComparisonMarkdown, formatComparisonCSV } from '../core/comparisonEngine.js';
import { explainDPCell } from '../core/cellInspector.js';
import { escapeHtml } from '../core/htmlEscape.js';

export function renderComparisonPanel(containerId, comparison) {
    const container = document.getElementById(containerId);
    if (!container || !comparison) return;

    const rowsHtml = comparison.rows.map((r) => {
        const bit = r.bitScore !== null && r.bitScore !== undefined ? r.bitScore : 'N/A';
        const ev = r.eValue !== null && r.eValue !== undefined ? Number(r.eValue).toExponential(2) : 'N/A';
        const seeds = r.seedHits !== null && r.seedHits !== undefined ? r.seedHits : '—';
        const sim = r.similarity === 'N/A' ? 'N/A' : `${r.similarity}%`;
        const badgeColor = r.engine === 'NCBI'
            ? 'bg-blue-500/10 text-blue-500 border-blue-500/30'
            : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30';

        return `<tr class="border-t border-border hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
            <td class="px-3 py-2.5 font-medium text-black dark:text-white whitespace-nowrap">${escapeHtml(r.label)}</td>
            <td class="px-2 py-2.5 text-center"><span class="px-2 py-0.5 rounded border text-[10px] font-semibold ${badgeColor}">${escapeHtml(r.engine)}</span></td>
            <td class="px-2 py-2.5 font-mono text-xs">${escapeHtml(r.matrix)}</td>
            <td class="px-2 py-2.5 font-mono text-xs text-center">${escapeHtml(r.gapOpen)}/${escapeHtml(r.gapExtend)}</td>
            <td class="px-2 py-2.5 font-mono font-bold text-right text-black dark:text-white">${escapeHtml(r.rawScore)}</td>
            <td class="px-2 py-2.5 font-mono text-xs text-right">${escapeHtml(r.alignmentLength)}</td>
            <td class="px-2 py-2.5 font-mono text-xs text-right">${escapeHtml(r.identity)}%</td>
            <td class="px-2 py-2.5 font-mono text-xs text-right">${escapeHtml(sim)}</td>
            <td class="px-2 py-2.5 font-mono text-xs text-right">${escapeHtml(r.gaps)}</td>
            <td class="px-2 py-2.5 font-mono text-xs text-right">${escapeHtml(r.queryCoverage)}%</td>
            <td class="px-2 py-2.5 font-mono text-xs text-right">${escapeHtml(bit)}</td>
            <td class="px-2 py-2.5 font-mono text-xs text-right">${escapeHtml(ev)}</td>
            <td class="px-2 py-2.5 font-mono text-xs text-right">${escapeHtml(seeds)}</td>
        </tr>`;
    }).join('');

    const title = comparison.kind === 'matrices'
        ? `Matrix Sweep (${comparison.seqType.toUpperCase()} · ${comparison.algoType})`
        : `Algorithm Showdown — EMBOSS vs. NCBI (${comparison.seqType.toUpperCase()})`;

    container.classList.remove('hidden');
    container.style.display = '';
    container.innerHTML = `
        <div class="bg-surface border border-border rounded-2xl p-5 shadow-sm space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 class="text-base font-bold text-black dark:text-white flex items-center gap-2">
                        <i class="fa-solid fa-code-compare text-primary"></i> ${escapeHtml(title)}
                    </h3>
                    <p class="text-xs text-muted mt-0.5">
                        ${comparison.queryLength} × ${comparison.subjectLength} residues · Computed 100% locally in <b>${comparison.elapsedMs} ms</b> (zero server upload)
                    </p>
                </div>
                <div class="flex items-center gap-2">
                    <button id="btnCopyComparisonMd" type="button"
                        class="px-3 py-1.5 text-xs font-medium rounded-lg border border-border hover:bg-black/5 dark:hover:bg-white/10 text-black dark:text-white transition-colors">
                        <i class="fa-solid fa-copy mr-1"></i> Copy Markdown
                    </button>
                    <button id="btnDownloadComparisonCsv" type="button"
                        class="px-3 py-1.5 text-xs font-medium rounded-lg border border-border hover:bg-black/5 dark:hover:bg-white/10 text-black dark:text-white transition-colors">
                        <i class="fa-solid fa-download mr-1"></i> Export CSV
                    </button>
                </div>
            </div>
            <div class="overflow-x-auto">
                <table class="w-full text-xs text-left border-collapse">
                    <thead>
                        <tr class="text-[10px] uppercase tracking-wider text-muted border-b border-border">
                            <th class="px-3 py-2">Mode</th>
                            <th class="px-2 py-2 text-center">Engine</th>
                            <th class="px-2 py-2">Matrix</th>
                            <th class="px-2 py-2 text-center">Gap O/E</th>
                            <th class="px-2 py-2 text-right">Score</th>
                            <th class="px-2 py-2 text-right">Len</th>
                            <th class="px-2 py-2 text-right">Id%</th>
                            <th class="px-2 py-2 text-right">Sim%</th>
                            <th class="px-2 py-2 text-right">Gaps</th>
                            <th class="px-2 py-2 text-right">Cov%</th>
                            <th class="px-2 py-2 text-right">Bit</th>
                            <th class="px-2 py-2 text-right">E-value</th>
                            <th class="px-2 py-2 text-right">Seeds</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>
        </div>`;

    document.getElementById('btnCopyComparisonMd')?.addEventListener('click', () => {
        const md = formatComparisonMarkdown(comparison);
        navigator.clipboard?.writeText(md).catch(() => {});
    });
    document.getElementById('btnDownloadComparisonCsv')?.addEventListener('click', () => {
        const csv = formatComparisonCSV(comparison);
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `bioalign_comparison_${comparison.kind}_${comparison.seqType}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    });
}

/**
 * Attaches click-to-inspect math breakdown handlers to DP matrix table cells.
 */
export function attachCellInspector(container, result) {
    if (!container || !result) return;

    let card = document.getElementById('dpCellInspectorCard');
    if (!card) {
        card = document.createElement('div');
        card.id = 'dpCellInspectorCard';
        card.className = 'mt-3 p-3 rounded-xl border border-border bg-background text-xs font-mono text-gray-800 dark:text-gray-200 hidden';
        container.appendChild(card);
    }

    container.querySelectorAll('td.dp-cell[data-row][data-col]').forEach((td) => {
        td.style.cursor = 'pointer';
        td.addEventListener('click', () => {
            const i = Number(td.getAttribute('data-row'));
            const j = Number(td.getAttribute('data-col'));
            const info = explainDPCell(result, i, j);
            if (!info) return;

            card.classList.remove('hidden');
            const pathBadge = info.onOptimalPath
                ? '<span class="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-500 text-[10px] font-sans font-semibold ml-2">On Optimal Path</span>'
                : '';

            const cands = info.candidates
                ? `<div class="mt-1.5 flex flex-wrap gap-3 text-[11px] text-muted">
                    <span>Diag: <b>${info.candidates.diag ?? '—'}</b></span>
                    <span>Up: <b>${info.candidates.up ?? '—'}</b></span>
                    <span>Left: <b>${info.candidates.left ?? '—'}</b></span>
                   </div>`
                : '';

            card.innerHTML = `
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <span class="font-bold text-black dark:text-white">Cell (${info.row}, ${info.col})</span>
                        <span class="text-muted ml-2">Seq1: <b>${escapeHtml(info.char1)}</b> · Seq2: <b>${escapeHtml(info.char2)}</b></span>
                        ${pathBadge}
                    </div>
                    <span class="font-bold text-primary">H = ${info.cellScore}</span>
                </div>
                <div class="mt-1 text-[11px]">${escapeHtml(info.direction)} · ${escapeHtml(info.matrix)} (${escapeHtml(info.gapModel)})</div>
                <div class="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">${escapeHtml(info.formula)}</div>
                ${cands}`;
        });
    });
}
