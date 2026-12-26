/**
 * @file core/scoringMatrix.js
 * @description Parses and provides high-speed O(1) lookup access for character substitution scores.
 * @pipelineLocation Middle-tier utility. Wraps scoringMatricesData.js and serves it to algorithm matrices.
 * @changeImpact Changing the character lookup mapping (e.g. failing to properly map lower-case to upper-case) will result in score failures and immediate undefined results during matrix filling.
 */
import { parsedMatrices } from './scoringMatricesData.js';

const AMBIG_PROTEIN = { B: ['N', 'D'], Z: ['Q', 'E'], U: ['C'] };
const AMBIG_DNA = {
    R: ['A', 'G'],
    Y: ['C', 'T'],
    S: ['G', 'C'],
    W: ['A', 'T'],
    K: ['G', 'T'],
    M: ['A', 'C'],
    B: ['C', 'G', 'T'],
    D: ['A', 'G', 'T'],
    H: ['A', 'C', 'T'],
    V: ['A', 'C', 'G'],
    N: ['A', 'C', 'G', 'T']
};

function _resolveAmbig(code, isDna) {
    return isDna ? AMBIG_DNA[code] || null : AMBIG_PROTEIN[code] || null;
}

const _matrixValidationCache = new Set();

function validateMatrix(matrixName, matrixData) {
    if (_matrixValidationCache.has(matrixName)) return;

    let isSymmetric = true;
    const keys = Object.keys(matrixData);

    // Quick O(1) sample checks
    for (let i = 0; i < Math.min(10, keys.length); i++) {
        for (let j = 0; j < Math.min(10, keys.length); j++) {
            const row = keys[i];
            const col = keys[j];
            if (matrixData[row][col] !== matrixData[col][row]) {
                isSymmetric = false;
                break;
            }
        }
    }

    if (!isSymmetric) {
        console.warn(
            `[BioAlign-Pro] Warning: matrix ${matrixName} contains asymmetrical penalties which may cause directional variance.`
        );
    }
    _matrixValidationCache.add(matrixName);
}

export const getMatrixScore = (a, b, matrixName, mSc, mmSc) => {
    if (!a || !b) return 0;

    if (matrixName === 'IDENTITY') return a === b ? 1 : 0;

    if (a === 'X' || b === 'X') return 0;

    if (matrixName === 'BLASTN' || matrixName === 'CUSTOM') {
        const na = a === 'U' ? 'T' : a;
        const nb = b === 'U' ? 'T' : b;
        const matchScore = mSc !== undefined && mSc !== null && mSc !== '' ? Number(mSc) : (matrixName === 'BLASTN' ? 2 : 1);
        const mismatchScore = mmSc !== undefined && mmSc !== null && mmSc !== '' ? Number(mmSc) : -3;
        if (na === 'N' || nb === 'N') return 0;
        const isDna = true;
        const ra = _resolveAmbig(na, isDna);
        const rb = _resolveAmbig(nb, isDna);
        if (!ra && !rb) return na === nb ? matchScore : mismatchScore;

        const ac = ra || [na],
            bc = rb || [nb];
        let total = 0;
        for (const x of ac) for (const y of bc) total += x === y ? matchScore : mismatchScore;
        return Math.round(total / (ac.length * bc.length));
    }

    const resolvedMatrixName = matrixName === 'EDNAFULL' ? 'DNAFULL' : matrixName;
    let m = parsedMatrices[resolvedMatrixName];
    if (!m) {
        console.warn(`BioAlign-Pro: Matrix '${matrixName}' not found. Falling back to BLOSUM62.`);
        matrixName = 'BLOSUM62';
        m = parsedMatrices[matrixName];
    } else {
        matrixName = resolvedMatrixName;
    }

    validateMatrix(matrixName, m);
    if (!m) return 0;

    const isDna = matrixName === 'BLASTN' || matrixName === 'DNAFULL' || matrixName === 'EDNAFULL';
    const na = isDna && a === 'U' ? 'T' : a;
    const nb = isDna && b === 'U' ? 'T' : b;
    const ra = _resolveAmbig(na, isDna);
    const rb = _resolveAmbig(nb, isDna);

    if (!ra && !rb) {
        return m[na] && m[na][nb] !== undefined ? m[na][nb] : 0;
    }

    const ac = ra || [na],
        bc = rb || [nb];
    let total = 0,
        count = 0;
    for (const x of ac)
        for (const y of bc) {
            total += m[x] && m[x][y] !== undefined ? m[x][y] : 0;
            count++;
        }
    return count > 0 ? Math.round(total / count) : 0;
};
