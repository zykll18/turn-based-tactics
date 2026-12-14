// Rendering: builds the whole interface from battle state + view state.
// The board is a CSS grid of terrain tiles with unit medallions on top;
// the side panel carries the turn order, the inspected unit, the damage
// forecast, actions and the battle log. All art is inline SVG drawn here.

import { CLASSES, TERRAIN } from './data.js';
import { activeUnit, key, terrainAt } from './board.js';

/** White class glyphs (24x24 viewBox) stamped on unit medallions. */
const GLYPHS = {
  sword: '<path d="M5 19l1.6-4.8L17 4l3.2-1L19 6.2 8.8 16.6 4 18.4z" fill="#fff"/><path d="M4 14l6 6M14 4l6 6" stroke="#fff" stroke-width="2" fill="none"/>',
  spear: '<path d="M12 2l3 6h-6z" fill="#fff"/><path d="M12 8v13" stroke="#fff" stroke-width="2.4"/><path d="M8 21h8" stroke="#fff" stroke-width="2"/>',
  bow: '<path d="M6 3c7 4 7 14 0 18" stroke="#fff" stroke-width="2.4" fill="none"/><path d="M6 3v18M6 12h13M15 8l4 4-4 4" stroke="#fff" stroke-width="2" fill="none"/>',
  flame: '<path d="M12 2c1 5-4 7-4 11a4.5 4.5 0 009 0c0-2-1-3.5-2-5-.3 1.6-1 2.4-2 3 .6-3.4.2-6.6-1-9z" fill="#fff"/>',
  cross: '<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z" fill="#fff"/>',
  axe: '<path d="M13 3c4 1 7 4 7 8l-6-1c-1-3-1-5-1-7z" fill="#fff"/><path d="M12 4L6 21" stroke="#fff" stroke-width="2.6"/>',
  dagger: '<path d="M15 3l6 6-9 9H7v-5z" fill="#fff"/><path d="M5 14l5 5M3 21l3-3" stroke="#fff" stroke-width="2.2"/>',
  eye: '<path d="M2 12c3-5 7-7 10-7s7 2 10 7c-3 5-7 7-10 7S5 17 2 12z" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="12" cy="12" r="3.4" fill="#fff"/>',
  crown: '<path d="M3 18l-1-9 6 4 4-7 4 7 6-4-1 9z" fill="#fff"/><path d="M4 21h16" stroke="#fff" stroke-width="2.4"/>',
};

export const glyphSvg = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${GLYPHS[name] ?? GLYPHS.sword}</svg>`;

/** Small terrain marks painted onto special tiles. */
const TERRAIN_ICONS = {
  trees: '<svg viewBox="0 0 24 24"><path d="M7 3l4 7H8l3.5 6h-9L6 10H3z" fill="#2e5426"/><path d="M16 6l3.4 6h-2.4l3 5h-7.6l3-5h-2.4z" fill="#3a6a30"/></svg>',
  hill: '<svg viewBox="0 0 24 24"><path d="M2 19c4-8 8-12 10-12s6 4 10 12z" fill="#8a744a"/><path d="M9 10l3-3 3 3-1.6.8L12 9.4l-1.4 1.4z" fill="#e8e2d2"/></svg>',
  waves: '<svg viewBox="0 0 24 24" fill="none" stroke="#bfe3f5" stroke-width="2"><path d="M2 9c3-3 6-3 9 0s6 3 9 0M2 16c3-3 6-3 9 0s6 3 9 0"/></svg>',
  fort: '<svg viewBox="0 0 24 24"><path d="M4 21V9h3V5h4v4h2V5h4v4h3v12z" fill="#7d7260"/><path d="M10 21v-6a2 2 0 014 0v6z" fill="#3d362a"/></svg>',
  rock: '<svg viewBox="0 0 24 24"><path d="M4 20l3-9 6-5 6 5 2 9z" fill="#57534d"/><path d="M13 6l-2 7 4 2" stroke="#8b857c" stroke-width="1.6" fill="none"/></svg>',
};

function tokenHtml(unit, view) {
  const cls = CLASSES[unit.cls];
  const classes = ['token', unit.side];
  if (cls.boss) classes.push('boss');
  if (view.activeId === unit.id && !unit.acted) classes.push('active');
  if (unit.acted) classes.push('acted');
  if (view.targetId === unit.id) classes.push('targeted');
  if (view.flashId === unit.id) classes.push('flash');
  const pct = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));
  return `<div class="${classes.join(' ')}" title="${unit.name} · ${cls.label} · ${unit.hp}/${unit.maxHp} HP">
    ${glyphSvg(cls.glyph)}<span class="hpnum">${unit.hp}</span>
    <span class="hpbar ${pct <= 35 ? 'low' : ''}"><i style="width:${pct}%"></i></span></div>`;
}

function boardHtml(view) {
  const { battle } = view;
  const tiles = [];
  for (let y = 0; y < battle.height; y++) {
    for (let x = 0; x < battle.width; x++) {
      const terrain = terrainAt(battle, x, y);
      const parity = (x + y) % 2 === 0 ? 't-plain-a' : 't-plain-b';
      const css = terrain.css === 't-plain' ? parity : terrain.css;
      const hl = view.highlights.get(key(x, y)) ?? '';
      const cursor = view.cursor.x === x && view.cursor.y === y ? 'cursor' : '';
      const unit = battle.units.find((u) => u.alive && u.x === x && u.y === y);
      const icon = terrain.icon ? `<span class="terrain-icon">${TERRAIN_ICONS[terrain.icon]}</span>` : '';
      tiles.push(`<div class="tile ${css} ${hl} ${cursor}" data-x="${x}" data-y="${y}" role="button" aria-label="${terrain.name} ${x + 1},${y + 1}${unit ? `, ${unit.name}` : ''}">
        <span class="ground"></span>${icon}<span class="coord">${String.fromCharCode(65 + x)}${y + 1}</span>
        ${unit ? tokenHtml(unit, view) : ''}</div>`);
    }
  }
  const floats = view.floats.map((f) =>
    `<div class="float-num ${f.kind}" style="left:${((f.x + 0.5) / battle.width) * 100}%;top:${((f.y + 0.5) / battle.height) * 100}%">${f.text}</div>`).join('');
  return `<div class="board" style="grid-template-columns:repeat(${battle.width},68px)">${tiles.join('')}${floats}</div>`;
}

function queueHtml(view) {
  const { battle } = view;
  const chips = battle.order.map((id, i) => {
    const u = battle.units.find((x) => x.id === id);
    if (!u) return '';
    const state = !u.alive || i < battle.turnIndex ? 'done' : i === battle.turnIndex ? 'now' : '';
    return `<div class="qchip ${u.side} ${state}" title="${u.name} · speed ${u.speed}">
      <span class="dot">${glyphSvg(CLASSES[u.cls].glyph)}</span>${u.name.split(' ')[0]}</div>`;
  }).join('');
  return `<section class="card"><h2>TURN ORDER · ROUND ${battle.round}</h2><div class="queue">${chips}</div></section>`;
}

function unitCardHtml(view) {
  const u = view.inspected;
  if (!u) return '';
  const cls = CLASSES[u.cls];
  const terrain = terrainAt(view.battle, u.x, u.y);
  const [min, max] = cls.range;
  const rangeText = min === max ? `${min}` : `${min}–${max}`;
  return `<section class="card unit-card">
    <div class="name-row"><span class="uname">${u.name}</span><span class="uclass">${cls.label}</span>
      <span class="side-tag ${u.side}">${u.side === 'hero' ? 'THORNBANNER' : 'COVENANT'}</span></div>
    <div class="stat-grid">
      <div class="stat"><b>${u.hp}/${u.maxHp}</b><span>HEALTH</span></div>
      <div class="stat"><b>${u.atk}</b><span>ATTACK</span></div>
      <div class="stat"><b>${u.def}${terrain.defense ? `+${terrain.defense}` : ''}</b><span>DEFENSE</span></div>
      <div class="stat"><b>${u.move}</b><span>MOVE</span></div>
      <div class="stat"><b>${rangeText}</b><span>RANGE</span></div>
      <div class="stat"><b>${u.speed}</b><span>SPEED</span></div>
      <div class="stat"><b>${terrain.name.split(' ')[0]}</b><span>GROUND</span></div>
      <div class="stat"><b>${u.acted ? 'Done' : 'Ready'}</b><span>STATUS</span></div>
    </div>
    <div class="weapon-line">${cls.weapon}${cls.heal ? ` · mends ${cls.heal} HP` : ''}${cls.splash ? ` · splashes ${cls.splash}` : ''}${cls.charge ? ` · +${cls.charge} after moving 3+` : ''}</div>
  </section>`;
}

function forecastHtml(view) {
  const f = view.forecast;
  if (!f) return '';
  if (f.heal) {
    return `<section class="card forecast" style="border-color:#57cf8a">
      <h2 style="color:#a8f0c0">MEND</h2>
      <div class="vs"><span>${f.attacker.name} → ${f.defender.name}</span><span class="dmg" style="color:#8affa8">+${f.amount} HP</span></div>
      <div class="sub">Click the ally again to confirm.</div></section>`;
  }
  return `<section class="card forecast">
    <h2 style="color:#ffb3ab">DAMAGE FORECAST</h2>
    <div class="vs"><span>${f.attacker.name} → ${f.defender.name}</span>
      <span class="dmg">${f.damage} dmg${f.lethal ? ' · LETHAL' : ''}</span></div>
    <div class="sub">${f.charge ? `Charge +${f.charge} · ` : ''}${f.ground ? `Cover −${f.ground} · ` : ''}${f.counter ? `Counter ≈ ${f.counter}` : 'No counter'} · Click again to strike.</div>
  </section>`;
}

function rosterHtml(view) {
  const rows = (side) => view.battle.units.filter((u) => u.side === side).map((u) => {
    const pct = Math.max(0, Math.round((u.hp / u.maxHp) * 100));
    return `<div class="row ${side} ${u.alive ? '' : 'dead'}"><span>${u.name}</span>
      <span class="bar"><i style="width:${pct}%"></i></span><span class="hp">${u.hp}/${u.maxHp}</span></div>`;
  }).join('');
  return `<section class="card roster"><h2>FORCES</h2><div class="roster-cols">
    <div><h3>THORNBANNER</h3>${rows('hero')}</div>
    <div><h3>ASHEN COVENANT</h3>${rows('foe')}</div></div></section>`;
}

function overlayHtml(view) {
  const o = view.overlay;
  if (!o) return '';
  if (o.kind === 'help') {
    return `<div class="overlay"><div class="sheet help-sheet">
      <h2 style="font-size:30px">How to play</h2>
      <p><b>Turn order:</b> units act fastest-first each round (queue, top right). Blue tiles are where the active hero can move; red tiles are foes in range.</p>
      <p><b>Move, then strike:</b> click a blue tile to move (U undoes), click a red foe to see the damage forecast, click again to strike. Mira mends allies instead. Space waits.</p>
      <p><b>Ground matters:</b> Thornwood +2 defense, High Hill +1 defense and +1 range for bows and staves, Old Fort +3 defense and heals 4. Rivers and crags block movement.</p>
      <p><b>Win:</b> rout the Covenant on all three maps. Heroes who fall are lost for the map; survivors carry their wounds onward, mending half between battles.</p>
      <p>Keyboard: arrows move the cursor, Enter confirms, Space waits, U undo, H help.</p>
      <button data-action="close-help">To battle</button></div></div>`;
  }
  const victory = o.kind === 'victory';
  return `<div class="overlay"><div class="sheet">
    <h2>${victory ? (o.final ? 'The Banner Stands!' : 'Victory!') : 'The Banner Falls'}</h2>
    ${victory ? `<div class="stars">${'★'.repeat(o.stars)}${'☆'.repeat(3 - o.stars)}</div>` : ''}
    <p>${o.text}</p>
    <p>Damage dealt ${o.stats.dealt} · taken ${o.stats.taken} · mended ${o.stats.healed} · rounds ${o.rounds}</p>
    <button data-action="${victory && !o.final ? 'next-map' : 'restart'}">${victory && !o.final ? 'March to the next map' : 'Play again'}</button>
  </div></div>`;
}

/** Render the full interface into `root` from battle + view state. */
export function renderApp(root, view) {
  const { battle } = view;
  const active = activeUnit(battle);
  const heroesLeft = battle.units.filter((u) => u.alive && u.side === 'hero').length;
  const foesLeft = battle.units.filter((u) => u.alive && u.side === 'foe').length;
  const phaseText = battle.over
    ? (battle.over === 'victory' ? 'VICTORY' : 'DEFEAT')
    : active?.side === 'hero' ? `${active.name.toUpperCase()}'S TURN` : 'ENEMY TURN';
  const phaseClass = battle.over ? 'done' : active?.side === 'hero' ? '' : 'enemy';

  root.innerHTML = `
  <header class="top">
    <h1 class="title"><span class="thorn">♜</span> Thornbanner Tactics</h1>
    <div class="objective"><b>${battle.map.name}</b> — ${battle.map.objective}
      · Heroes <b>${heroesLeft}</b> vs Covenant <b>${foesLeft}</b></div>
    <div class="phase-banner ${phaseClass}">${phaseText}</div>
  </header>
  <main class="stage">
    <div class="board-wrap">${boardHtml(view)}${overlayHtml(view)}</div>
    <aside class="panel">
      ${queueHtml(view)}
      ${forecastHtml(view)}
      ${unitCardHtml(view)}
      <div class="actions">
        <button data-action="wait" ${view.canAct ? '' : 'disabled'}>Wait (Space)</button>
        <button data-action="undo" ${view.canUndo ? '' : 'disabled'}>Undo move (U)</button>
      </div>
      <section class="card log">${view.log.slice(-6).map((l) => `<div class="${l.kind}">${l.text}</div>`).join('')}</section>
      ${rosterHtml(view)}
    </aside>
  </main>
  <footer class="hints">Click a <b>blue tile</b> to move · click a <b>red foe</b> twice to strike · <b>arrows + Enter</b> also work · <b>H</b> help · <b>M</b> ${view.muted ? 'unmute' : 'mute'} · seed ${view.seed}</footer>`;
}
