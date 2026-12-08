import { determinant, forwardFacing, maximumLength, squaredLength } from './basis.mjs';
import { archive, ledger, open, ticket } from './format.mjs';
import { apply, mount } from './jig.mjs';
import { available } from './measure.mjs';
import { verdict } from './receiving.mjs';

const el = (id) => document.getElementById(id);
const text = (id, content) => { el(id).textContent = content; };
const point = (v) => `(${v.join(', ')})`;
const moveButtons = [...document.querySelectorAll('[data-move]')];
let state = mount('Wax');

function download(name, value, type) {
  const a = document.createElement('a');
  const local = URL.createObjectURL(new Blob([value], { type }));
  a.href = local;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(local), 1000);
}

function png(id, name) {
  el(id).toBlob((blob) => download(name, blob, 'image/png'), 'image/png');
}

function drawPlate() {
  const canvas = el('old-plate');
  const context = canvas.getContext('2d');
  context.fillStyle = '#eee9d6';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#a59170';
  context.strokeRect(12.5, 12.5, canvas.width - 25, canvas.height - 25);
  context.font = 'bold 17px Georgia';
  context.fillStyle = '#263a31';
  context.fillText('Original tooth plate · squared length', 26, 45);
  state.original.forEach((arm, i) => {
    const y = 76 + i * 43;
    const length = squaredLength(arm);
    context.fillStyle = i ? '#9b492e' : '#425f49';
    context.fillRect(57, y - 13, 3.25 * length, 16);
    context.fillText(['U', 'V'][i], 30, y + 1);
    context.fillText(String(length), 65 + 3.25 * length, y + 1);
  });
}

function drawLattice() {
  const canvas = el('lattice');
  const context = canvas.getContext('2d');
  const [u, v] = state.basis;
  const max = 9;
  const scale = 102 / max;
  const screen = ([x, y]) => [canvas.width / 2 + x * scale, canvas.height / 2 - y * scale];
  function line(a, b, color, weight) {
    const x = screen(a);
    const y = screen(b);
    context.beginPath();
    context.strokeStyle = color;
    context.lineWidth = weight;
    context.moveTo(...x);
    context.lineTo(...y);
    context.stroke();
  }
  context.fillStyle = '#e8e7d3';
  context.fillRect(0, 0, canvas.width, canvas.height);
  line([-2.1 * max, 0], [2.1 * max, 0], '#9b9e84', 1);
  line([0, -1.3 * max], [0, 1.3 * max], '#9b9e84', 1);
  const a = canvas.width / (2 * scale);
  const b = canvas.height / (2 * scale);
  const [originalU, originalV] = state.original;
  const area = determinant(state.original);
  const iBound = Math.ceil((a * Math.abs(originalV[1]) + b * Math.abs(originalV[0])) / area);
  const jBound = Math.ceil((a * Math.abs(originalU[1]) + b * Math.abs(originalU[0])) / area);
  context.fillStyle = '#6f8166';
  for (let i = -iBound; i <= iBound; i += 1) {
    for (let j = -jBound; j <= jBound; j += 1) {
      const [x, y] = screen([i * originalU[0] + j * originalV[0], i * originalU[1] + j * originalV[1]]);
      if (x < 2 || x > canvas.width - 2 || y < 2 || y > canvas.height - 2) continue;
      context.beginPath();
      context.arc(x, y, 2, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.font = 'bold 16px Georgia';
  for (const [arm, color, label] of [[u, '#304a6b', 'U'], [v, '#a83928', 'V']]) {
    line([0, 0], arm, color, 3);
    const [x, y] = screen(arm);
    context.fillStyle = color;
    context.fillRect(x - 3, y - 3, 6, 6);
    context.fillText(label, x + 7, y - 4);
  }
}

function render() {
  const { basis, original, reception, seal, history } = state;
  text('rack-number', `${state.name} · ${state.id}`);
  text('original-measure', `Original U ${point(original[0])}, V ${point(original[1])} · area ${determinant(original)}`);
  text('current-measure', `Area ${determinant(basis)} · max ℓ² ${maximumLength(basis)}`);
  text('seal-number', seal ? `Seal ${seal.id}` : '');
  for (const button of moveButtons) button.disabled = Boolean(seal || !available(basis, history, button.dataset.move));
  el('seal').disabled = Boolean(seal || history.length < 2 || !forwardFacing(basis));
  el('dock').disabled = !seal;
  el('read').disabled = !reception || reception.readings.length === 2;
  el('ticket').disabled = !reception || reception.readings.length === 0;
  text('seat-number', reception ? `${reception.name} ${reception.serial} · source ${reception.seal}` : '');
  text('seat-verdict', reception ? verdict(reception.readings) : '');
  el('witnesses').replaceChildren(...(reception?.readings ?? []).map((row) => {
    const li = document.createElement('li');
    const location = row.covered ? 'covered, reading pending' : `local ${point(row.local)}, frame hole ${point(row.hole)}`;
    const coordinates = row.coordinate?.exact ? ` · integer coordinates ${point(row.coordinate.coeff)}` : row.covered ? '' : ' · outside the lattice';
    li.textContent = `${row.stamp} · ${location}${coordinates}`;
    return li;
  }));
  el('log').replaceChildren(...history.map((row) => {
    const tr = document.createElement('tr');
    for (const value of [row.sequence, row.operation, ...row.basis.map(point), row.area, row.longest]) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(td);
    }
    return tr;
  }));
  drawPlate();
  drawLattice();
}

function change(command) {
  try {
    state = apply(state, command);
    text('message', '');
    render();
  } catch (error) {
    text('message', error.message);
  }
}

for (const button of moveButtons) button.onclick = () => change({ type: 'shear', move: button.dataset.move });
el('mount').onclick = () => { state = mount(el('rack').value); text('message', ''); render(); };
el('seal').onclick = () => change({ type: 'seal' });
el('dock').onclick = () => change({ type: 'dock', station: el('station').value });
el('read').onclick = () => change({ type: 'read' });
el('old-png').onclick = () => png('old-plate', 'original-tooth-plate.png');
el('new-png').onclick = () => png('lattice', 'installed-weft-lattice.png');
el('csv').onclick = () => download('weft-shear-journal.csv', ledger(state), 'text/csv');
el('ticket').onclick = () => download('weft-receiving-ticket.json', JSON.stringify(ticket(state), null, 2), 'application/json');
el('save').onclick = () => download('weft-frame.json', JSON.stringify(archive(state), null, 2), 'application/json');
el('open').onchange = async ({ target }) => {
  const file = target.files[0];
  target.value = '';
  if (!file) return;
  try {
    state = open(JSON.parse(await file.text()));
    el('rack').value = state.name;
    if (state.reception) el('station').value = state.reception.name;
    text('message', `Restored ${state.id}.`);
    render();
  } catch (error) {
    text('message', error.message);
  }
};
render();

// Dual extending-arm obstacle ferry and the independent intake bench. The hand
// off always serializes the current ordinary bench through its own real archive
// machinery first; the ferry opens only an independent replay of that record and
// never mutates this ordinary state.
import { mountFerryUI } from './ferry-ui.mjs';
mountFerryUI(document, {
  getSeed: () => archive(state),
  notify: (msg) => text('message', msg),
});
