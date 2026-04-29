const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const intro = document.getElementById("intro");
const end = document.getElementById("end");
const jumpscare = document.getElementById("jumpscare");
const startBtn = document.getElementById("startBtn");
const restartBtn = document.getElementById("restartBtn");
const objectiveEl = document.getElementById("objective");
const tensionEl = document.getElementById("tensionValue");
const statusEl = document.getElementById("statusValue");
const messageEl = document.getElementById("message");
const endTitleEl = document.getElementById("endTitle");
const endTextEl = document.getElementById("endText");

const MAP = [
  "1111111111111111",
  "1000001000000001",
  "1011101011110101",
  "1010000010000101",
  "1010111110111101",
  "1000100000100001",
  "1110101111101101",
  "1000101000000101",
  "1011101011110101",
  "1010001010010101",
  "1010111010010101",
  "1010000011010001",
  "1011111011011101",
  "1000000010000001",
  "1011111110111121",
  "1111111111111111",
];

const TILE = 1;
const FOV = Math.PI / 3;
const MAX_DEPTH = 20;
const RAY_COUNT = 280;
const TURN_SPEED = 0.0024;

const keys = new Set();

let last = 0;
let flicker = 0;
let apparitionTimer = 0;
let apparitionSide = 1;
let gameState = "intro";
let jumpscareTimer = 0;
let jumpscareType = "caught";
let jumpscarePhase = 0;

const player = {
  x: 1.5,
  y: 1.5,
  angle: 0,
  moveSpeed: 2.2,
  sprintSpeed: 3.3,
};

const enemy = {
  x: 13.5,
  y: 13.5,
  targetX: 13.5,
  targetY: 13.5,
  speed: 1.5,
  route: [],
  routeTimer: 0,
  chaseCooldown: 0,
  seenPlayer: false,
};

function resize() {
  canvas.width = window.innerWidth * Math.min(window.devicePixelRatio, 1.5);
  canvas.height = window.innerHeight * Math.min(window.devicePixelRatio, 1.5);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function wrapAngle(angle) {
  while (angle < -Math.PI) angle += Math.PI * 2;
  while (angle > Math.PI) angle -= Math.PI * 2;
  return angle;
}

function isWall(x, y) {
  const gx = Math.floor(x);
  const gy = Math.floor(y);
  if (gy < 0 || gy >= MAP.length || gx < 0 || gx >= MAP[0].length) return true;
  return MAP[gy][gx] === "1";
}

function isExit(x, y) {
  const gx = Math.floor(x);
  const gy = Math.floor(y);
  return MAP[gy]?.[gx] === "2";
}

function lineOfSight(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(8, Math.ceil(dist * 12));
  for (let i = 1; i < steps; i += 1) {
    const px = ax + (dx * i) / steps;
    const py = ay + (dy * i) / steps;
    if (isWall(px, py)) return false;
  }
  return true;
}

function resetGame() {
  player.x = 1.5;
  player.y = 1.5;
  player.angle = 0;

  enemy.x = 13.5;
  enemy.y = 13.5;
  enemy.targetX = 13.5;
  enemy.targetY = 13.5;
  enemy.route = [];
  enemy.routeTimer = 0;
  enemy.chaseCooldown = 0;
  enemy.seenPlayer = false;

  flicker = 0;
  apparitionTimer = 0;
  jumpscareTimer = 0;
  jumpscareType = "caught";
  jumpscarePhase = 0;
  gameState = "playing";

  objectiveEl.textContent = "Find the exit before it finds you.";
  messageEl.textContent = "Stay out of its sight.";
  tensionEl.textContent = "00%";
  statusEl.textContent = "SEARCHING";
  intro.classList.remove("visible");
  end.classList.remove("visible");
  jumpscare.classList.remove("visible");
}

function bfs(start, goal) {
  const width = MAP[0].length;
  const height = MAP.length;
  const queue = [start];
  const visited = new Set([`${start.x},${start.y}`]);
  const parent = new Map();
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length) {
    const node = queue.shift();
    if (node.x === goal.x && node.y === goal.y) {
      const path = [];
      let key = `${goal.x},${goal.y}`;
      while (parent.has(key)) {
        const [x, y] = key.split(",").map(Number);
        path.unshift({ x, y });
        key = parent.get(key);
      }
      return path;
    }

    for (const [dx, dy] of dirs) {
      const nx = node.x + dx;
      const ny = node.y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (MAP[ny][nx] === "1") continue;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      visited.add(key);
      parent.set(key, `${node.x},${node.y}`);
      queue.push({ x: nx, y: ny });
    }
  }

  return [];
}

function chooseEnemyRoute(chasing) {
  const enemyCell = { x: Math.floor(enemy.x), y: Math.floor(enemy.y) };
  const targetCell = chasing
    ? { x: Math.floor(player.x), y: Math.floor(player.y) }
    : randomOpenCell();

  enemy.route = bfs(enemyCell, targetCell).map((node) => ({
    x: node.x + 0.5,
    y: node.y + 0.5,
  }));
}

function randomOpenCell() {
  while (true) {
    const x = 1 + Math.floor(Math.random() * (MAP[0].length - 2));
    const y = 1 + Math.floor(Math.random() * (MAP.length - 2));
    if (MAP[y][x] !== "1" && MAP[y][x] !== "2") return { x, y };
  }
}

function moveWithCollision(entity, dx, dy) {
  const radius = 0.18;
  const nextX = entity.x + dx;
  const nextY = entity.y + dy;

  if (
    !isWall(nextX + Math.sign(dx || 1) * radius, entity.y) &&
    !isWall(nextX, entity.y + radius) &&
    !isWall(nextX, entity.y - radius)
  ) {
    entity.x = nextX;
  }

  if (
    !isWall(entity.x + radius, nextY) &&
    !isWall(entity.x - radius, nextY) &&
    !isWall(entity.x, nextY + Math.sign(dy || 1) * radius)
  ) {
    entity.y = nextY;
  }
}

function updatePlayer(dt) {
  let speed = keys.has("ShiftLeft") ? player.sprintSpeed : player.moveSpeed;
  if (gameState !== "playing") speed = 0;

  const forward = Number(keys.has("KeyW")) - Number(keys.has("KeyS"));
  const strafe = Number(keys.has("KeyD")) - Number(keys.has("KeyA"));

  if (!forward && !strafe) return;

  const sin = Math.sin(player.angle);
  const cos = Math.cos(player.angle);
  const dx = (cos * forward - sin * strafe) * speed * dt;
  const dy = (sin * forward + cos * strafe) * speed * dt;
  moveWithCollision(player, dx, dy);
}

function updateEnemy(dt) {
  const dist = Math.hypot(player.x - enemy.x, player.y - enemy.y);
  const seesPlayer = dist < 6.5 && lineOfSight(enemy.x, enemy.y, player.x, player.y);

  if (seesPlayer) {
    enemy.seenPlayer = true;
    enemy.chaseCooldown = 3.6;
  } else {
    enemy.chaseCooldown = Math.max(0, enemy.chaseCooldown - dt);
    if (enemy.chaseCooldown === 0) enemy.seenPlayer = false;
  }

  enemy.routeTimer -= dt;
  if (enemy.routeTimer <= 0 || !enemy.route.length) {
    chooseEnemyRoute(enemy.seenPlayer);
    enemy.routeTimer = enemy.seenPlayer ? 0.18 : 1.4;
  }

  if (enemy.route.length) {
    const next = enemy.route[0];
    const dx = next.x - enemy.x;
    const dy = next.y - enemy.y;
    const len = Math.hypot(dx, dy);
    const speed = enemy.seenPlayer ? 2.3 : enemy.speed;
    if (len < 0.06) {
      enemy.route.shift();
    } else {
      moveWithCollision(enemy, (dx / len) * speed * dt, (dy / len) * speed * dt);
    }
  }

  const tension = getTension();
  if (tension > 0.65) flicker = Math.max(flicker, tension * 0.45);
  if (tension > 0.8 && apparitionTimer <= 0 && Math.random() < dt * 0.35) {
    apparitionTimer = 0.24;
    apparitionSide = Math.random() < 0.5 ? -1 : 1;
  }

  if (dist < 0.68 && gameState === "playing") {
    triggerJumpscare("caught");
  }
}

function getTension() {
  const dist = Math.hypot(player.x - enemy.x, player.y - enemy.y);
  const sight = lineOfSight(enemy.x, enemy.y, player.x, player.y) ? 0.32 : 0;
  const proximity = clamp(1 - dist / 9, 0, 1);
  return clamp(proximity * 0.78 + sight, 0, 1);
}

function updateUI() {
  const tension = getTension();
  tensionEl.textContent = `${String(Math.round(tension * 100)).padStart(2, "0")}%`;
  statusEl.textContent = enemy.seenPlayer ? "CHASING" : tension > 0.5 ? "NEARBY" : "SEARCHING";

  if (enemy.seenPlayer) {
    messageEl.textContent = "It sees you. Break line of sight.";
  } else if (tension > 0.78) {
    messageEl.textContent = "It is right behind a wall.";
  } else if (tension > 0.52) {
    messageEl.textContent = "The air feels wrong.";
  } else {
    messageEl.textContent = "Find the exit.";
  }
}

function triggerJumpscare(type) {
  if (gameState !== "playing") return;
  jumpscareType = type;
  jumpscareTimer = type === "caught" ? 1.45 : 0.72;
  jumpscarePhase = 0;
  gameState = "jumpscare";
  jumpscare.classList.add("visible");
  messageEl.textContent = " ";
}

function finishGame(escaped) {
  gameState = "end";
  end.classList.add("visible");
  endTitleEl.textContent = escaped ? "YOU ESCAPED" : "CAUGHT";
  endTextEl.textContent = escaped
    ? "You reached the exit before the maze closed around you."
    : "It found you in the dark before you found the door.";
}

function castRay(originX, originY, angle) {
  const rayDirX = Math.cos(angle);
  const rayDirY = Math.sin(angle);

  let mapX = Math.floor(originX);
  let mapY = Math.floor(originY);

  const deltaDistX = Math.abs(1 / (rayDirX || 0.0001));
  const deltaDistY = Math.abs(1 / (rayDirY || 0.0001));

  let stepX = rayDirX < 0 ? -1 : 1;
  let stepY = rayDirY < 0 ? -1 : 1;

  let sideDistX =
    rayDirX < 0 ? (originX - mapX) * deltaDistX : (mapX + 1 - originX) * deltaDistX;
  let sideDistY =
    rayDirY < 0 ? (originY - mapY) * deltaDistY : (mapY + 1 - originY) * deltaDistY;

  let side = 0;
  let hit = false;

  while (!hit) {
    if (sideDistX < sideDistY) {
      sideDistX += deltaDistX;
      mapX += stepX;
      side = 0;
    } else {
      sideDistY += deltaDistY;
      mapY += stepY;
      side = 1;
    }

    if (MAP[mapY]?.[mapX] === "1" || MAP[mapY]?.[mapX] === "2") hit = true;
    if (Math.hypot(mapX - originX, mapY - originY) > MAX_DEPTH) hit = true;
  }

  const rawDistance =
    side === 0
      ? (mapX - originX + (1 - stepX) / 2) / (rayDirX || 0.0001)
      : (mapY - originY + (1 - stepY) / 2) / (rayDirY || 0.0001);

  const distance = rawDistance * Math.cos(angle - player.angle);
  const hitCell = MAP[mapY]?.[mapX] || "1";
  return { distance: Math.max(distance, 0.001), side, hitCell };
}

function renderBackground() {
  const gradientTop = ctx.createLinearGradient(0, 0, 0, canvas.height * 0.6);
  gradientTop.addColorStop(0, "#0f1218");
  gradientTop.addColorStop(1, "#07080c");
  ctx.fillStyle = gradientTop;
  ctx.fillRect(0, 0, canvas.width, canvas.height / 2);

  const gradientBottom = ctx.createLinearGradient(0, canvas.height / 2, 0, canvas.height);
  gradientBottom.addColorStop(0, "#101012");
  gradientBottom.addColorStop(1, "#020203");
  ctx.fillStyle = gradientBottom;
  ctx.fillRect(0, canvas.height / 2, canvas.width, canvas.height / 2);
}

function renderWorld() {
  renderBackground();
  const rayWidth = canvas.width / RAY_COUNT;
  const depthBuffer = [];

  for (let i = 0; i < RAY_COUNT; i += 1) {
    const rayAngle = player.angle - FOV / 2 + (i / RAY_COUNT) * FOV;
    const ray = castRay(player.x, player.y, rayAngle);
    depthBuffer.push(ray.distance);
    const wallHeight = Math.min(canvas.height, canvas.height / ray.distance);
    const x = i * rayWidth;
    const shade = clamp(1 - ray.distance / 11, 0.08, 1);

    let wallColor = ray.hitCell === "2" ? [130, 22, 22] : [168, 172, 182];
    if (ray.side === 1) wallColor = wallColor.map((n) => Math.floor(n * 0.68));

    ctx.fillStyle = `rgba(${wallColor[0]}, ${wallColor[1]}, ${wallColor[2]}, ${shade})`;
    ctx.fillRect(x, (canvas.height - wallHeight) / 2, rayWidth + 1, wallHeight);
  }

  renderExitGlow();
  renderEnemy(depthBuffer);
  renderApparition(depthBuffer);
  renderVignette();
  if (gameState === "jumpscare") {
    renderCaughtFlash();
  }
}

function renderExitGlow() {
  const exitX = 14.5;
  const exitY = 14.5;
  const dx = exitX - player.x;
  const dy = exitY - player.y;
  const angleToExit = wrapAngle(Math.atan2(dy, dx) - player.angle);
  if (Math.abs(angleToExit) > FOV * 0.65) return;

  const dist = Math.hypot(dx, dy);
  if (!lineOfSight(player.x, player.y, exitX, exitY)) return;
  const size = canvas.height / dist * 0.12;
  const screenX = canvas.width * (0.5 + angleToExit / FOV);
  const alpha = clamp(1 - dist / 14, 0.05, 0.45);

  ctx.fillStyle = `rgba(255, 60, 60, ${alpha})`;
  ctx.beginPath();
  ctx.arc(screenX, canvas.height * 0.5, size * 2.2, 0, Math.PI * 2);
  ctx.fill();
}

function renderEnemy(depthBuffer) {
  const dx = enemy.x - player.x;
  const dy = enemy.y - player.y;
  const dist = Math.hypot(dx, dy);
  const angle = wrapAngle(Math.atan2(dy, dx) - player.angle);
  if (Math.abs(angle) > FOV * 0.7 || dist < 0.2) return;

  const screenX = canvas.width * (0.5 + angle / FOV);
  const size = clamp(canvas.height / dist, 40, canvas.height * 0.92);
  const rayIndex = clamp(Math.floor((screenX / canvas.width) * RAY_COUNT), 0, RAY_COUNT - 1);
  if (depthBuffer[rayIndex] < dist) return;

  const bodyTop = canvas.height * 0.52 - size * 0.55;
  const alpha = clamp(1.2 - dist / 8, 0.12, 0.95);

  ctx.save();
  ctx.translate(screenX, bodyTop);
  ctx.fillStyle = `rgba(10, 10, 12, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(0, size * 0.48, size * 0.2, size * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgba(238, 238, 238, ${alpha * 0.88})`;
  ctx.beginPath();
  ctx.ellipse(0, size * 0.18, size * 0.12, size * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgba(110, 0, 0, ${alpha * 0.95})`;
  ctx.beginPath();
  ctx.arc(-size * 0.04, size * 0.16, size * 0.015, 0, Math.PI * 2);
  ctx.arc(size * 0.04, size * 0.16, size * 0.015, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function renderApparition(depthBuffer) {
  if (apparitionTimer <= 0 || gameState !== "playing") return;
  const dist = 1.2;
  const angle = apparitionSide * 0.42;
  const screenX = canvas.width * (0.5 + angle / FOV);
  const size = canvas.height / dist * 0.52;
  const rayIndex = clamp(Math.floor((screenX / canvas.width) * RAY_COUNT), 0, RAY_COUNT - 1);
  if (depthBuffer[rayIndex] < dist) return;

  ctx.save();
  ctx.globalAlpha = clamp(apparitionTimer * 3, 0, 0.8);
  ctx.translate(screenX, canvas.height * 0.5);
  ctx.fillStyle = "rgba(230, 230, 230, 0.75)";
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.16, size * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(10, 10, 10, 0.9)";
  ctx.beginPath();
  ctx.arc(-size * 0.04, -size * 0.02, size * 0.02, 0, Math.PI * 2);
  ctx.arc(size * 0.04, -size * 0.02, size * 0.02, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function renderVignette() {
  const tension = getTension();
  const light = clamp(0.88 - tension * 0.28 - flicker, 0.38, 0.92);

  const gradient = ctx.createRadialGradient(
    canvas.width * 0.5,
    canvas.height * 0.52,
    canvas.height * 0.05,
    canvas.width * 0.5,
    canvas.height * 0.52,
    canvas.height * 0.7,
  );
  gradient.addColorStop(0, `rgba(0, 0, 0, ${1 - light - 0.06})`);
  gradient.addColorStop(0.55, `rgba(0, 0, 0, ${1 - light + 0.12})`);
  gradient.addColorStop(1, `rgba(0, 0, 0, ${1 - light + 0.46})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (tension > 0.72) {
    ctx.fillStyle = `rgba(120, 0, 0, ${(tension - 0.72) * 0.22})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}

function renderCaughtFlash() {
  const whiteFlash = clamp(0.25 - jumpscarePhase * 0.45, 0, 0.25);
  const redFlash = clamp(jumpscarePhase * 0.45, 0, 0.45);
  if (whiteFlash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${whiteFlash})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.fillStyle = `rgba(90,0,0,${redFlash})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function renderMinimap() {
  const scale = 9;
  const ox = 18;
  const oy = canvas.height - MAP.length * scale - 18;
  ctx.save();
  ctx.globalAlpha = 0.8;
  for (let y = 0; y < MAP.length; y += 1) {
    for (let x = 0; x < MAP[y].length; x += 1) {
      ctx.fillStyle =
        MAP[y][x] === "1" ? "#1b1e26" : MAP[y][x] === "2" ? "#7f1d1d" : "#0b0d11";
      ctx.fillRect(ox + x * scale, oy + y * scale, scale - 1, scale - 1);
    }
  }
  ctx.fillStyle = "#f4f4f4";
  ctx.fillRect(ox + player.x * scale - 2, oy + player.y * scale - 2, 4, 4);
  ctx.strokeStyle = "#f4f4f4";
  ctx.beginPath();
  ctx.moveTo(ox + player.x * scale, oy + player.y * scale);
  ctx.lineTo(
    ox + (player.x + Math.cos(player.angle) * 0.8) * scale,
    oy + (player.y + Math.sin(player.angle) * 0.8) * scale,
  );
  ctx.stroke();

  ctx.fillStyle = enemy.seenPlayer ? "#ff4c4c" : "#7d8088";
  ctx.fillRect(ox + enemy.x * scale - 2, oy + enemy.y * scale - 2, 4, 4);
  ctx.restore();
}

function update(dt) {
  if (gameState === "playing") {
    updatePlayer(dt);
    updateEnemy(dt);
    updateUI();
    if (isExit(player.x, player.y)) {
      objectiveEl.textContent = "You found the exit.";
      finishGame(true);
    }
  }

  if (gameState === "jumpscare") {
    jumpscareTimer -= dt;
    const duration = jumpscareType === "caught" ? 1.45 : 0.72;
    jumpscarePhase = clamp(1 - jumpscareTimer / duration, 0, 1);
    if (jumpscareType === "caught") {
      player.angle += Math.sin(performance.now() * 0.03) * 0.038;
    }
    if (jumpscareTimer <= 0) {
      jumpscare.classList.remove("visible");
      finishGame(false);
    }
  }

  flicker = Math.max(0, flicker - dt * 0.75);
  apparitionTimer = Math.max(0, apparitionTimer - dt);
}

function renderCrosshair() {
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2 - 8, canvas.height / 2);
  ctx.lineTo(canvas.width / 2 + 8, canvas.height / 2);
  ctx.moveTo(canvas.width / 2, canvas.height / 2 - 8);
  ctx.lineTo(canvas.width / 2, canvas.height / 2 + 8);
  ctx.stroke();
  ctx.restore();
}

function frame(ts) {
  const dt = Math.min(0.033, (ts - last) / 1000 || 0.016);
  last = ts;

  update(dt);
  renderWorld();
  renderCrosshair();
  renderMinimap();

  requestAnimationFrame(frame);
}

document.addEventListener("keydown", (event) => {
  keys.add(event.code);
  if (event.code === "KeyR") {
    resetGame();
  }
});

document.addEventListener("keyup", (event) => {
  keys.delete(event.code);
});

document.addEventListener("mousemove", (event) => {
  if (document.pointerLockElement !== canvas || gameState !== "playing") return;
  player.angle = wrapAngle(player.angle + event.movementX * TURN_SPEED);
});

canvas.addEventListener("click", () => {
  if (gameState === "playing") {
    canvas.requestPointerLock();
  }
});

startBtn.addEventListener("click", () => {
  resetGame();
  canvas.requestPointerLock();
});

restartBtn.addEventListener("click", () => {
  resetGame();
  canvas.requestPointerLock();
});

document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement !== canvas && gameState === "playing") {
    messageEl.textContent = "Click to resume control.";
  }
});

window.addEventListener("resize", resize);

resize();
requestAnimationFrame(frame);
