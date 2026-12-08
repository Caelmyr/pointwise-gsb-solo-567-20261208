import { mountFerryUI } from './ferry-ui.mjs';

// Standalone 390px cold-open scene. It starts empty: only ferry or intake
// archives (which embed their own real ordinary source) can enter here. There
// is no live ordinary bench, so no getSeed callback is supplied; the shared UI
// resolves the seed from whatever record was cold-opened.
mountFerryUI(document, {});

// The intake canvas is used on demand inside the shared renderer; keep the page
// to a single visible canvas at 390px width.
document.querySelector('#intake-canvas').hidden = true;
document.querySelector('#handoff').hidden = true;
