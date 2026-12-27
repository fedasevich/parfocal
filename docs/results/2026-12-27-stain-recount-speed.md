# Recounting stained cells in the browser

- Date: 2026-12-27
- Backlog: PILOT-165 (a doctor picks the dark cells with a cutoff and sees them change at once)
- Kind: speed
- Machine: the owner's Mac, Node, made-up densities, 5,000 cells marked by hand, 60 different cutoffs per size.
- Code: `cellStateIndexes` and `stainNumbers` in `packages/viewer-engine/src/nuclei/cell-stain.ts`. Drawing the outlines again is not part of the time.

| Cells | Darkness of all cells, once | Histogram, once | Recount, median | Recount, 95th percentile |
| --- | --- | --- | --- | --- |
| 100,000 | 1.0 ms | 1.7 ms | 1.2 ms | 2.1 ms |
| 1,000,000 | 5.3 ms | 9.7 ms | 8.2 ms | 8.7 ms |

A recount of a million cells fits in one frame of 16 ms, so the browser counts while the handle moves and the server is asked only to save the cutoff.
