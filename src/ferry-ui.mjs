import { OBSTACLE } from './continuum.mjs';
import { attempt, completionPlans, frameText, nonInferior, openFerry, preview, setLimit, setPort } from './ferry.mjs';
import { archiveFerry, openFerryArchive } from './ferry-archive.mjs';
import { open as openOrdinary } from './format.mjs';
import { archiveCase, intakeStep, makeOrder, openCase, openIntake, validateOrder } from './intake.mjs';
import { drawFerry } from './ferry-view.mjs';

const point = (p) => `(${p[0]}, ${p[1]})`;

function download(name, value, type) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([value], { type }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const readFile = (input) => new Promise((resolve, reject) => {
  const file = input.files[0];
  input.value = '';
  if (!file) return resolve(null);
  file.text().then((t) => resolve(JSON.parse(t))).catch(reject);
});

// Binds every ferry/intake control inside `root`. The standalone page calls the
// same factory, so the 390px scene runs identical rules with no duplicated code.
export function mountFerryUI(root, { ordinaryState, getSeed, notify }) {
  const el = (id) => root.querySelector(`#${id}`);
  const message = (txt) => { const m = el('ferry-message'); if (m) m.textContent = txt; };
  let ferry = null;
  let bench = null;
  let preference = 'A-first';
  let lastEvidence = null;
  let replayBeat = 0;
  // Records opened via cold-open carry their own real ordinary source; the
  // standalone page has no live bench and resolves new exports from this seed.
  let recordSeed = null;
  const resolveSeed = () => {
    try { return getSeed ? getSeed() : recordSeed; }
    catch (error) { if (recordSeed) return recordSeed; throw error; }
  };

  function requireFerry() {
    if (!ferry) { message('Hand off the real single-U- Wax bench first.'); return false; }
    return true;
  }

  function renderFerry() {
    if (!ferry) return;
    const beat = ferry.beats[Math.min(replayBeat, ferry.beats.length - 1)];
    drawFerry(el('ferry-canvas'), {
      basis: beat.basis, cargo: beat.cargo, ports: beat.ports,
      evidence: replayBeat === ferry.beats.length - 1 ? lastEvidence : null,
      beat: beat.clock, clock: ferry.clock, limit: ferry.limit, status: beat.status,
    });
    el('ferry-frame').textContent = frameText(ferry.basis);
    el('ferry-status').textContent = `clock ${ferry.clock}/${ferry.limit} · ${ferry.status}`;
    el('ferry-cargo').textContent = `A on ${ferry.cargo.A.arm} → ${point(ferry.ports.A)}${ferry.cargo.A.delivered ? ` (delivered beat ${ferry.cargo.A.delivered})` : ''} · B on ${ferry.cargo.B.arm} → ${point(ferry.ports.B)}${ferry.cargo.B.delivered ? ` (delivered beat ${ferry.cargo.B.delivered})` : ''}`;
    el('ferry-history').textContent = ferry.history.map(frameText).join('  |  ');
    el('replay').max = String(ferry.beats.length - 1);
    el('replay').value = String(replayBeat);
    el('replay-label').textContent = `Replay beat ${replayBeat}/${ferry.beats.length - 1}`;
    const closed = ferry.status !== 'open';
    for (const button of root.querySelectorAll('[data-ferry-move]')) button.disabled = closed;
    el('auto-step').disabled = closed;
    el('port-a').value = ferry.ports.A.join(',');
    el('port-b').value = ferry.ports.B.join(',');
    el('limit-input').value = String(ferry.limit);
    el('port-a').disabled = ferry.cargo.A.delivered !== null || closed;
    el('port-b').disabled = ferry.cargo.B.delivered !== null || closed;
    el('limit-input').disabled = closed;
    renderPlan();
  }

  function renderPlan() {
    const pv = preview(ferry, preference);
    const list = el('plan-list');
    list.replaceChildren();
    if (!pv) {
      const li = document.createElement('li');
      li.textContent = completionPlans(ferry).length === 0
        ? 'No safe completion remains within the shared budget; the live scene is preserved.'
        : 'No non-inferior completion available.';
      list.append(li);
      el('auto-step').disabled = true;
      return;
    }
    const li = document.createElement('li');
    li.textContent = `${preference} · route ${pv.route.join(' → ')} · first real deliveries A@${pv.deliverA}, B@${pv.deliverB} · ends ${frameText(pv.final)}`;
    list.append(li);
    for (const plan of nonInferior(completionPlans(ferry))) {
      if (plan.route.join() === pv.route.join()) continue;
      const other = document.createElement('li');
      other.textContent = `alternative ${plan.route.join(' → ')} · A@${plan.deliverA}, B@${plan.deliverB}`;
      list.append(other);
    }
    el('auto-step').disabled = ferry.status !== 'open';
  }

  function handoff() {
    try {
      const seed = resolveSeed();
      ferry = openFerry(seed);
      replayBeat = 0;
      lastEvidence = null;
      message('Ferry case opened on an independent copy; the ordinary Wax archive stays untouched.');
      renderFerry();
    } catch (error) { message(error.message); }
  }

  function doMove(move) {
    if (!requireFerry()) return;
    const result = attempt(ferry, move);
    if (!result.ok) {
      lastEvidence = result.evidence;
      message(result.reason + (result.evidence ? ` Witness: lambda=${result.evidence.lambda === null ? '—' : Math.round(result.evidence.lambda * 1e6) / 1e6}, s=${result.evidence.rodParameter === null ? '—' : Math.round(result.evidence.rodParameter * 1e6) / 1e6}, face=${result.evidence.face}, distance=${Math.round(result.evidence.distance * 1e6) / 1e6} ≤ 1/4.` : ''));
      renderFerry();
      return;
    }
    ferry = result.ferry;
    lastEvidence = null;
    replayBeat = ferry.beats.length - 1;
    message(`Real ${move} committed${result.deliveries.length ? ` · delivered ${result.deliveries.join(' and ')} at its own port` : ''}.`);
    renderFerry();
  }

  // --- wiring ---
  el('handoff').onclick = handoff;
  for (const button of root.querySelectorAll('[data-ferry-move]')) {
    button.onclick = () => doMove(button.dataset.ferryMove);
  }
  el('preference').onchange = ({ target }) => { preference = target.value; renderPlan(); };
  el('auto-step').onclick = () => {
    if (!requireFerry()) return;
    const pv = preview(ferry, preference);
    if (!pv) return message('No safe completion to adopt.');
    doMove(pv.firstMove);
  };
  function applyPort(tag, input) {
    const parts = input.value.split(',').map((n) => Number.parseInt(n.trim(), 10));
    const r = setPort(ferry, tag, parts);
    message(r.ok ? `Target of undelivered ${tag} updated.` : r.reason);
    renderFerry();
  }
  el('port-a').onchange = () => requireFerry() && applyPort('A', el('port-a'));
  el('port-b').onchange = () => requireFerry() && applyPort('B', el('port-b'));
  el('limit-input').onchange = () => {
    if (!requireFerry()) return;
    const r = setLimit(ferry, Number.parseInt(el('limit-input').value, 10));
    message(r.ok ? 'Shared move limit updated.' : r.reason);
    renderFerry();
  };
  el('ferry-save').onclick = () => { if (requireFerry()) download('weft-ferry.json', JSON.stringify(archiveFerry(ferry), null, 2), 'application/json'); };
  el('ferry-open').onchange = async ({ target }) => {
    try {
      const record = await readFile(target);
      if (!record) return;
      if (record.version === 'weft-lattice-1') {
        // An ordinary single-U- archive may enter the standalone bench as the
        // real source; it goes through the original product replay first and a
        // fresh ferry opens on an independent copy, never mutating the archive.
        const seedState = openOrdinary(record);
        const seed = { version: record.version, state: seedState, check: record.check };
        ferry = openFerry(seed);
        recordSeed = seed;
        replayBeat = ferry.beats.length - 1;
        lastEvidence = null;
        message('Cold-opened the real ordinary U- archive and opened a fresh ferry case.');
        renderFerry();
        return;
      }
      ferry = openFerryArchive(record);
      recordSeed = ferry.seed;
      replayBeat = ferry.beats.length - 1;
      lastEvidence = null;
      message('Cold-opened ferry case from real replay.');
      renderFerry();
    } catch (error) { message(error.message); }
  };
  el('replay').oninput = ({ target }) => { replayBeat = Number(target.value); renderFerry(); };
  el('order-export').onclick = () => {
    if (!requireFerry()) return;
    const order = makeOrder({
      seed: resolveSeed(),
      ports: ferry.ports,
      limit: ferry.limit,
      controls: preference === 'A-first' ? ['V+', 'U+', 'V-', 'U+', 'V-'] : ['V+', 'U+', 'U+', 'V-', 'U+'],
      claims: { arrival: preference === 'A-first' ? { A: 4, B: 5 } : { A: 5, B: 4 } },
    });
    download('weft-intake-order.json', JSON.stringify(order, null, 2), 'application/json');
  };

  // --- intake bench ---
  function renderBench() {
    if (!bench) return;
    const beat = bench.ferry.beats[bench.ferry.beats.length - 1];
    // On the standalone page the intake canvas is hidden; draw onto the shared
    // ferry canvas instead so the 390px scene still shows every real entity.
    const target = el('intake-canvas').hidden ? el('ferry-canvas') : el('intake-canvas');
    drawFerry(target, {
      basis: beat.basis, cargo: beat.cargo, ports: beat.ports,
      evidence: bench.refusal?.evidence ?? null,
      beat: bench.ferry.clock, clock: bench.ferry.clock, limit: bench.ferry.limit, status: bench.verdict,
    });
    el('intake-state').textContent = `verdict ${bench.verdict} · executed ${bench.executed.length} · pending ${bench.pending.length} · clock ${bench.ferry.clock}/${bench.ferry.limit}`;
    el('intake-tray').replaceChildren(...bench.executed.map((row, i) => {
      const li = document.createElement('li');
      li.textContent = `${i + 1}. ${row.move} → ${frameText(row.basis)}${row.deliveries.length ? ` · unload ${row.deliveries.join('+')}` : ''}`;
      return li;
    }));
    el('intake-step').disabled = bench.verdict !== 'Pending' || bench.pending.length === 0;
  }
  el('intake-load').onchange = async ({ target }) => {
    try {
      const order = await readFile(target);
      if (!order) return;
      const problem = validateOrder(order);
      if (problem) return message(problem);
      bench = openIntake(order, resolveSeed());
      recordSeed = bench.seed;
      message('Work order loaded into the pending tray; claims are not signed yet.');
      renderBench();
    } catch (error) { message(error.message); }
  };
  el('intake-step').onclick = () => {
    if (!bench) return message('Load a work order first.');
    const r = intakeStep(bench);
    message(r.ok ? `Executed ${bench.executed.at(-1).move} locally.` : r.reason);
    renderBench();
  };
  el('intake-save').onclick = () => { if (bench) download('weft-intake-case.json', JSON.stringify(archiveCase(bench), null, 2), 'application/json'); };
  el('intake-open').onchange = async ({ target }) => {
    try {
      const record = await readFile(target);
      if (!record) return;
      bench = openCase(record);
      recordSeed = bench.seed;
      message('Cold-opened intake case; local real steps were replayed and preserved.');
      renderBench();
    } catch (error) { message(error.message); }
  };

  // Static obstacle caption.
  const cap = el('obstacle-caption');
  if (cap) cap.textContent = `Closed circular obstacle center ${point(OBSTACLE.center)}, radius 1/4 · work domain: both arm squared lengths ≤ 100 throughout every sweep`;

  return {
    render: renderFerry,
    hasFerry: () => ferry !== null,
    setEvidence: (e) => { lastEvidence = e; renderFerry(); },
  };
}
