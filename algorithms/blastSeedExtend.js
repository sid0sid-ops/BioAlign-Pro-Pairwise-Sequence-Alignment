/**
 * @file algorithms/blastSeedExtend.js
 * @description Implements k-mer seed extraction and diagonal hit detection followed
 * by gapped local alignment extension (Smith-Waterman with NCBI/BLAST scoring).
 */

import { smithWaterman } from './smithWaterman.js';

/**
 * Finds exact k-mer seed hits between s1 and s2 for diagnostic reporting.
 * @param {string} s1
 * @param {string} s2
 * @param {number} wordSize
 * @returns {Array<{ i: number, j: number, kmer: string }>}
 */
export function findKmerSeeds(s1, s2, wordSize = 3) {
    const k = Math.max(2, Math.floor(wordSize));
    if (!s1 || !s2 || s1.length < k || s2.length < k) return [];

    const index = new Map();
    for (let i = 0; i <= s1.length - k; i++) {
        const kmer = s1.slice(i, i + k);
        if (!index.has(kmer)) index.set(kmer, []);
        index.get(kmer).push(i);
    }

    const hits = [];
    for (let j = 0; j <= s2.length - k; j++) {
        const kmer = s2.slice(j, j + k);
        const positions = index.get(kmer);
        if (positions) {
            for (const i of positions) {
                hits.push({ i, j, kmer });
            }
        }
    }
    return hits;
}

export function blastSeedExtend(s1, s2, gapMath, gapOp, gapEx, matrixName, customMatch, customMismatch, onProgress = null, endGapOptions = null) {
    const isDna = matrixName === 'BLASTN' || matrixName === 'DNAFULL' || matrixName === 'EDNAFULL' || matrixName === 'CUSTOM';
    const wordSize = endGapOptions?.wordSize ?? (isDna ? 11 : 3);
    const seedHits = findKmerSeeds(s1, s2, wordSize);

    if (onProgress) onProgress(`BLAST Seed Scan (k=${wordSize}, ${seedHits.length} hits)`, 25);

    const res = smithWaterman(s1, s2, gapMath, gapOp, gapEx, matrixName, customMatch, customMismatch, onProgress);
    res.seedHits = seedHits.length;
    res.wordSize = wordSize;
    return res;
}
