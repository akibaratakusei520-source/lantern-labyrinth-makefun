// Maze generation and pathfinding for Lantern Labyrinth.
// A seeded recursive-backtracker carves a perfect maze, then a few walls are
// knocked through ("braiding") so later levels offer loops and shortcuts.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function rng() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const DIRS = [
  { x: 0, y: -1, wall: 'n', opposite: 's' },
  { x: 1, y: 0, wall: 'e', opposite: 'w' },
  { x: 0, y: 1, wall: 's', opposite: 'n' },
  { x: -1, y: 0, wall: 'w', opposite: 'e' },
];

export function generateMaze(cols, rows, seed, braidChance) {
  const rng = makeRng(seed);
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, seen: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? null : cells[y * cols + x];
  const stack = [at(0, 0)];
  stack[0].seen = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ d, next: at(cur.x + d.x, cur.y + d.y) }))
      .filter((o) => o.next && !o.next.seen);
    if (!options.length) { stack.pop(); continue; }
    const { d, next } = options[Math.floor(rng() * options.length)];
    cur.walls[d.wall] = false;
    next.walls[d.opposite] = false;
    next.seen = true;
    stack.push(next);
  }
  // Braid: open some dead ends into loops so a wrong turn is a detour,
  // not always a full backtrack. More braiding on bigger levels.
  for (const cell of cells) {
    const dead = DIRS.filter((d) => cell.walls[d.wall]).length >= 3;
    if (!dead || rng() > braidChance) continue;
    const closed = DIRS.filter((d) => cell.walls[d.wall] && at(cell.x + d.x, cell.y + d.y));
    if (!closed.length) continue;
    const d = closed[Math.floor(rng() * closed.length)];
    cell.walls[d.wall] = false;
    at(cell.x + d.x, cell.y + d.y).walls[d.opposite] = false;
  }
  return { cols, rows, cells, at };
}

// Breadth-first distances from one cell; blocked(x,y) marks impassable cells
// (a locked door), so routes respect keys the player does not hold yet.
export function distancesFrom(maze, start, blocked) {
  const dist = new Map();
  const key = (x, y) => y * maze.cols + x;
  const queue = [maze.at(start.x, start.y)];
  dist.set(key(start.x, start.y), 0);
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d0 = dist.get(key(cur.x, cur.y));
    for (const d of DIRS) {
      if (cur.walls[d.wall]) continue;
      const next = maze.at(cur.x + d.x, cur.y + d.y);
      if (!next || dist.has(key(next.x, next.y))) continue;
      if (blocked && blocked(next.x, next.y)) continue;
      dist.set(key(next.x, next.y), d0 + 1);
      queue.push(next);
    }
  }
  return dist;
}

export function findPath(maze, start, goal, blocked) {
  const dist = distancesFrom(maze, goal, blocked);
  const key = (x, y) => y * maze.cols + x;
  if (!dist.has(key(start.x, start.y))) return null;
  const path = [{ x: start.x, y: start.y }];
  let cur = maze.at(start.x, start.y);
  while (cur.x !== goal.x || cur.y !== goal.y) {
    const here = dist.get(key(cur.x, cur.y));
    let stepped = false;
    for (const d of DIRS) {
      if (cur.walls[d.wall]) continue;
      const next = maze.at(cur.x + d.x, cur.y + d.y);
      if (next && dist.get(key(next.x, next.y)) === here - 1) {
        path.push({ x: next.x, y: next.y });
        cur = next;
        stepped = true;
        break;
      }
    }
    if (!stepped) return null;
  }
  return path;
}

// Pick spread-out special cells: exit far from start, key off the direct
// route, gems in dead ends, sentry patrols on long corridors.
export function placeFeatures(maze, seed, level) {
  const rng = makeRng(seed * 7919 + level * 104729);
  const start = { x: 0, y: maze.rows - 1 };
  const fromStart = distancesFrom(maze, start, null);
  const keyOf = (c) => c.y * maze.cols + c.x;
  const ranked = [...maze.cells].sort((a, b) => (fromStart.get(keyOf(b)) || 0) - (fromStart.get(keyOf(a)) || 0));
  const exit = { x: ranked[0].x, y: ranked[0].y };
  const toExit = findPath(maze, start, exit, null) || [];
  const onRoute = new Set(toExit.map((p) => keyOf(p)));
  const used = new Set([keyOf(start), keyOf(exit)]);

  const take = (pool) => {
    const fresh = pool.filter((c) => !used.has(keyOf(c)));
    if (!fresh.length) return null;
    const pick = fresh[Math.floor(rng() * Math.min(fresh.length, 8))];
    used.add(keyOf(pick));
    return { x: pick.x, y: pick.y };
  };

  // The key hides off the direct route, past the halfway distance.
  const half = (fromStart.get(keyOf(exit)) || 0) / 2;
  const keyPool = maze.cells.filter((c) => !onRoute.has(keyOf(c)) && (fromStart.get(keyOf(c)) || 0) > half);
  const keyCell = take(keyPool.length ? keyPool : ranked.slice(4, 20));

  // The locked door sits on the direct route, in its last third, so the
  // player must detour for the key before the exit opens up.
  let door = null;
  if (level >= 2 && toExit.length > 8) {
    const idx = Math.floor(toExit.length * 0.72);
    door = { ...toExit[idx] };
    used.add(keyOf(door));
  }

  const deadEnds = maze.cells.filter((c) => DIRS.filter((d) => c.walls[d.wall]).length >= 3);
  const gems = [];
  const gemCount = 3 + Math.min(4, level);
  for (let i = 0; i < gemCount; i++) {
    const gem = take(deadEnds.length ? deadEnds : ranked.slice(6, 30));
    if (gem) gems.push(gem);
  }

  const sentries = [];
  const sentryCount = level >= 2 ? Math.min(4, level - 1) : 0;
  for (let i = 0; i < sentryCount; i++) {
    const home = take(ranked.slice(8, 40));
    if (home) sentries.push({ ...home, home, phase: rng() * Math.PI * 2 });
  }
  return { start, exit, keyCell, door, gems, sentries, shortest: toExit.length - 1 };
}
