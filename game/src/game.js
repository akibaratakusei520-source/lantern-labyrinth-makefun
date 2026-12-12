// Lantern Labyrinth — game state, input, timing and level flow.
// Carry the lantern through ever-larger mazes: fetch the brass key, open
// the rust-red door, gather gems from dead ends, dodge the sentries, and
// reach the green exit portal. Every run is timed and every step counted.
import { generateMaze, placeFeatures, findPath, DIRS } from './maze.js';
import { drawMaze, drawMinimap } from './render.js';
import { SoundBank } from './audio.js';

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const baseSeed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9);

const board = document.getElementById('board');
const minimap = document.getElementById('minimap');
const bctx = board.getContext('2d');
const mctx = minimap.getContext('2d');
const sound = new SoundBank();

const els = {};
for (const id of ['level', 'time', 'moves', 'gems', 'score', 'best', 'objective', 'message', 'overlay', 'overlay-title', 'overlay-body', 'stamina-fill', 'explored']) {
  els[id] = document.getElementById(id);
}

const state = {
  level: 1,
  score: 0,
  best: Number(localStorage.getItem('lantern-best') || 0),
  running: false,
  paused: false,
  finished: false,
  startedAt: 0,
  elapsedBefore: 0,
  moves: 0,
  gemsTaken: 0,
  hasKey: false,
  doorOpen: false,
  stamina: 1,
  sprinting: false,
  explored: new Set(),
  trail: [],
  waypointPath: null,
  sentries: [],
  player: { x: 0, y: 0 },
  playerPos: { x: 0, y: 0 },
  maze: null,
  features: null,
};

function levelSize(level) {
  return {
    cols: Math.min(31, 13 + level * 2),
    rows: Math.min(23, 9 + level * 2),
  };
}

function startLevel(level, keepScore) {
  const { cols, rows } = levelSize(level);
  const seed = baseSeed + level * 100003;
  state.maze = generateMaze(cols, rows, seed, Math.min(0.45, 0.12 + level * 0.05));
  const features = placeFeatures(state.maze, seed, level);
  features.gems = features.gems.map((g) => ({ ...g, taken: false }));
  state.features = features;
  state.level = level;
  if (!keepScore) state.score = 0;
  state.moves = 0;
  state.gemsTaken = 0;
  state.hasKey = false;
  state.doorOpen = !features.door;
  state.stamina = 1;
  state.explored = new Set();
  state.trail = [];
  state.waypointPath = null;
  state.player = { ...features.start };
  state.playerPos = { ...features.start };
  state.sentries = features.sentries.map((s) => ({ ...s, pos: { x: s.x, y: s.y }, cell: { x: s.x, y: s.y }, target: null, wait: Math.random() * 600 }));
  state.elapsedBefore = 0;
  state.startedAt = performance.now();
  state.running = true;
  state.paused = false;
  state.finished = false;
  revealAround(state.player);
  setMessage(level === 1 ? 'Find the green exit portal. Grab gems from dead ends!' : `Level ${level}: fetch the brass key, open the red door, reach the exit.`);
  hideOverlay();
  updateHud();
}

function revealAround(p) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = p.x + dx;
      const y = p.y + dy;
      if (x < 0 || y < 0 || x >= state.maze.cols || y >= state.maze.rows) continue;
      if (Math.abs(dx) + Math.abs(dy) <= 3) state.explored.add(y * state.maze.cols + x);
    }
  }
}

function elapsedMs(now) {
  if (!state.running) return state.elapsedBefore;
  if (state.paused || state.finished) return state.elapsedBefore;
  return state.elapsedBefore + (now - state.startedAt);
}

function formatTime(ms) {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  return `${m}:${String(s).padStart(2, '0')}.${tenths}`;
}

function setMessage(text) { els.message.textContent = text; }

function showOverlay(title, body) {
  els['overlay-title'].textContent = title;
  els['overlay-body'].innerHTML = body;
  els.overlay.classList.add('show');
}
function hideOverlay() { els.overlay.classList.remove('show'); }

function updateHud(now = performance.now()) {
  els.level.textContent = state.level;
  els.time.textContent = formatTime(elapsedMs(now));
  els.moves.textContent = state.moves;
  els.gems.textContent = `${state.gemsTaken}/${state.features.gems.length}`;
  els.score.textContent = state.score;
  els.best.textContent = state.best;
  els['stamina-fill'].style.width = `${Math.round(state.stamina * 100)}%`;
  const pct = Math.round((state.explored.size / state.maze.cells.length) * 100);
  els.explored.textContent = `${pct}% mapped`;
  const f = state.features;
  els.objective.textContent = state.finished
    ? 'Level complete!'
    : f.door && !state.hasKey && !state.doorOpen
      ? 'Objective: fetch the brass key'
      : f.door && !state.doorOpen
        ? 'Objective: unlock the red door'
        : 'Objective: reach the green exit';
}

function blockedCell(x, y) {
  const door = state.features.door;
  return Boolean(door && !state.doorOpen && door.x === x && door.y === y);
}

function tryMove(dx, dy) {
  if (!state.running || state.paused || state.finished) return false;
  const dir = DIRS.find((d) => d.x === dx && d.y === dy);
  const cur = state.maze.at(state.player.x, state.player.y);
  if (!dir || cur.walls[dir.wall]) { sound.bump(); return false; }
  const next = { x: state.player.x + dx, y: state.player.y + dy };
  if (blockedCell(next.x, next.y)) {
    if (state.hasKey) {
      state.doorOpen = true;
      state.hasKey = false;
      state.score += 150;
      sound.door();
      setMessage('The brass key turns. The red door swings open! +150');
    } else {
      sound.bump();
      setMessage('Locked. The brass key is hidden somewhere off the direct route.');
      return false;
    }
  }
  state.trail.push({ ...state.player });
  if (state.trail.length > 240) state.trail.shift();
  state.player = next;
  state.moves += 1;
  revealAround(next);
  sound.step();
  collectAt(next);
  checkSentryTouch();
  if (next.x === state.features.exit.x && next.y === state.features.exit.y) finishLevel();
  updateHud();
  return true;
}

function collectAt(p) {
  const f = state.features;
  if (f.keyCell && !state.hasKey && !state.doorOpen && p.x === f.keyCell.x && p.y === f.keyCell.y) {
    state.hasKey = true;
    state.score += 100;
    sound.key();
    setMessage('Brass key in hand! Now unlock the red door. +100');
  }
  for (const gem of f.gems) {
    if (!gem.taken && gem.x === p.x && gem.y === p.y) {
      gem.taken = true;
      state.gemsTaken += 1;
      state.score += 75;
      sound.gem();
      setMessage(`Gem pocketed (${state.gemsTaken}/${f.gems.length}). +75`);
    }
  }
}

function finishLevel() {
  state.finished = true;
  state.elapsedBefore = elapsedMs(performance.now());
  const seconds = state.elapsedBefore / 1000;
  const par = state.features.shortest * 1.6 + 20;
  const timeBonus = Math.max(0, Math.round((par - seconds) * 10));
  const moveBonus = Math.max(0, (state.features.shortest * 2 - state.moves) * 2);
  const gained = 300 + timeBonus + moveBonus;
  state.score += gained;
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem('lantern-best', String(state.best));
  }
  sound.win();
  showOverlay(
    `Level ${state.level} escaped!`,
    `Time <b>${formatTime(state.elapsedBefore)}</b> · Moves <b>${state.moves}</b> (shortest ${state.features.shortest})<br>` +
    `Gems <b>${state.gemsTaken}/${state.features.gems.length}</b> · Level bonus <b>+${gained}</b><br>` +
    `Score <b>${state.score}</b> — press <b>N</b> or click Next for a bigger maze.`,
  );
  updateHud();
}

function checkSentryTouch() {
  for (const s of state.sentries) {
    if (s.cell.x === state.player.x && s.cell.y === state.player.y) {
      sound.caught();
      state.score = Math.max(0, state.score - 100);
      state.elapsedBefore += 5000;
      state.player = { ...state.features.start };
      state.playerPos = { ...state.features.start };
      state.waypointPath = null;
      revealAround(state.player);
      setMessage('A sentry caught you! Back to the entrance, +5s on the clock, −100 score.');
      return;
    }
  }
}

// Sentries wander their corridors one cell at a time; sprinting (Shift)
// drains stamina but outruns them.
function stepSentries(dt) {
  for (const s of state.sentries) {
    s.wait -= dt;
    if (s.wait > 0) continue;
    s.wait = 520 - Math.min(240, state.level * 30);
    const cur = state.maze.at(s.cell.x, s.cell.y);
    const options = DIRS.filter((d) => !cur.walls[d.wall] && !blockedCell(s.cell.x + d.x, s.cell.y + d.y));
    if (!options.length) continue;
    // Bias toward the player when close, so corridors feel hunted.
    const dist = Math.abs(s.cell.x - state.player.x) + Math.abs(s.cell.y - state.player.y);
    let pick = options[Math.floor(Math.random() * options.length)];
    if (dist <= 5) {
      pick = options.sort((a, b) =>
        (Math.abs(s.cell.x + a.x - state.player.x) + Math.abs(s.cell.y + a.y - state.player.y)) -
        (Math.abs(s.cell.x + b.x - state.player.x) + Math.abs(s.cell.y + b.y - state.player.y)))[0];
    }
    s.cell = { x: s.cell.x + pick.x, y: s.cell.y + pick.y };
    if (s.cell.x === state.player.x && s.cell.y === state.player.y) checkSentryTouch();
  }
  for (const s of state.sentries) {
    s.pos.x += (s.cell.x - s.pos.x) * Math.min(1, dt / 160);
    s.pos.y += (s.cell.y - s.pos.y) * Math.min(1, dt / 160);
  }
}

// Held keys repeat moves; the repeat rate is the movement speed.
const held = new Set();
let moveCooldown = 0;
function pollHeldKeys(dt) {
  moveCooldown -= dt;
  if (moveCooldown > 0) return;
  const map = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  for (const key of held) {
    if (map[key]) {
      state.waypointPath = null;
      if (tryMove(map[key][0], map[key][1])) {
        const sprint = held.has('shift') && state.stamina > 0.02;
        state.sprinting = sprint;
        if (sprint) state.stamina = Math.max(0, state.stamina - 0.09);
        moveCooldown = sprint ? 95 : 165;
      } else {
        moveCooldown = 120;
      }
      return;
    }
  }
  state.sprinting = false;
}

document.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
  sound.ensure();
  if (key === 'shift') held.add('shift');
  else held.add(key);
  if (key === 'p') togglePause();
  if (key === 'r') startLevel(state.level, true);
  if (key === 'm') { sound.muted = !sound.muted; setMessage(sound.muted ? 'Sound off.' : 'Sound on.'); }
  if (key === 'n' && state.finished) startLevel(state.level + 1, true);
  if (key === 'enter' && state.finished) startLevel(state.level + 1, true);
});
document.addEventListener('keyup', (e) => {
  const key = e.key.toLowerCase();
  held.delete(key === 'shift' ? 'shift' : key);
});

function togglePause() {
  if (state.finished) return;
  if (state.paused) {
    state.startedAt = performance.now();
    state.paused = false;
    hideOverlay();
  } else {
    state.elapsedBefore = elapsedMs(performance.now());
    state.paused = true;
    showOverlay('Paused', 'The lantern waits. Press <b>P</b> to keep exploring.');
  }
}

// Mouse: click any reachable cell and the lantern-bearer walks the route.
board.addEventListener('click', (e) => {
  sound.ensure();
  if (state.paused || state.finished) return;
  const rect = board.getBoundingClientRect();
  const view = boardView();
  const gx = Math.floor(((e.clientX - rect.left) * (board.width / rect.width) - view.ox) / view.cell);
  const gy = Math.floor(((e.clientY - rect.top) * (board.height / rect.height) - view.oy) / view.cell);
  if (gx < 0 || gy < 0 || gx >= state.maze.cols || gy >= state.maze.rows) return;
  const path = findPath(state.maze, state.player, { x: gx, y: gy }, blockedCell);
  if (!path || path.length < 2) { setMessage('No open route there yet — a locked door may be in the way.'); return; }
  state.waypointPath = path;
  setMessage(`Walking a ${path.length - 1}-step route. Any arrow key takes back control.`);
});

document.getElementById('btn-next').addEventListener('click', () => { if (state.finished) startLevel(state.level + 1, true); });
document.getElementById('btn-restart').addEventListener('click', () => startLevel(state.level, true));
document.getElementById('btn-new').addEventListener('click', () => startLevel(1, false));
document.getElementById('btn-pause').addEventListener('click', togglePause);

let waypointTimer = 0;
function stepWaypoint(dt) {
  if (!state.waypointPath || state.waypointPath.length < 2) return;
  waypointTimer -= dt;
  if (waypointTimer > 0) return;
  waypointTimer = 150;
  const next = state.waypointPath[1];
  const dx = next.x - state.player.x;
  const dy = next.y - state.player.y;
  if (tryMove(dx, dy)) state.waypointPath = state.waypointPath.slice(1);
  else state.waypointPath = null;
  if (state.waypointPath && state.waypointPath.length < 2) state.waypointPath = null;
}

function boardView() {
  const cell = Math.min(board.width / state.maze.cols, board.height / state.maze.rows);
  return {
    maze: state.maze,
    cell,
    ox: (board.width - cell * state.maze.cols) / 2,
    oy: (board.height - cell * state.maze.rows) / 2,
    width: board.width,
    height: board.height,
  };
}

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(80, now - lastFrame);
  lastFrame = now;
  if (state.running && !state.paused && !state.finished) {
    pollHeldKeys(dt);
    stepWaypoint(dt);
    stepSentries(dt);
    if (!state.sprinting) state.stamina = Math.min(1, state.stamina + dt / 6000);
  }
  state.playerPos.x += (state.player.x - state.playerPos.x) * Math.min(1, dt / 70);
  state.playerPos.y += (state.player.y - state.playerPos.y) * Math.min(1, dt / 70);
  drawMaze(bctx, boardView(), state, now);
  drawMinimap(mctx, { maze: state.maze, width: minimap.width, height: minimap.height }, state);
  if (!state.finished) updateHud(now);
  requestAnimationFrame(frame);
}

// Screenshot staging: ?shot=play walks part of the true route so the
// minimap, trail, timer and counters show a run genuinely in progress;
// ?shot=end finishes the level; ?shot=door stages level 3 with the key.
function stageShot() {
  if (!shotMode) return;
  if (shotMode === 'door') {
    startLevel(3, false);
    walkRoute(state.features.keyCell, 1);
    return;
  }
  startLevel(shotMode === 'end' ? 2 : 2, false);
  if (shotMode === 'play') walkRoute(state.features.exit, 0.55);
  if (shotMode === 'end') {
    if (state.features.keyCell) walkRoute(state.features.keyCell, 1);
    walkRoute(state.features.exit, 1);
  }
}

function walkRoute(goal, fraction) {
  if (!goal) return;
  // Route via the door cell once the key is held: walk to the door first.
  const door = state.features.door;
  let path = findPath(state.maze, state.player, goal, blockedCell);
  if (!path && door && state.hasKey) {
    const toDoor = findPath(state.maze, state.player, { x: door.x, y: door.y }, () => false);
    if (toDoor) {
      for (let i = 1; i < toDoor.length; i++) tryMove(toDoor[i].x - state.player.x, toDoor[i].y - state.player.y);
      path = findPath(state.maze, state.player, goal, blockedCell);
    }
  }
  if (!path) return;
  const steps = Math.floor((path.length - 1) * fraction);
  for (let i = 1; i <= steps; i++) {
    tryMove(path[i].x - state.player.x, path[i].y - state.player.y);
  }
  state.playerPos = { ...state.player };
  if (!state.finished) state.elapsedBefore = 42000 + state.moves * 900;
  state.startedAt = performance.now();
  updateHud();
}

startLevel(1, false);
stageShot();
requestAnimationFrame(frame);
