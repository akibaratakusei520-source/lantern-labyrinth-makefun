// Canvas rendering: the lantern-lit maze, the explored minimap, and HUD art.
// Everything is drawn with paths and gradients — no image assets at all.

export const PALETTE = {
  floorA: '#1d2440',
  floorB: '#232c4e',
  wall: '#e8b34b',
  wallDark: '#9a6b1e',
  explored: '#3d4a7a',
  player: '#ffd166',
  exit: '#2ee6a8',
  key: '#ffe45e',
  door: '#e4572e',
  gem: '#6ee7ff',
  sentry: '#ff5d8f',
  trail: 'rgba(255,209,102,0.35)',
};

export function drawMaze(ctx, view, state, now) {
  const { maze, cell, ox, oy } = view;
  ctx.clearRect(0, 0, view.width, view.height);
  const bg = ctx.createRadialGradient(view.width / 2, view.height / 2, 60, view.width / 2, view.height / 2, view.width * 0.75);
  bg.addColorStop(0, '#141b33');
  bg.addColorStop(1, '#0a0e1e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, view.width, view.height);

  // Floor tiles, brighter where the lantern has already been.
  for (const c of maze.cells) {
    const px = ox + c.x * cell;
    const py = oy + c.y * cell;
    const explored = state.explored.has(c.y * maze.cols + c.x);
    ctx.fillStyle = explored ? PALETTE.explored : ((c.x + c.y) % 2 ? PALETTE.floorA : PALETTE.floorB);
    ctx.fillRect(px, py, cell, cell);
  }

  // Breadcrumb trail of visited cells.
  ctx.fillStyle = PALETTE.trail;
  for (const p of state.trail) {
    ctx.beginPath();
    ctx.arc(ox + (p.x + 0.5) * cell, oy + (p.y + 0.5) * cell, cell * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }

  // Waypoint path the mouse asked for.
  if (state.waypointPath && state.waypointPath.length > 1) {
    ctx.strokeStyle = 'rgba(110,231,255,0.75)';
    ctx.lineWidth = Math.max(2, cell * 0.09);
    ctx.setLineDash([cell * 0.22, cell * 0.16]);
    ctx.beginPath();
    state.waypointPath.forEach((p, i) => {
      const px = ox + (p.x + 0.5) * cell;
      const py = oy + (p.y + 0.5) * cell;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawFeatures(ctx, view, state, now);
  drawWalls(ctx, view);
  drawSentries(ctx, view, state, now);
  drawPlayer(ctx, view, state, now);
  drawLanternGlow(ctx, view, state);
}

function drawWalls(ctx, view) {
  const { maze, cell, ox, oy } = view;
  ctx.lineCap = 'round';
  for (const pass of [0, 1]) {
    ctx.strokeStyle = pass === 0 ? PALETTE.wallDark : PALETTE.wall;
    ctx.lineWidth = pass === 0 ? Math.max(4, cell * 0.2) : Math.max(2.5, cell * 0.12);
    ctx.beginPath();
    for (const c of maze.cells) {
      const px = ox + c.x * cell;
      const py = oy + c.y * cell;
      if (c.walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (c.walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (c.y === maze.rows - 1 && c.walls.s) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      if (c.x === maze.cols - 1 && c.walls.e) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
    }
    ctx.stroke();
  }
}

function cellCenter(view, p) {
  return { x: view.ox + (p.x + 0.5) * view.cell, y: view.oy + (p.y + 0.5) * view.cell };
}

function drawFeatures(ctx, view, state, now) {
  const { cell } = view;
  const pulse = 1 + Math.sin(now / 260) * 0.12;

  // Exit portal: a glowing ring with a flag, impossible to miss.
  const exit = cellCenter(view, state.features.exit);
  const glow = ctx.createRadialGradient(exit.x, exit.y, 2, exit.x, exit.y, cell * 1.1);
  glow.addColorStop(0, 'rgba(46,230,168,0.55)');
  glow.addColorStop(1, 'rgba(46,230,168,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(exit.x, exit.y, cell * 1.1, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = PALETTE.exit;
  ctx.lineWidth = Math.max(3, cell * 0.12);
  ctx.beginPath(); ctx.arc(exit.x, exit.y, cell * 0.34 * pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = PALETTE.exit;
  ctx.beginPath();
  ctx.moveTo(exit.x, exit.y - cell * 0.34);
  ctx.lineTo(exit.x + cell * 0.3, exit.y - cell * 0.2);
  ctx.lineTo(exit.x, exit.y - cell * 0.06);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(exit.x - 1.5, exit.y - cell * 0.36, 3, cell * 0.62);

  // Locked door blocking its cell until the key is carried in.
  const door = state.features.door;
  if (door && !state.doorOpen) {
    const px = view.ox + door.x * cell;
    const py = view.oy + door.y * cell;
    ctx.fillStyle = PALETTE.door;
    ctx.fillRect(px + cell * 0.1, py + cell * 0.08, cell * 0.8, cell * 0.84);
    ctx.fillStyle = '#7c2d12';
    for (let i = 0; i < 3; i++) ctx.fillRect(px + cell * (0.24 + i * 0.24), py + cell * 0.08, cell * 0.07, cell * 0.84);
    const c = cellCenter(view, door);
    ctx.fillStyle = '#fff7e0';
    ctx.beginPath(); ctx.arc(c.x, c.y - cell * 0.06, cell * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(c.x - cell * 0.05, c.y, cell * 0.1, cell * 0.2);
  }

  // The brass key.
  if (state.features.keyCell && !state.hasKey && !state.doorOpen) {
    const k = cellCenter(view, state.features.keyCell);
    ctx.strokeStyle = PALETTE.key;
    ctx.lineWidth = Math.max(3, cell * 0.11);
    ctx.beginPath(); ctx.arc(k.x - cell * 0.14, k.y, cell * 0.16 * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(k.x, k.y);
    ctx.lineTo(k.x + cell * 0.34, k.y);
    ctx.moveTo(k.x + cell * 0.24, k.y);
    ctx.lineTo(k.x + cell * 0.24, k.y + cell * 0.16);
    ctx.moveTo(k.x + cell * 0.34, k.y);
    ctx.lineTo(k.x + cell * 0.34, k.y + cell * 0.2);
    ctx.stroke();
  }

  // Gems tucked into dead ends.
  for (const gem of state.features.gems) {
    if (gem.taken) continue;
    const g = cellCenter(view, gem);
    const r = cell * 0.24 * pulse;
    ctx.fillStyle = PALETTE.gem;
    ctx.beginPath();
    ctx.moveTo(g.x, g.y - r);
    ctx.lineTo(g.x + r * 0.75, g.y);
    ctx.lineTo(g.x, g.y + r);
    ctx.lineTo(g.x - r * 0.75, g.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.moveTo(g.x, g.y - r);
    ctx.lineTo(g.x + r * 0.4, g.y - r * 0.1);
    ctx.lineTo(g.x - r * 0.4, g.y - r * 0.1);
    ctx.closePath(); ctx.fill();
  }
}

function drawSentries(ctx, view, state, now) {
  for (const s of state.sentries) {
    const c = cellCenter(view, s.pos);
    const r = view.cell * 0.3;
    ctx.fillStyle = PALETTE.sentry;
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2b0a18';
    const look = Math.sin(now / 300 + s.phase) * r * 0.35;
    ctx.beginPath(); ctx.arc(c.x + look, c.y - r * 0.1, r * 0.32, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(c.x + look + r * 0.1, c.y - r * 0.22, r * 0.11, 0, Math.PI * 2); ctx.fill();
  }
}

function drawPlayer(ctx, view, state, now) {
  const c = cellCenter(view, state.playerPos);
  const r = view.cell * 0.32;
  const bob = Math.sin(now / 180) * view.cell * 0.03;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(c.x, c.y + r * 0.95, r * 0.8, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  // Cloak body.
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(c.x, c.y - r * 1.15 + bob);
  ctx.quadraticCurveTo(c.x + r * 1.05, c.y + r * 0.4, c.x + r * 0.72, c.y + r * 0.95);
  ctx.lineTo(c.x - r * 0.72, c.y + r * 0.95);
  ctx.quadraticCurveTo(c.x - r * 1.05, c.y + r * 0.4, c.x, c.y - r * 1.15 + bob);
  ctx.fill();
  // Face and lantern.
  ctx.fillStyle = '#ffe9c4';
  ctx.beginPath(); ctx.arc(c.x, c.y - r * 0.35 + bob, r * 0.52, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#332211';
  ctx.beginPath(); ctx.arc(c.x - r * 0.18, c.y - r * 0.4 + bob, r * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(c.x + r * 0.18, c.y - r * 0.4 + bob, r * 0.09, 0, Math.PI * 2); ctx.fill();
  const lx = c.x + r * 0.95;
  const ly = c.y + r * 0.35 + bob;
  ctx.fillStyle = PALETTE.player;
  ctx.fillRect(lx - r * 0.22, ly - r * 0.3, r * 0.44, r * 0.6);
  ctx.strokeStyle = '#7c4a03';
  ctx.lineWidth = 2;
  ctx.strokeRect(lx - r * 0.22, ly - r * 0.3, r * 0.44, r * 0.6);
}

function drawLanternGlow(ctx, view, state) {
  const c = cellCenter(view, state.playerPos);
  const radius = view.cell * (state.sprinting ? 4.6 : 3.8);
  const glow = ctx.createRadialGradient(c.x, c.y, view.cell * 0.4, c.x, c.y, radius);
  glow.addColorStop(0, 'rgba(255,214,120,0.20)');
  glow.addColorStop(1, 'rgba(255,214,120,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(c.x, c.y, radius, 0, Math.PI * 2); ctx.fill();
}

// The minimap only shows cells the lantern has reached, so it visibly
// fills in as the run explores; the exit is always marked as a beacon.
export function drawMinimap(ctx, view, state) {
  const { maze } = view;
  ctx.clearRect(0, 0, view.width, view.height);
  ctx.fillStyle = '#0d1330';
  ctx.fillRect(0, 0, view.width, view.height);
  const cell = Math.min(view.width / maze.cols, view.height / maze.rows);
  const ox = (view.width - cell * maze.cols) / 2;
  const oy = (view.height - cell * maze.rows) / 2;
  for (const c of maze.cells) {
    const explored = state.explored.has(c.y * maze.cols + c.x);
    ctx.fillStyle = explored ? '#46548c' : '#161e3d';
    ctx.fillRect(ox + c.x * cell, oy + c.y * cell, cell, cell);
    if (!explored) continue;
    ctx.strokeStyle = '#e8b34b';
    ctx.lineWidth = Math.max(1, cell * 0.14);
    ctx.beginPath();
    const px = ox + c.x * cell;
    const py = oy + c.y * cell;
    if (c.walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
    if (c.walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
    if (c.walls.s) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
    if (c.walls.e) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
    ctx.stroke();
  }
  const dot = (p, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (p.x + 0.5) * cell, oy + (p.y + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  dot(state.features.exit, PALETTE.exit, Math.max(3, cell * 0.34));
  if (state.features.keyCell && !state.hasKey && !state.doorOpen) dot(state.features.keyCell, PALETTE.key, Math.max(2.5, cell * 0.28));
  if (state.features.door && !state.doorOpen) dot(state.features.door, PALETTE.door, Math.max(2.5, cell * 0.3));
  for (const gem of state.features.gems) if (!gem.taken) dot(gem, PALETTE.gem, Math.max(2, cell * 0.2));
  dot(state.player, '#ffffff', Math.max(3, cell * 0.36));
  dot(state.player, PALETTE.player, Math.max(2, cell * 0.24));
}
