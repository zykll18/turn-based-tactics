// Enemy decision-making. Each foe scores every tile it can reach against
// every hero it could strike from there, then takes the best line; with no
// strike available it advances on the nearest hero, preferring cover.

import { attackTargets, forecast, manhattan, reachableTiles, terrainAt } from './board.js';

/**
 * Plan one enemy activation.
 * Returns { moveTo: {x,y,path}, target: unit|null }.
 */
export function planEnemyTurn(battle, unit) {
  const reach = reachableTiles(battle, unit);
  let best = null;

  for (const node of reach.values()) {
    const cover = terrainAt(battle, node.x, node.y).defense;
    for (const target of attackTargets(battle, unit, node)) {
      const f = forecast(battle, unit, target, node);
      let score = f.damage * 3 + cover * 2 - node.cost * 0.2;
      if (f.lethal) score += 60;
      if (target.hp <= f.damage + 4) score += 12; // press the wounded
      score -= f.counter * 1.6; // do not trade badly
      if (target.cls === 'cleric') score += 8; // silence the healer
      if (!best || score > best.score) best = { score, moveTo: node, target };
    }
  }
  if (best) return best;

  // No strike in reach: close the distance, favouring defensive ground and
  // staying out of the heroes' immediate reach when the advance is equal.
  let advance = null;
  for (const node of reach.values()) {
    const heroes = battle.units.filter((u) => u.alive && u.side === 'hero');
    const nearest = Math.min(...heroes.map((h) => manhattan(node, h)));
    const cover = terrainAt(battle, node.x, node.y).defense;
    const score = -nearest * 4 + cover * 1.5 - node.cost * 0.1;
    if (!advance || score > advance.score) advance = { score, moveTo: node, target: null };
  }
  return advance;
}
