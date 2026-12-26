# BioAlign-Pro — Pairwise Sequence Alignment

[![CI/CD Validation](https://github.com/sid0sid-ops/BioAlign-Pro-Pairwise-Sequence-Alignment/actions/workflows/ci.yml/badge.svg)](https://github.com/sid0sid-ops/BioAlign-Pro-Pairwise-Sequence-Alignment/actions/workflows/ci.yml)
[![BioAlign-Pro Suite](https://img.shields.io/badge/Suite-BioAlign--Pro-0ea5e9)](https://sid0sid-ops.github.io/BioAlign-Pro-Homepage/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Browser-based pairwise DNA and protein sequence alignment engine — part of the BioAlign-Pro Bioinformatics Tool Suite. Delivers deterministic Needleman-Wunsch, Smith-Waterman, and BLAST-like alignments with EMBOSS/NCBI mathematical parity, zero server setup, and direct NCBI E-utilities sequence import.

## How It Works

```mermaid
flowchart TD
    A["Sequence Input (Paste / FASTA / File)"] --> V["Input Validation & Normalization"]
    N["NCBI E-utilities / UniProt Fetch"] --> V
    S["Share Link Hash Parameters"] --> M

    V --> M["Mode & Parameter Router (Protein / DNA)"]
    M --> SM["Substitution Matrix (BLOSUM / PAM / EDNAFULL / BLASTN)"]
    M --> GM["Gap Model (EMBOSS Affine / NCBI Affine / Linear)"]

    SM --> DP["Alignment Engine (Web Worker / Float64Array)"]
    GM --> DP

    DP --> NW["Global: Needleman-Wunsch"]
    DP --> SW["Local: Smith-Waterman"]
    DP --> BL["Seed-and-Extend: BLAST-like"]

    NW --> TB["Traceback & Path Reconstruction"]
    SW --> TB
    BL --> TB

    TB --> ST["Metrics & Statistics (Identity, Similarity, Bit Score, E-value)"]
    ST --> VIZ["Visualization (Aligned View, DP Heatmap, Cell Inspector)"]
    ST --> CMP["Comparison Lab (EMBOSS vs NCBI, Sweep Matrices)"]
    ST --> EXP["Export (TXT, CSV, JSON, FASTA)"]
```

## Key Features

- **Global, Local & BLAST-like Algorithms:** `Needleman-Wunsch` (global), `Smith-Waterman` (local), and `BLAST` seed-and-extend modes running in `Float64Array` precision.
- **EMBOSS & NCBI Gap Models:** Full Gotoh affine (`gapOpen + (k - 1) × gapExtend`) and linear (`k × gapCost`) gap penalties with automatic parameter switching across DNA/Protein and algorithm modes.
- **Validated Substitution Matrices:** Complete symmetric matrices for `BLOSUM45`, `BLOSUM50`, `BLOSUM62`, `BLOSUM80`, `BLOSUM90`, `PAM30`, `PAM70`, `PAM250`, `DNAFULL`/`EDNAFULL`, `BLASTN`, and `IDENTITY`, plus IUPAC ambiguity handling.
- **Statistical & Evolutionary Metrics:** Karlin-Altschul Bit Scores & E-values (local & BLAST modes), Percent Identity, Matrix Similarity (positives), Gap Block Analytics, and Jukes-Cantor / Poisson evolutionary distances.
- **Modular NCBI E-utilities Integration:** Fetch DNA (`nuccore`) or protein (`protein`) FASTA records directly by accession ID via `services/ncbiApi.js`, with accession-type validation and optional API key support (see `.env.example`).

## Tech Stack

- **Core Engine:** Vanilla JavaScript (ES2022 Modules), `Float64Array` / `Uint8Array` typed DP buffers, Web Workers
- **UI & Visualization:** HTML5, Tailwind CSS, Canvas2D background animation & DP heatmap renderer
- **Build & Tooling:** `esbuild`, `tailwindcss`, `eslint`, Node.js built-in test runner (`node --test`)
- **CI/CD:** GitHub Actions matrix (Node 20 & Node 22) running syntax, matrices, DP parity, statistics, state transitions, NCBI API tests, and production builds

## Quick Start / Installation

```bash
# 1. Clone the repository
git clone https://github.com/sid0sid-ops/BioAlign-Pro-Pairwise-Sequence-Alignment.git
cd BioAlign-Pro-Pairwise-Sequence-Alignment

# 2. Install dependencies
npm install

# 3. Run the full scientific validation test suite
npm test

# 4. Build production CSS & JS bundle (outputs to dist/main.js)
npm run build

# 5. Serve locally
npm run dev
```

## Usage Example

Run a pairwise alignment directly in Node.js using the core engine:

```js
import { runAlignmentSync } from './core/alignmentEngine.js';

const result = runAlignmentSync(
  'ACGTAAACGT',
  'ACGTCGT',
  'dna',
  'affine',
  10,     // gapOpen (EMBOSS convention)
  0.5,    // gapExtend
  'DNAFULL',
  undefined,
  undefined,
  'global'
);

console.log(result.alignedSeq1);      // ACGTAAACGT
console.log(result.alignedSeq2);      // ACGT---CGT
console.log(result.stats.rawScore);   // 24
console.log(result.stats.identity);   // 70.00
```

## Recommended GitHub Repository Metadata

When configuring the **About** section on GitHub:
- **Description:** `Browser-based pairwise DNA & protein sequence alignment tool — part of the BioAlign-Pro Bioinformatics Suite.`
- **Website:** `https://sid0sid-ops.github.io/BioAlign-Pro-Pairwise-Sequence-Alignment/`
- **Topics:** `bioinformatics`, `sequence-alignment`, `needleman-wunsch`, `smith-waterman`, `javascript`

## Author & Acknowledgements

**Siddharth Tripathi** — Lead Architect & Developer  
*M.Sc. Centre for Systems Biology & Bioinformatics, Panjab University.*

Special gratitude to **Dr. Ashok Kumar** (Assistant Professor, Panjab University) for continued guidance and academic mentorship.

## License

Licensed under the [MIT License](LICENSE).
