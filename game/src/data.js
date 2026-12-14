// Static game data: terrain, unit classes, and the three campaign maps.
// Everything the rules need to know about the world lives here, so the
// engine modules stay free of balance numbers.

/** Terrain kinds keyed by the character used in map rows. */
export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, defense: 0, rangeBonus: 0, passable: true, css: 't-plain' },
  F: { name: 'Thornwood', cost: 2, defense: 2, rangeBonus: 0, passable: true, css: 't-forest', icon: 'trees' },
  H: { name: 'High Hill', cost: 2, defense: 1, rangeBonus: 1, passable: true, css: 't-hill', icon: 'hill' },
  '~': { name: 'River', cost: 99, defense: 0, rangeBonus: 0, passable: false, css: 't-water', icon: 'waves' },
  '=': { name: 'Bridge', cost: 1, defense: 0, rangeBonus: 0, passable: true, css: 't-bridge' },
  '+': { name: 'Old Fort', cost: 1, defense: 3, rangeBonus: 0, passable: true, css: 't-fort', icon: 'fort', heal: 4 },
  '#': { name: 'Crag', cost: 99, defense: 0, rangeBonus: 0, passable: false, css: 't-rock', icon: 'rock' },
};

/**
 * Unit classes. range is [min, max] Manhattan distance; healers mend instead
 * of striking; splash classes also scorch the tiles beside their target.
 */
export const CLASSES = {
  knight:  { label: 'Knight',   glyph: 'sword',  hp: 30, atk: 11, def: 5, move: 4, speed: 6,  range: [1, 1], weapon: 'Oathblade' },
  lancer:  { label: 'Lancer',   glyph: 'spear',  hp: 26, atk: 10, def: 3, move: 6, speed: 9,  range: [1, 1], weapon: 'Thorn Lance', charge: 3 },
  archer:  { label: 'Archer',   glyph: 'bow',    hp: 21, atk: 10, def: 2, move: 5, speed: 8,  range: [2, 3], weapon: 'Yew Longbow' },
  mage:    { label: 'Pyromancer', glyph: 'flame', hp: 19, atk: 13, def: 1, move: 4, speed: 5, range: [1, 2], weapon: 'Ember Staff', splash: 4 },
  cleric:  { label: 'Cleric',   glyph: 'cross',  hp: 22, atk: 6,  def: 3, move: 5, speed: 7,  range: [1, 2], weapon: 'Dawn Mace', heal: 12 },
  brute:   { label: 'Covenant Brute', glyph: 'axe', hp: 32, atk: 11, def: 4, move: 4, speed: 4, range: [1, 1], weapon: 'Rusted Cleaver' },
  skirmisher: { label: 'Skirmisher', glyph: 'dagger', hp: 22, atk: 9, def: 2, move: 6, speed: 10, range: [1, 1], weapon: 'Twin Knives' },
  hexer:   { label: 'Hexer',    glyph: 'eye',    hp: 20, atk: 12, def: 1, move: 4, speed: 6,  range: [1, 2], weapon: 'Ashen Hex', splash: 3 },
  crossbow: { label: 'Crossbowman', glyph: 'bow', hp: 22, atk: 10, def: 2, move: 4, speed: 5, range: [2, 3], weapon: 'Ash Crossbow' },
  warlord: { label: 'Warlord',  glyph: 'crown',  hp: 40, atk: 13, def: 6, move: 4, speed: 7,  range: [1, 1], weapon: 'Bannerbreaker', boss: true },
};

/** The five heroes who march through the whole campaign. */
export const HEROES = [
  { id: 'bram', name: 'Bram', cls: 'knight' },
  { id: 'sella', name: 'Sella', cls: 'lancer' },
  { id: 'wren', name: 'Wren', cls: 'archer' },
  { id: 'odo', name: 'Odo', cls: 'mage' },
  { id: 'mira', name: 'Mira', cls: 'cleric' },
];

/**
 * Campaign maps. rows use TERRAIN characters; heroes/foes list starting
 * tiles as [classOrHeroId, x, y]. Every map ends: rout the enemy force.
 */
export const MAPS = [
  {
    name: 'Map 1 · Thornwood Ford',
    objective: 'Rout the Covenant raiders at the ford.',
    rows: [
      '....FF......',
      '.FF.....HH..',
      '....~~......',
      '..F.~~..F...',
      '....==......',
      '.H..~~...F..',
      '....~~..HH..',
      '..FF~~......',
      '....~~..+...',
    ],
    heroes: [['bram', 1, 4], ['sella', 1, 6], ['wren', 0, 3], ['odo', 0, 5], ['mira', 1, 2]],
    foes: [
      ['brute', 8, 4, 'Ghor'], ['skirmisher', 7, 2, 'Vess'], ['crossbow', 10, 3, 'Pell'],
      ['brute', 9, 6, 'Marsh'], ['hexer', 10, 5, 'Sister Ash'], ['skirmisher', 7, 7, 'Kett'],
    ],
  },
  {
    name: 'Map 2 · The Sunken Causeway',
    objective: 'Hold the causeway and break the ambush.',
    rows: [
      '..F....~~...',
      '....H..~~.F.',
      '.FF....==...',
      '....##.~~...',
      '.+.....~~.H.',
      '....F..~~...',
      '..H....==.F.',
      '....FF.~~...',
      '.F.....~~.+.',
    ],
    heroes: [['bram', 2, 4], ['sella', 2, 6], ['wren', 1, 3], ['odo', 1, 5], ['mira', 2, 2]],
    foes: [
      ['brute', 9, 4, 'Ghor the Younger'], ['skirmisher', 8, 2, 'Vess'], ['skirmisher', 8, 6, 'Kett'],
      ['hexer', 10, 4, 'Sister Ash'], ['crossbow', 10, 1, 'Pell'], ['crossbow', 10, 7, 'Rook'],
      ['brute', 9, 7, 'Marsh'],
    ],
  },
  {
    name: 'Map 3 · Bannerfall Keep',
    objective: 'Defeat Warlord Vane beneath his own banner.',
    rows: [
      'F...##....F.',
      '....##..H...',
      '..F......F..',
      '....FFFF....',
      '.H...++...H.',
      '....FFFF....',
      '..F......F..',
      '...H....H...',
      '.F........F.',
    ],
    heroes: [['bram', 1, 4], ['sella', 1, 6], ['wren', 0, 3], ['odo', 0, 5], ['mira', 1, 2]],
    foes: [
      ['warlord', 9, 4, 'Warlord Vane'], ['brute', 8, 3, 'Ghor'], ['brute', 8, 5, 'Marsh'],
      ['hexer', 10, 2, 'Sister Ash'], ['crossbow', 10, 6, 'Rook'],
      ['skirmisher', 7, 1, 'Vess'],
    ],
  },
];
