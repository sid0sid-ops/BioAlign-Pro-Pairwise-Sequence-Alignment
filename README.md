# BioAlign-Pro — Pairwise Sequence Alignment

[![CI/CD Validation](https://github.com/sid0sid-ops/BioAlign-Pro-Pairwise-Sequence-Alignment/actions/workflows/ci.yml/badge.svg)](https://github.com/sid0sid-ops/BioAlign-Pro-Pairwise-Sequence-Alignment/actions/workflows/ci.yml)
[![BioAlign-Pro Suite](https://img.shields.io/badge/Suite-BioAlign--Pro-0ea5e9)](https://sid0sid-ops.github.io/BioAlign-Pro-Homepage/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Browser-based pairwise DNA and protein sequence alignment engine — part of the **[BioAlign-Pro Bioinformatics Tool Suite](https://sid0sid-ops.github.io/BioAlign-Pro-Homepage/)**. Delivers deterministic Needleman-Wunsch, Smith-Waterman, and BLAST-like alignments with EMBOSS/NCBI mathematical parity, zero server setup, and direct NCBI E-utilities sequence import.

## Live Demo

- **BioAlign-Pro Suite Homepage:** https://sid0sid-ops.github.io/BioAlign-Pro-Homepage/
- **Pairwise Sequence Alignment Tool:** https://sid0sid-ops.github.io/BioAlign-Pro-Pairwise-Sequence-Alignment/

![BioAlign-Pro Suite Homepage](docs/screenshots/01_BioAlign-Pro_Suite_Homepage.png)

| Global Alignment (Needleman-Wunsch) | Local Alignment (Smith-Waterman) |
| --- | --- |
| ![Global Alignment Results](docs/screenshots/03_Global_NeedlemanWunsch_Results.png) | ![Local Alignment Results](docs/screenshots/06_Local_SmithWaterman_Results.png) |

| Global DP Heatmap | Local DP Heatmap |
| --- | --- |
| ![Global DP Heatmap](docs/screenshots/05_Global_DP_Heatmap.png) | ![Local DP Heatmap](docs/screenshots/08_Local_DP_Heatmap.png) |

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

## Project Structure

```text
BioAlign-Pro-Pairwise-Sequence-Alignment/
├── algorithms/         # needlemanWunsch, smithWaterman, blastSeedExtend
├── core/               # dpMatrix, traceback, scoringMatrix, alignmentEngine, validator
├── metrics/            # blastStatistics, karlinParams, identity, similarity, phylogenetics
├── services/           # Modular NCBI E-utilities API client (ncbiApi.js)
├── ui/                 # state, rulesEngine, defaults, modeConfigs, controllers
├── visualization/      # heatmapRenderer, alignmentViewer, conservationRenderer
├── export/             # EMBOSS/TXT/CSV/JSON & FASTA exporters
├── js/                 # Application entry point & Canvas2D background animation
├── docs/               # Algorithm specs & screenshots
├── tests/              # Automated Node.js test suites (matrices, DP, stats, transitions, NCBI)
├── .github/workflows/  # CI/CD validation pipeline
├── .env.example        # Optional NCBI API key template
├── LICENSE             # MIT License
├── package.json        # Dependencies & scripts
└── README.md           # Project showcase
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
