// Thornbanner Tactics — game controller. Owns the battle state, the turn
// flow (hero activations by click/keyboard, enemy activations by the AI),
// animation timing, and the staged scenes used for screenshots (?shot=…).

import { CLASSES, MAPS } from './data.js';
import {
  activeUnit, attackTargets, buildOrder, checkEnd, createBattle, forecast,
  healTargets, key, reachableTiles, resolveAttack, resolveHeal, terrainAt, unitAt,
} from './board.js';
import { planEnemyTurn } from './ai.js';
import { renderApp } from './render.js';
import { isMuted, setMuted, sfx } from './audio.js';

const root = document.getElementById('app');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = params.get('seed') ?? 'thornbanner-1';

let battle;
let generation = 0;
const view = {
  battle: null, highlights: new Map(), cursor: { x: 0, y: 0 },
  inspected: null, forecast: null, targetId: null, activeId: null,
  floats: [], flashId: null, log: [], overlay: null,
  canAct: false, canUndo: false, muted: false, seed,
};
let busy = false;
let hasMoved = false;
let movedFrom = null;
let pendingTargetId = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const render = () => { view.battle = battle; renderApp(root, view); };
function log(text, kind = '') {
  view.log.push({ text, kind });
  statusEl.textContent = text;
}

/* ---------------- battle setup ---------------- */

function startMap(mapIndex, heroHp = {}) {
  generation += 1;
  battle = createBattle(mapIndex, `${seed}-map${mapIndex}`, heroHp);
  view.log = [];
  view.overlay = null;
  view.floats = [];
  busy = false;
  log(`${battle.map.name}: ${battle.map.objective}`, 'gold');
  log('Fastest units act first — watch the turn order.', '');
  buildOrder(battle);
  startActivation();
}

function heroCarryHp() {
  const carry = {};
  for (const u of battle.units.filter((x) => x.side === 'hero')) {
    const nextMax = u.maxHp + 3; // level-up growth on the next map
    carry[u.id] = u.alive
      ? Math.min(nextMax, u.hp + Math.ceil((nextMax - u.hp) / 2))
      : Math.ceil(nextMax / 3);
  }
  return carry;
}

/* ---------------- turn flow ---------------- */

function startActivation() {
  view.forecast = null;
  view.targetId = null;
  pendingTargetId = null;
  hasMoved = false;
  movedFrom = null;
  view.canUndo = false;

  while (battle.turnIndex < battle.order.length) {
    const next = activeUnit(battle);
    if (next?.alive) break;
    battle.turnIndex += 1;
  }
  if (battle.turnIndex >= battle.order.length) {
    battle.round += 1;
    buildOrder(battle);
    log(`— Round ${battle.round} —`, 'gold');
    return startActivation();
  }

  const unit = activeUnit(battle);
  view.activeId = unit.id;
  view.inspected = unit;
  view.cursor = { x: unit.x, y: unit.y };

  const ground = terrainAt(battle, unit.x, unit.y);
  if (ground.heal && unit.hp < unit.maxHp) {
    const mended = Math.min(ground.heal, unit.maxHp - unit.hp);
    unit.hp += mended;
    log(`${unit.name} rests on the Old Fort (+${mended} HP).`, 'good');
  }

  if (unit.side === 'hero') {
    busy = false;
    view.canAct = true;
    refreshHighlights();
    sfx.turn();
    render();
  } else {
    busy = true;
    view.canAct = false;
    view.highlights = new Map();
    render();
    const gen = generation;
    setTimeout(() => { if (gen === generation) enemyActivation(unit); }, 620);
  }
}

function refreshHighlights() {
  const unit = activeUnit(battle);
  view.highlights = new Map();
  if (!unit || unit.side !== 'hero') return;
  if (!hasMoved) {
    for (const node of reachableTiles(battle, unit).values()) {
      if (node.x === unit.x && node.y === unit.y) continue;
      view.highlights.set(key(node.x, node.y), 'hl-move');
    }
  }
  for (const t of attackTargets(battle, unit)) view.highlights.set(key(t.x, t.y), 'hl-attack');
  for (const t of healTargets(battle, unit)) view.highlights.set(key(t.x, t.y), 'hl-heal');
}

function endActivation() {
  const unit = activeUnit(battle);
  if (unit) unit.acted = true;
  view.canAct = false;
  view.canUndo = false;
  view.highlights = new Map();
  view.forecast = null;
  view.targetId = null;
  pendingTargetId = null;
  if (checkEnd(battle)) return showEnd();
  battle.turnIndex += 1;
  render();
  const gen = generation;
  setTimeout(() => { if (gen === generation) startActivation(); }, 260);
}

function showEnd() {
  busy = true;
  view.canAct = false;
  view.highlights = new Map();
  const victory = battle.over === 'victory';
  const heroesAlive = battle.units.filter((u) => u.alive && u.side === 'hero').length;
  if (victory) sfx.victory(); else sfx.defeat();
  log(victory ? 'The Covenant breaks and runs!' : 'The Thornbanner has fallen…', victory ? 'good' : 'bad');
  view.overlay = {
    kind: battle.over,
    final: battle.mapIndex === MAPS.length - 1,
    stars: heroesAlive === 5 ? 3 : heroesAlive >= 4 ? 2 : 1,
    rounds: battle.round,
    stats: battle.stats,
    text: victory
      ? (battle.mapIndex === MAPS.length - 1
        ? 'Warlord Vane is beaten and the vale is free. Bram plants the thorn banner on the keep wall as the sun comes up.'
        : 'The field is yours. The wounded are bound, the banner raised, and the road onward lies open.')
      : 'The vale goes quiet under a tattered banner. Regroup, rethink the ground, and march again.',
  };
  render();
}

/* ---------------- actions ---------------- */

async function stepAlong(unit, path) {
  const gen = generation;
  for (const step of path.slice(1)) {
    if (gen !== generation) return;
    unit.x = step.x;
    unit.y = step.y;
    sfx.step();
    render();
    await sleep(125);
  }
  unit.movedTiles = Math.max(0, path.length - 1);
}

function showFloats(events) {
  for (const e of events) {
    if (e.kind === 'death') {
      view.floats.push({ x: e.unit.x, y: e.unit.y, text: 'FALLEN', kind: 'crit' });
      log(`${e.unit.name} has fallen!`, e.unit.side === 'hero' ? 'bad' : 'good');
      sfx.death();
    } else {
      view.floats.push({
        x: e.unit.x, y: e.unit.y,
        text: `-${e.amount}${e.crit ? '!' : ''}`,
        kind: e.crit ? 'crit' : '',
      });
      view.flashId = e.unit.id;
    }
  }
  render();
  setTimeout(() => { view.floats = []; view.flashId = null; render(); }, 1100);
}

async function performAttack(attacker, defender) {
  busy = true;
  view.canAct = false;
  view.forecast = null;
  view.targetId = defender.id;
  const hpBefore = defender.hp;
  const events = resolveAttack(battle, attacker, defender);
  const main = events.find((e) => e.kind === 'hit');
  log(`${attacker.name} strikes ${defender.name} for ${main.amount}${main.crit ? ' — CRITICAL!' : ''} (${hpBefore}→${defender.hp} HP).`,
    attacker.side === 'hero' ? 'good' : 'bad');
  for (const e of events.filter((x) => x.kind === 'splash')) {
    log(`Embers splash ${e.unit.name} for ${e.amount}.`, '');
  }
  const counter = events.find((e) => e.kind === 'counter');
  if (counter) log(`${defender.name} counters for ${counter.amount}.`, attacker.side === 'hero' ? 'bad' : 'good');
  if (main.crit) sfx.crit(); else sfx.hit();
  showFloats(events);
  await sleep(780);
  endActivation();
}

async function performHeal(healer, target) {
  busy = true;
  view.canAct = false;
  view.forecast = null;
  const amount = resolveHeal(battle, healer, target);
  log(`${healer.name} mends ${target.name} for ${amount} HP.`, 'good');
  sfx.heal();
  view.floats.push({ x: target.x, y: target.y, text: `+${amount}`, kind: 'heal' });
  render();
  setTimeout(() => { view.floats = []; render(); }, 1100);
  await sleep(650);
  endActivation();
}

async function enemyActivation(unit) {
  const plan = planEnemyTurn(battle, unit);
  if (plan.moveTo && (plan.moveTo.x !== unit.x || plan.moveTo.y !== unit.y)) {
    await stepAlong(unit, plan.moveTo.path);
  } else {
    unit.movedTiles = 0;
  }
  if (plan.target?.alive) {
    log(`${unit.name} closes on ${plan.target.name}!`, 'bad');
    render();
    await sleep(240);
    return performAttack(unit, plan.target);
  }
  log(`${unit.name} advances over the ${terrainAt(battle, unit.x, unit.y).name.toLowerCase()}.`, '');
  render();
  await sleep(380);
  endActivation();
}

/* ---------------- player input ---------------- */

function previewForecast(attacker, defender) {
  if (CLASSES[attacker.cls].heal && defender.side === attacker.side) {
    view.forecast = {
      heal: true, attacker, defender,
      amount: Math.min(CLASSES[attacker.cls].heal, defender.maxHp - defender.hp),
    };
  } else {
    view.forecast = { attacker, defender, ...forecast(battle, attacker, defender) };
  }
  view.targetId = defender.id;
  view.inspected = defender;
}

async function onTile(x, y) {
  if (busy || view.overlay) return;
  const unit = activeUnit(battle);
  if (!unit || unit.side !== 'hero') return;
  view.cursor = { x, y };
  const occupant = unitAt(battle, x, y);

  if (occupant && pendingTargetId === occupant.id) {
    pendingTargetId = null;
    if (occupant.side === 'foe') return performAttack(unit, occupant);
    return performHeal(unit, occupant);
  }
  if (occupant && occupant.side === 'foe' && attackTargets(battle, unit).includes(occupant)) {
    pendingTargetId = occupant.id;
    previewForecast(unit, occupant);
    sfx.select();
    return render();
  }
  if (occupant && occupant.side === 'hero' && healTargets(battle, unit).includes(occupant)) {
    pendingTargetId = occupant.id;
    previewForecast(unit, occupant);
    sfx.select();
    return render();
  }
  if (!hasMoved) {
    const node = reachableTiles(battle, unit).get(key(x, y));
    if (node && (x !== unit.x || y !== unit.y)) {
      busy = true;
      view.forecast = null;
      pendingTargetId = null;
      movedFrom = { x: unit.x, y: unit.y };
      // Mark the route gold while the hero walks it.
      for (const step of node.path) view.highlights.set(key(step.x, step.y), 'hl-path');
      render();
      await stepAlong(unit, node.path);
      hasMoved = true;
      view.canUndo = true;
      busy = false;
      log(`${unit.name} moves to the ${terrainAt(battle, x, y).name.toLowerCase()}.`, '');
      refreshHighlights();
      const targets = [...attackTargets(battle, unit), ...healTargets(battle, unit)];
      if (targets.length === 0) log('No foe in reach — Wait to end the turn, or Undo.', '');
      return render();
    }
  }
  if (occupant) view.inspected = occupant;
  view.forecast = null;
  view.targetId = null;
  pendingTargetId = null;
  render();
}

function onHover(x, y) {
  if (busy || view.overlay) return;
  view.cursor = { x, y };
  const occupant = unitAt(battle, x, y);
  const unit = activeUnit(battle);
  if (occupant) view.inspected = occupant;
  if (unit?.side === 'hero' && occupant && occupant.id !== pendingTargetId) {
    const canHit = occupant.side === 'foe' && attackTargets(battle, unit).includes(occupant);
    const canHeal = occupant.side === 'hero' && healTargets(battle, unit).includes(occupant);
    if (canHit || canHeal) previewForecast(unit, occupant);
    else if (!pendingTargetId) { view.forecast = null; view.targetId = null; }
  }
  render();
}

function doWait() {
  if (busy || view.overlay) return;
  const unit = activeUnit(battle);
  if (unit?.side !== 'hero') return;
  log(`${unit.name} holds position.`, '');
  endActivation();
}

function doUndo() {
  if (busy || !view.canUndo || !movedFrom) return;
  const unit = activeUnit(battle);
  unit.x = movedFrom.x;
  unit.y = movedFrom.y;
  unit.movedTiles = 0;
  hasMoved = false;
  movedFrom = null;
  view.canUndo = false;
  view.forecast = null;
  pendingTargetId = null;
  refreshHighlights();
  render();
}

root.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (button) {
    const action = button.dataset.action;
    if (action === 'wait') doWait();
    else if (action === 'undo') doUndo();
    else if (action === 'close-help') { view.overlay = null; render(); }
    else if (action === 'next-map') startMap(battle.mapIndex + 1, heroCarryHp());
    else if (action === 'restart') startMap(0);
    return;
  }
  const tile = event.target.closest('.tile');
  if (tile) onTile(Number(tile.dataset.x), Number(tile.dataset.y));
});

root.addEventListener('mousemove', (event) => {
  const tile = event.target.closest('.tile');
  if (tile) {
    const x = Number(tile.dataset.x);
    const y = Number(tile.dataset.y);
    if (x !== view.cursor.x || y !== view.cursor.y) onHover(x, y);
  }
});

document.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (k === 'h') {
    view.overlay = view.overlay?.kind === 'help' ? null : { kind: 'help' };
    return render();
  }
  if (k === 'm') {
    setMuted(!isMuted());
    view.muted = isMuted();
    return render();
  }
  if (busy || view.overlay) return;
  const moves = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] };
  if (moves[k]) {
    event.preventDefault();
    view.cursor.x = Math.min(battle.width - 1, Math.max(0, view.cursor.x + moves[k][0]));
    view.cursor.y = Math.min(battle.height - 1, Math.max(0, view.cursor.y + moves[k][1]));
    onHover(view.cursor.x, view.cursor.y);
  } else if (k === 'enter') onTile(view.cursor.x, view.cursor.y);
  else if (k === ' ') { event.preventDefault(); doWait(); }
  else if (k === 'u') doUndo();
});

/* ---------------- staged screenshot scenes ---------------- */

function place(id, x, y, hp) {
  const u = battle.units.find((unit) => unit.id === id);
  u.x = x; u.y = y;
  if (hp !== undefined) u.hp = hp;
  return u;
}

function stageShot(kind) {
  busy = true; // staged scenes never advance on their own
  if (kind === 'cover') {
    const bram = place('bram', 3, 4, 24);
    place('sella', 3, 6, 26); place('wren', 2, 3, 21); place('odo', 2, 5, 17); place('mira', 3, 2, 22);
    const ghor = place('foe-0', 4, 4, 21);
    place('foe-1', 6, 2, 22); place('foe-2', 10, 3, 18); place('foe-3', 8, 6, 32);
    place('foe-4', 10, 5, 20); place('foe-5', 7, 7, 15);
    battle.round = 2;
    buildOrder(battle);
    battle.turnIndex = battle.order.indexOf('bram');
    for (let i = 0; i < battle.turnIndex; i++) battle.units.find((u) => u.id === battle.order[i]).acted = true;
    view.activeId = 'bram';
    view.cursor = { x: 4, y: 4 };
    view.log = [
      { text: 'Map 1 · Thornwood Ford: Rout the Covenant raiders at the ford.', kind: 'gold' },
      { text: 'Vess darts through the thornwood.', kind: '' },
      { text: 'Wren shoots Pell for 7 (25→18 HP).', kind: 'good' },
      { text: 'Bram holds the ford against Ghor.', kind: '' },
    ];
    refreshHighlights();
    previewForecast(bram, ghor);
    pendingTargetId = ghor.id;
    view.canAct = true;
  } else if (kind === 'target') {
    const wren = place('wren', 8, 1, 21);
    place('bram', 5, 4, 27); place('sella', 6, 6, 20); place('odo', 4, 5, 19); place('mira', 4, 3, 22);
    const pell = place('foe-2', 10, 2, 14);
    place('foe-0', 8, 4, 32); place('foe-1', 7, 3, 22); place('foe-3', 9, 6, 25);
    place('foe-4', 10, 5, 20); place('foe-5', 8, 7, 22);
    battle.round = 3;
    buildOrder(battle);
    battle.turnIndex = battle.order.indexOf('wren');
    for (let i = 0; i < battle.turnIndex; i++) battle.units.find((u) => u.id === battle.order[i]).acted = true;
    view.activeId = 'wren';
    view.cursor = { x: 10, y: 2 };
    view.log = [
      { text: '— Round 3 —', kind: 'gold' },
      { text: 'Sella charges Marsh for 11 (32→25 HP) — CRITICAL!', kind: 'good' },
      { text: 'Wren takes the high hill: +1 range.', kind: '' },
    ];
    refreshHighlights();
    previewForecast(wren, pell);
    pendingTargetId = pell.id;
    view.canAct = true;
  } else if (kind === 'enemy') {
    place('bram', 3, 4, 18); place('sella', 3, 6, 14); place('wren', 2, 3, 21);
    place('odo', 2, 5, 12); place('mira', 3, 2, 22);
    const vess = place('foe-1', 5, 4, 22);
    place('foe-0', 7, 4, 32); place('foe-2', 9, 3, 18); place('foe-3', 8, 6, 32);
    place('foe-4', 9, 5, 20); place('foe-5', 7, 7, 22);
    battle.round = 2;
    buildOrder(battle);
    battle.turnIndex = battle.order.indexOf('foe-1');
    for (let i = 0; i < battle.turnIndex; i++) battle.units.find((u) => u.id === battle.order[i]).acted = true;
    view.activeId = 'foe-1';
    view.inspected = vess;
    view.cursor = { x: 5, y: 4 };
    view.highlights = new Map();
    for (const node of reachableTiles(battle, vess).values()) {
      if (node.x !== vess.x || node.y !== vess.y) view.highlights.set(key(node.x, node.y), 'hl-path');
    }
    view.log = [
      { text: '— Round 2 —', kind: 'gold' },
      { text: 'Odo scorches Ghor for 9 (32→23 HP).', kind: 'good' },
      { text: 'Vess crosses the bridge, knives out!', kind: 'bad' },
    ];
  } else if (kind === 'victory') {
    generation += 1;
    battle = createBattle(2, `${seed}-map2`);
    const bram = place('bram', 3, 1, 22); place('sella', 7, 1, 18); place('wren', 9, 2, 24);
    place('odo', 3, 7, 15); place('mira', 8, 7, 25);
    view.inspected = bram;
    for (const foe of battle.units.filter((u) => u.side === 'foe')) { foe.alive = false; foe.hp = 0; }
    battle.round = 6;
    battle.stats = { dealt: 148, taken: 61, healed: 24, fallen: 0 };
    buildOrder(battle);
    view.log = [
      { text: 'Bram strikes Warlord Vane for 8 (8→0 HP) — CRITICAL!', kind: 'good' },
      { text: 'Warlord Vane has fallen!', kind: 'good' },
    ];
    view.activeId = null;
    checkEnd(battle);
    showEnd();
    return;
  }
  render();
}

/* ---------------- boot ---------------- */

const shot = params.get('shot');
if (shot) {
  battle = createBattle(0, `${seed}-map0`);
  view.log = [];
  stageShot(shot);
} else {
  startMap(0);
}
