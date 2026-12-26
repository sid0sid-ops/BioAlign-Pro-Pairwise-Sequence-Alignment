/**
 * ================================================================
 * @file main.js
 * @location Root Controller Layer
 * @pipeline UI Controller → Alignment Engine Dispatcher
 *
 * @description
 * Main entry point of BioAlign-Pro. This module initializes the
 * application after DOM load and connects the user interface to
 * the computational pipeline.
 *
 * Responsibilities:
 * - bind UI buttons and events
 * - collect user parameters
 * - trigger alignment execution
 * - route results to UI renderers
 * - expose export functions globally
 *
 * @pipeline_flow
 * index.html
 *     ↓
 * main.js
 *     ↓
 * alignmentEngine.js
 *     ↓
 * algorithms
 *
 * @inputs
 * user sequences
 * algorithm type
 * gap penalties
 * scoring matrices
 *
 * @outputs
 * structured alignment results passed to resultsController.js
 *
 * @modification_impact
 * Changing logic here affects:
 * - event handling
 * - parameter collection
 * - execution triggers
 *
 * Alignment mathematics remains unaffected.
 *
 * ================================================================
 */

import { runAlignment } from '../core/alignmentEngine.js';
import { compareAllModes, compareMatrices } from '../core/comparisonEngine.js';
import { buildShareHash, parseShareHash } from '../core/shareLink.js';
import { downloadAlignmentCSV, downloadAlignmentJSON, downloadAlignmentTXT } from '../export/embossFormatter.js';
import { downloadAlignmentFASTA } from '../export/fastaExport.js';
import { renderComparisonPanel } from '../ui/comparisonController.js';
import {
    clearSeq,
    fetchNCBI,
    getActiveTab,
    getCurrentAlgo,
    getRawSequence,
    getSeqType,
    handleFileDrop,
    handleFileUpload,
    loadExample,
    returnToLanding,
    setSequenceType,
    showToast,
    startAlignmentMode,
    switchTab,
    toggleAdvancedOptions,
    toggleTheme,
    validateSequence
} from '../ui/inputController.js';
import { updateResultUI } from '../ui/resultsController.js';
import { getState, updateState } from '../ui/state.js';
import { initUIController } from '../ui/uiController.js';
import { setupMatrixUI } from '../visualization/heatmapRenderer.js';

document.addEventListener('DOMContentLoaded', () => {
    // uiController.js owns all event wiring — no window.* shims needed for UI interactions.
    // Only export download helpers that are triggered from result-panel buttons in HTML.
    initUIController();

    window._downloadAlignmentTXT = () => {
        if (window.lastAlignmentResult) downloadAlignmentTXT(window.lastAlignmentResult);
    };
    window._downloadAlignmentCSV = () => {
        if (window.lastAlignmentResult) downloadAlignmentCSV(window.lastAlignmentResult);
    };
    window._downloadAlignmentJSON = () => {
        if (window.lastAlignmentResult) downloadAlignmentJSON(window.lastAlignmentResult);
    };
    window._downloadAlignmentFASTA = () => {
        if (window.lastAlignmentResult) downloadAlignmentFASTA(window.lastAlignmentResult);
    };
    window._downloadPlot = () => {
        const canvas = document.getElementById('pureCanvasHeatmap');
        if (canvas) {
            try {
                const url = canvas.toDataURL('image/png');
                const a = document.createElement('a');
                a.href = url;
                const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 8);
                a.download = `bioalign_heatmap_${timestamp}.png`;
                a.click();
                showToast('Heatmap snapshot downloaded successfully.', 'success');
            } catch (err) {
                console.error('Canvas export failed:', err);
                showToast('Failed to export Heatmap. Cross-origin taint?', 'error');
            }
        } else {
            showToast('No heatmap available to export. Ensure alignment has completed.', 'error');
        }
    };

    // setupMatrixUI() is now handled by the state-driven render() in uiController.js. -> Actually it was missing!
    setupMatrixUI();

    // PHASE 3: SPA Hash Router (+ Shareable Reproducibility Permalinks)
    function handleRoute() {
        const rawHash = window.location.hash || '#/pairwise-sequence-alignment';
        const route = rawHash.replace(/^#\/?/, '').split('?')[0];
        const shared = parseShareHash(rawHash);

        if (shared) {
            if (shared.seqType) {
                updateState('SET_SEQUENCE_TYPE', shared.seqType);
                setSequenceType(shared.seqType);
            }
            if (shared.algo) startAlignmentMode(shared.algo);
            if (shared.gapMath) updateState('SET_GAP_MODE', shared.gapMath);
            if (shared.matrix) updateState('SET_PARAMETER', { key: 'matrix', value: shared.matrix });
            if (shared.gapOpen !== null) updateState('SET_PARAMETER', { key: 'gapOpen', value: shared.gapOpen });
            if (shared.gapExtend !== null) updateState('SET_PARAMETER', { key: 'gapExtend', value: shared.gapExtend });
            if (shared.penalizeEndGaps !== null) updateState('SET_PARAMETER', { key: 'penalizeEndGaps', value: shared.penalizeEndGaps });

            const fetches = [];
            if (shared.queryAcc) {
                switchTab(1, 'ncbi');
                const el1 = document.getElementById('ncbi-search-1');
                if (el1) {
                    el1.value = shared.queryAcc;
                    fetches.push(fetchNCBI(1));
                }
            }
            if (shared.subjectAcc) {
                switchTab(2, 'ncbi');
                const el2 = document.getElementById('ncbi-search-2');
                if (el2) {
                    el2.value = shared.subjectAcc;
                    fetches.push(fetchNCBI(2));
                }
            }

            const st = getState();
            const label = `${(shared.algo || 'global').toUpperCase()} · ${(st.sequenceType || 'protein').toUpperCase()} · ${st.parameters.matrix} (${st.parameters.gapOpen}/${st.parameters.gapExtend})`;
            if (fetches.length > 0) {
                showToast(`Loaded shared link: ${label} — fetching NCBI sequence${fetches.length > 1 ? 's' : ''}...`, 'info');
                Promise.allSettled(fetches).then(() => {
                    showToast(`Shared link ready (${label}). Click Compute Alignment to run.`, 'success');
                });
            } else {
                showToast(`Loaded shared parameters: ${label} (sequences excluded for privacy)`, 'info');
            }
            return;
        }

        if (route === 'pairwise-sequence-alignment' || route === 'home' || !route) {
            returnToLanding();
        } else if (route === 'global-alignment') {
            startAlignmentMode('global');
        } else if (route === 'local-alignment') {
            startAlignmentMode('local');
        } else if (route === 'blast-like-search' || route === 'blast-search') {
            startAlignmentMode('blast');
        }
    }
    window.addEventListener('hashchange', handleRoute);
    handleRoute(); // Process route natively on load

    // Compare All Modes (EMBOSS vs NCBI Showdown)
    document.getElementById('btnCompareAll')?.addEventListener('click', () => {
        const s1 = getRawSequence(1);
        const s2 = getRawSequence(2);
        if (!validateSequence(s1, 1) || !validateSequence(s2, 2)) return;
        const appState = getState();
        const seqType = getSeqType();
        const cmp = compareAllModes(s1, s2, seqType, {
            databaseSize: appState.parameters.dbSize,
            wordSize: seqType === 'dna' ? 11 : Number(appState.parameters.wordSize) || 3
        });
        renderComparisonPanel('comparisonResultsSection', cmp);
        document.getElementById('comparisonResultsSection')?.scrollIntoView({ behavior: 'smooth' });
        showToast(`Compared 4 modes locally in ${cmp.elapsedMs} ms`, 'success');
    });

    // Sweep Matrices
    document.getElementById('btnSweepMatrices')?.addEventListener('click', () => {
        const s1 = getRawSequence(1);
        const s2 = getRawSequence(2);
        if (!validateSequence(s1, 1) || !validateSequence(s2, 2)) return;
        const cmp = compareMatrices(s1, s2, getSeqType(), getCurrentAlgo() || 'local');
        renderComparisonPanel('comparisonResultsSection', cmp);
        document.getElementById('comparisonResultsSection')?.scrollIntoView({ behavior: 'smooth' });
        showToast(`Swept ${cmp.rows.length} matrices locally in ${cmp.elapsedMs} ms`, 'success');
    });

    // Copy Zero-Backend Share Link
    document.getElementById('btnCopyShareLink')?.addEventListener('click', () => {
        const st = getState();
        const qAcc = getActiveTab(1) === 'ncbi' ? document.getElementById('ncbi-search-1')?.value : '';
        const sAcc = getActiveTab(2) === 'ncbi' ? document.getElementById('ncbi-search-2')?.value : '';
        const hash = buildShareHash({
            algo: getCurrentAlgo() || 'global',
            seqType: st.sequenceType,
            matrix: st.parameters.matrix,
            gapMath: st.gapMode,
            gapOpen: st.parameters.gapOpen,
            gapExtend: st.parameters.gapExtend,
            penalizeEndGaps: st.parameters.penalizeEndGaps,
            queryAcc: qAcc,
            subjectAcc: sAcc
        });
        const fullUrl = `${window.location.origin}${window.location.pathname}${hash}`;
        const hasAcc = Boolean(qAcc || sAcc);
        const msg = hasAcc
            ? 'Shareable link copied (includes parameters & public NCBI IDs)!'
            : 'Shareable link copied (parameters only — raw sequences excluded for privacy).';
        navigator.clipboard?.writeText(fullUrl).then(
            () => showToast(msg, 'success'),
            () => showToast('Link generated in address bar.', 'info')
        );
        window.history.replaceState(null, '', hash);
    });

    const _alignmentCache = new Map();
    const MAX_SEQ_LENGTH = 50000;

    const runBtn = document.getElementById('runAlignmentBtn');
    if (runBtn) {
        runBtn.addEventListener('click', async () => {
            const t1 = getActiveTab(1);
            const t2 = getActiveTab(2);

            // Auto-fetch if user forgot to click fetch
            if (t1 === 'ncbi' && !document.getElementById('seq1-ext')?.value) {
                const sv = document.getElementById('ncbi-search-1')?.value?.trim();
                if (sv && sv.length >= 4) await fetchNCBI(1);
            }
            if (t2 === 'ncbi' && !document.getElementById('seq2-ext')?.value) {
                const sv = document.getElementById('ncbi-search-2')?.value?.trim();
                if (sv && sv.length >= 4) await fetchNCBI(2);
            }

            const s1 = getRawSequence(1);
            const s2 = getRawSequence(2);
            if (!validateSequence(s1, 1) || !validateSequence(s2, 2)) {
                const rs = document.getElementById('resultsSection');
                if (rs) {
                    rs.classList.add('hidden');
                    rs.classList.remove('flex');
                    rs.style.display = 'none';
                }
                return;
            }

            let n1 = 'Sequence 1';
            let n2 = 'Sequence 2';

            if (t1 === 'ncbi') n1 = document.getElementById('ncbi-search-1')?.value?.toUpperCase() || n1;
            else {
                const r1 = document.getElementById('seq1')?.value || '';
                if (r1.trim().startsWith('>')) n1 = r1.trim().split('\n')[0].substring(1).split(' ')[0];
            }

            if (t2 === 'ncbi') n2 = document.getElementById('ncbi-search-2')?.value?.toUpperCase() || n2;
            else {
                const r2 = document.getElementById('seq2')?.value || '';
                if (r2.trim().startsWith('>')) n2 = r2.trim().split('\n')[0].substring(1).split(' ')[0];
            }

            window.currentS1Name = n1;
            window.currentS2Name = n2;

            const title1 = document.getElementById('seq1Title');
            const title2 = document.getElementById('seq2Title');
            if (title1) title1.innerText = n1;
            if (title2) title2.innerText = n2;

            const appState = getState();
            const gapMath = appState.gapMode;
            const gapOp = appState.parameters.gapOpen;
            const gapEx = appState.parameters.gapExtend;
            let matrixName = appState.parameters.matrix;
            const dbSize = appState.parameters.dbSize;
            const expectThresh = appState.parameters.expectThreshold;
            const wordSize = appState.parameters.wordSize;
            const thresholdT = appState.parameters.thresholdT;
            const xDropoff = appState.parameters.xDropoff;
            const endGapOptions = {
                penalizeEndGaps: Boolean(appState.parameters.penalizeEndGaps),
                endGapOpen: Number(appState.parameters.endGapOpen ?? gapOp),
                endGapExtend: Number(appState.parameters.endGapExtend ?? gapEx),
                wordSize: Number(wordSize) || (getSeqType() === 'dna' ? 11 : 3)
            };

            let customMatch, customMismatch;
            if (appState.sequenceType === 'dna' && appState.scoringMode === 'CUSTOM') {
                matrixName = 'CUSTOM';
                customMatch = Number(appState.parameters.matchScore ?? 1);
                customMismatch = Number(appState.parameters.mismatchPenalty ?? -3);
            }

            if (s1.length > MAX_SEQ_LENGTH || s2.length > MAX_SEQ_LENGTH) {
                showToast(`Sequence too long (max ${MAX_SEQ_LENGTH} residues)`, 'error');
                return;
            }

            // Resolve algorithm type via getter, fall back to URL hash if undefined.
            // Ensures the cache key and the engine always receive the correct algo string.
            let resolvedAlgo = getCurrentAlgo();
            if (!resolvedAlgo) {
                const h = window.location.hash;
                if (h.includes('global')) resolvedAlgo = 'global';
                else if (h.includes('local')) resolvedAlgo = 'local';
                else if (h.includes('blast')) resolvedAlgo = 'blast';
                else resolvedAlgo = 'global'; // safe fallback
                console.warn(`[BioAlign] currentAlgo was falsy — resolved from hash: "${resolvedAlgo}"`);
            }

            const cacheKey = `${s1}|${s2}|${matrixName}|${gapOp}|${gapEx}|${resolvedAlgo}|${gapMath}|${getSeqType()}|${expectThresh}|${wordSize}|${thresholdT}|${xDropoff}|${customMatch}|${customMismatch}|${endGapOptions.penalizeEndGaps}|${endGapOptions.endGapOpen}|${endGapOptions.endGapExtend}`;

            if (_alignmentCache.has(cacheKey)) {
                window.lastAlignmentResult = _alignmentCache.get(cacheKey);
                document.getElementById('recomputeMsg')?.classList.add('hidden');
                updateResultUI(window.lastAlignmentResult);
                showToast('Result from cache (instant)', 'success');
                return;
            }

            const loader = document.getElementById('loadingOverlay');
            if (loader) loader.classList.remove('hidden');

            const btn = document.getElementById('runAlignmentBtn');
            const ogHTML = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Processing...`;

            try {
                const result = await runAlignment({
                    seq1: s1,
                    seq2: s2,
                    seqType: getSeqType(),
                    gapMath,
                    gapOp,
                    gapEx,
                    matrixName,
                    customMatch,
                    customMismatch,
                    algoType: resolvedAlgo,
                    databaseSize: dbSize,
                    expectThresh,
                    wordSize,
                    thresholdT,
                    xDropoff,
                    endGapOptions
                });

                window.lastAlignmentResult = result;
                _alignmentCache.set(cacheKey, result);

                // Route structured JSON to generic UI consumer
                document.getElementById('recomputeMsg')?.classList.add('hidden');
                updateResultUI(result);

                showToast(`${resolvedAlgo.toUpperCase()} alignment complete`, 'success');
            } catch (err) {
                console.error(err);

                const errorTxt =
                    err.message && err.message.trim() !== ''
                        ? err.message
                        : err.toString() !== '[object Object]'
                          ? err.toString()
                          : 'Unknown computation error.';

                showToast('Alignment failed: ' + errorTxt, 'error');

                if (!window.lastAlignmentResult) {
                    const rs = document.getElementById('resultsSection');
                    if (rs) {
                        rs.classList.add('hidden');
                        rs.classList.remove('flex');
                    }
                }
            } finally {
                if (loader) loader.classList.add('hidden');
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = ogHTML;
                }
            }
        });
    }
});
