// Battle rules: building a battle from a map, movement ranges over terrain,
// who can strike whom, and what a strike does. Pure logic — no DOM here, so
// the AI and the interface share exactly the same rules.

import { CLASSES, HEROES, MAPS, TERRAIN } from './data.js';
import { Rng } from './rng.js';

export const key = (x, y) => `${x},${y}`;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Create the mutable battle state for one campaign map. */
export function createBattle(mapIndex, seed, heroHp = {}) {
  const map = MAPS[mapIndex];
  const units = [];
  for (const [id, x, y] of map.heroes) {
    const hero = HEROES.find((h) => h.id === id);
    units.push(makeUnit(hero.id, hero.name, hero.cls, 'hero', x, y, heroHp[id], mapIndex));
  }
  map.foes.forEach(([cls, x, y, name], i) => {
    units.push(makeUnit(`foe-${i}`, name, cls, 'foe', x, y));
  });
  return {
    mapIndex,
    map,
    width: map.rows[0].length,
    height: map.rows.length,
    units,
    rng: new Rng(seed),
    round: 1,
    order: [],
    turnIndex: 0,
    log: [],
    over: null,
    stats: { dealt: 0, taken: 0, healed: 0, fallen: 0 },
  };
}

function makeUnit(id, name, cls, side, x, y, hpOverride, level = 0) {
  const c = CLASSES[cls];
  // Heroes grow between maps: +3 max HP and +1 attack per map cleared.
  const maxHp = c.hp + level * 3;
  return {
    id, name, cls, side, x, y,
    hp: hpOverride ?? maxHp, maxHp,
    atk: c.atk + level, def: c.def, move: c.move, speed: c.speed,
    alive: true, acted: false, movedTiles: 0,
  };
}

export const terrainAt = (battle, x, y) => TERRAIN[battle.map.rows[y][x]];
export const unitAt = (battle, x, y) => battle.units.find((u) => u.alive && u.x === x && u.y === y);
export const living = (battle, side) => battle.units.filter((u) => u.alive && u.side === side);

/**
 * Initiative order for a round: fastest first, heroes win ties so the player
 * usually opens. Rebuilt each round from whoever is still standing.
 */
export function buildOrder(battle) {
  battle.order = battle.units
    .filter((u) => u.alive)
    .sort((a, b) => b.speed - a.speed || (a.side === b.side ? a.name.localeCompare(b.name) : a.side === 'hero' ? -1 : 1))
    .map((u) => u.id);
  battle.turnIndex = 0;
  for (const u of battle.units) u.acted = false;
}

export const activeUnit = (battle) =>
  battle.units.find((u) => u.id === battle.order[battle.turnIndex]) ?? null;

/**
 * Tiles a unit can reach this activation (Dijkstra over terrain costs).
 * Enemies block passage; allies can be passed but not stopped on.
 * Returns a Map of "x,y" -> {x, y, cost, path:[{x,y}...]}.
 */
export function reachableTiles(battle, unit) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const queue = [start];
  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx;
      const y = cur.y + dy;
      if (x < 0 || y < 0 || x >= battle.width || y >= battle.height) continue;
      const terrain = terrainAt(battle, x, y);
      if (!terrain.passable) continue;
      const occupant = unitAt(battle, x, y);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + terrain.cost;
      if (cost > unit.move) continue;
      const prev = best.get(key(x, y));
      if (prev && prev.cost <= cost) continue;
      const node = { x, y, cost, path: [...cur.path, { x, y }] };
      best.set(key(x, y), node);
      queue.push(node);
    }
  }
  // Cannot end the move on top of an ally.
  for (const [k, node] of best) {
    const occupant = unitAt(battle, node.x, node.y);
    if (occupant && occupant.id !== unit.id) best.delete(k);
  }
  return best;
}

/** Effective strike range, including the high-ground bonus for ranged arms. */
export function strikeRange(battle, unit, from = unit) {
  const [min, max] = CLASSES[unit.cls].range;
  const bonus = max > 1 ? terrainAt(battle, from.x, from.y).rangeBonus : 0;
  return [min, max + bonus];
}

export const inRange = (battle, unit, target, from = unit) => {
  const [min, max] = strikeRange(battle, unit, from);
  const d = manhattan(from, target);
  return d >= min && d <= max;
};

/** Enemies the unit could strike standing on `from` (defaults to its tile). */
export function attackTargets(battle, unit, from = unit) {
  return living(battle, unit.side === 'hero' ? 'foe' : 'hero')
    .filter((t) => inRange(battle, unit, t, from));
}

/** Allies a healer could mend standing on `from`. */
export function healTargets(battle, unit, from = unit) {
  if (!CLASSES[unit.cls].heal) return [];
  return living(battle, unit.side)
    .filter((t) => t.id !== unit.id && t.hp < t.maxHp && inRange(battle, unit, t, from));
}

/**
 * Damage forecast before the dice: base damage after defense and terrain,
 * a lancer's charge bonus, and whether the defender can counter.
 */
export function forecast(battle, attacker, defender, from = attacker) {
  const cls = CLASSES[attacker.cls];
  const ground = terrainAt(battle, defender.x, defender.y).defense;
  const charge = cls.charge && attacker.movedTiles >= 3 ? cls.charge : 0;
  const damage = Math.max(1, attacker.atk + charge - defender.def - ground);
  const counter = defender.alive && inRange(battle, defender, attacker, defender)
    ? Math.max(1, Math.floor((defender.atk - attacker.def - terrainAt(battle, from.x, from.y).defense) / 2))
    : 0;
  return { damage, charge, ground, counter, lethal: damage >= defender.hp };
}

/**
 * Resolve one strike (and a possible counter). Returns event records the
 * interface animates: {kind:'hit'|'counter'|'splash'|'death', unit, amount, crit}.
 */
export function resolveAttack(battle, attacker, defender) {
  const events = [];
  const cls = CLASSES[attacker.cls];
  const roll = () => battle.rng.int(-1, 2);
  const strike = (from, to, base, kind) => {
    const crit = battle.rng.chance(0.1);
    const amount = Math.max(1, Math.round((base + roll()) * (crit ? 1.5 : 1)));
    to.hp -= amount;
    events.push({ kind, unit: to, amount, crit });
    if (to.hp <= 0 && to.alive) {
      to.alive = false;
      to.hp = 0;
      events.push({ kind: 'death', unit: to, amount: 0, crit: false });
    }
    return amount;
  };

  const f = forecast(battle, attacker, defender);
  const dealt = strike(attacker, defender, f.damage, 'hit');
  if (attacker.side === 'hero') battle.stats.dealt += dealt; else battle.stats.taken += dealt;

  // Splash scorches everyone standing beside the target, friend or foe.
  if (cls.splash) {
    for (const u of battle.units) {
      if (!u.alive || u.id === defender.id || u.id === attacker.id) continue;
      if (manhattan(u, defender) === 1) strike(attacker, u, cls.splash, 'splash');
    }
  }

  if (defender.alive && f.counter > 0) {
    const back = strike(defender, attacker, f.counter, 'counter');
    if (attacker.side === 'hero') battle.stats.taken += back; else battle.stats.dealt += back;
  }
  return events;
}

/** Mend an ally; returns the amount actually restored. */
export function resolveHeal(battle, healer, target) {
  const amount = Math.min(CLASSES[healer.cls].heal, target.maxHp - target.hp);
  target.hp += amount;
  if (healer.side === 'hero') battle.stats.healed += amount;
  return amount;
}

/** Win/lose check after any action: a side with nobody standing has lost. */
export function checkEnd(battle) {
  if (living(battle, 'foe').length === 0) battle.over = 'victory';
  else if (living(battle, 'hero').length === 0) battle.over = 'defeat';
  return battle.over;
}
