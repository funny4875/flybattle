"use strict";

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const ui = {
  score: document.getElementById("score"),
  bestScore: document.getElementById("bestScore"),
  level: document.getElementById("level"),
  hp: document.getElementById("hp"),
  items: document.getElementById("items"),
  itemCooldown: document.getElementById("itemCooldown"),
  stateBadge: document.getElementById("stateBadge"),
  chargeFill: document.getElementById("chargeFill"),
  bossPanel: document.getElementById("bossPanel"),
  bossFill: document.getElementById("bossFill"),
  overlay: document.getElementById("overlay"),
  overlayText: document.getElementById("overlayText"),
  startButton: document.getElementById("startButton"),
  soundToggle: document.getElementById("soundToggle"),
  touchShoot: document.getElementById("touchShoot"),
  touchItem: document.getElementById("touchItem"),
  stickBase: document.getElementById("stickBase"),
  stickKnob: document.getElementById("stickKnob")
};

const DEFAULT_ASSETS = {
  sprites: {
    player: {
      sheet: "assets/sprites/player-sheet.png",
      frameWidth: 128,
      frameHeight: 128,
      frames: 3,
      actions: ["left", "right", "roll"]
    },
    bosses: {
      level1: {
        sheet: "assets/sprites/boss-level-1-sheet.png",
        frameWidth: 256,
        frameHeight: 256,
        frames: 3,
        actions: ["idle", "attack", "hit"]
      },
      level2: {
        sheet: "assets/sprites/boss-level-2-sheet.png",
        frameWidth: 256,
        frameHeight: 256,
        frames: 3,
        actions: ["idle", "attack", "hit"]
      },
      level3: {
        sheet: "assets/sprites/boss-level-3-sheet.png",
        frameWidth: 384,
        frameHeight: 384,
        frames: 3,
        actions: ["idle", "attack", "hit"]
      }
    }
  },
  backgrounds: {
    cityScroll: {
      image: "assets/backgrounds/city-scroll.png",
      width: 1024,
      height: 2048,
      scrollDirection: "down",
      tileMode: "vertical-repeat"
    },
    clouds: {
      sheet: "assets/backgrounds/clouds-sheet.png",
      width: 1024,
      height: 1024,
      usage: "parallax-overlay"
    }
  }
};

const LEVELS = [
  {
    name: "Level 1",
    warmup: 23,
    spawnEvery: 1.25,
    enemySpeed: 82,
    backgroundSpeed: 70,
    bossKey: "level1",
    bossHp: 420,
    bossScale: 1.08,
    bossFireEvery: 1.35
  },
  {
    name: "Level 2",
    warmup: 27,
    spawnEvery: 0.9,
    enemySpeed: 116,
    backgroundSpeed: 95,
    bossKey: "level2",
    bossHp: 620,
    bossScale: 1.1,
    bossFireEvery: 0.92
  },
  {
    name: "Level 3",
    warmup: 32,
    spawnEvery: 0.7,
    enemySpeed: 145,
    backgroundSpeed: 125,
    bossKey: "level3",
    bossHp: 920,
    bossScale: 1.02,
    bossFireEvery: 0.74
  }
];

const keys = new Set();
const images = new Map();
let manifest = DEFAULT_ASSETS;

const state = {
  mode: "menu",
  levelIndex: 0,
  score: 0,
  best: Number(localStorage.getItem("skyChargeBest") || 0),
  elapsed: 0,
  lastTime: 0,
  spawnTimer: 0,
  boss: null,
  bossAnnounced: false,
  enemies: [],
  playerBullets: [],
  enemyBullets: [],
  items: [],
  particles: [],
  clouds: [],
  explosions: [],
  bgScroll: 0,
  cloudScroll: 0,
  levelTransitionTimer: 0,
  pausedByButton: false
};

const player = {
  x: canvas.width / 2,
  y: canvas.height - 94,
  radius: 20,
  hp: 5,
  maxHp: 5,
  items: 3,
  itemCooldown: 0,
  invincible: 0,
  speed: 245,
  chargeStart: 0,
  charging: false,
  lastChargeRatio: 0,
  chargeCooldown: 0,
  autoFire: 0,
  rollTimer: 0
};

const touch = {
  moveX: 0,
  moveY: 0,
  stickPointer: null,
  shootPointer: null
};

const audio = {
  enabled: localStorage.getItem("skyChargeSound") !== "off",
  context: null
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

async function loadManifest() {
  try {
    const response = await fetch("assets/asset-manifest.json", { cache: "no-store" });
    if (response.ok) manifest = await response.json();
  } catch {
    manifest = DEFAULT_ASSETS;
  }
}

function loadImage(key, src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      images.set(key, image);
      resolve();
    };
    image.onerror = () => resolve();
    image.src = src;
  });
}

async function loadAssets() {
  await loadManifest();
  const jobs = [
    loadImage("player", manifest.sprites.player.sheet),
    loadImage("boss-level1", manifest.sprites.bosses.level1.sheet),
    loadImage("boss-level2", manifest.sprites.bosses.level2.sheet),
    loadImage("boss-level3", manifest.sprites.bosses.level3.sheet),
    loadImage("city", manifest.backgrounds.cityScroll.image),
    loadImage("clouds", manifest.backgrounds.clouds.sheet)
  ];
  await Promise.all(jobs);
}

function resizeCanvas() {
  const ratio = window.devicePixelRatio || 1;
  const cssWidth = canvas.clientWidth;
  const cssHeight = canvas.clientHeight;
  canvas.width = Math.round(cssWidth * ratio);
  canvas.height = Math.round(cssHeight * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  canvas.logicalWidth = cssWidth;
  canvas.logicalHeight = cssHeight;
  player.x = clamp(player.x, 40, cssWidth - 40);
  player.y = clamp(player.y, 70, cssHeight - 55);
}

function width() {
  return canvas.logicalWidth || canvas.clientWidth || 480;
}

function height() {
  return canvas.logicalHeight || canvas.clientHeight || 720;
}

function resetGame() {
  state.mode = "playing";
  state.levelIndex = 0;
  state.score = 0;
  state.elapsed = 0;
  state.spawnTimer = 0;
  state.boss = null;
  state.bossAnnounced = false;
  state.enemies = [];
  state.playerBullets = [];
  state.enemyBullets = [];
  state.items = [];
  state.particles = [];
  state.explosions = [];
  state.clouds = [];
  state.bgScroll = 0;
  state.cloudScroll = 0;
  state.levelTransitionTimer = 0;
  player.x = width() / 2;
  player.y = height() - 94;
  player.hp = player.maxHp;
  player.items = 3;
  player.itemCooldown = 0;
  player.invincible = 1.4;
  player.chargeStart = 0;
  player.charging = false;
  player.lastChargeRatio = 0;
  player.chargeCooldown = 0;
  player.autoFire = 0;
  player.rollTimer = 0;
  seedClouds();
  ui.overlay.classList.add("hidden");
}

function seedClouds() {
  state.clouds = [];
  for (let i = 0; i < 14; i++) {
    state.clouds.push({
      x: rand(20, width() - 40),
      y: rand(-height(), height()),
      w: rand(54, 118),
      h: rand(32, 70),
      region: Math.floor(rand(0, 6)),
      alpha: rand(0.22, 0.62),
      speed: rand(20, 46)
    });
  }
}

function currentLevel() {
  return LEVELS[state.levelIndex];
}

function showOverlay(title, body, buttonText = "Restart") {
  ui.overlay.querySelector("h1").textContent = title;
  ui.overlayText.textContent = body;
  ui.startButton.textContent = buttonText;
  ui.overlay.classList.remove("hidden");
}

function spawnEnemy() {
  const level = currentLevel();
  const shooter = state.levelIndex > 0 && Math.random() < 0.35;
  const elite = state.levelIndex > 1 && Math.random() < 0.24;
  state.enemies.push({
    x: rand(34, width() - 34),
    y: -40,
    radius: elite ? 23 : 17,
    hp: elite ? 4 : shooter ? 3 : 2,
    maxHp: elite ? 4 : shooter ? 3 : 2,
    speed: level.enemySpeed * rand(0.85, 1.2),
    sway: rand(1.4, 2.8),
    phase: rand(0, Math.PI * 2),
    shooter,
    elite,
    fireTimer: rand(0.7, 1.8),
    score: elite ? 90 : shooter ? 60 : 35
  });
}

function spawnBoss() {
  const level = currentLevel();
  const meta = manifest.sprites.bosses[level.bossKey];
  state.boss = {
    x: width() / 2,
    y: 112,
    targetX: width() / 2,
    radius: level.bossKey === "level3" ? 90 : 68,
    hp: level.bossHp,
    maxHp: level.bossHp,
    key: level.bossKey,
    meta,
    scale: level.bossScale,
    fireTimer: 0.9,
    patternTimer: 0,
    hitFlash: 0,
    entering: true
  };
  state.bossAnnounced = true;
}

function firePlayerBullet(kind = "normal", chargeRatio = 0) {
  const base = {
    x: player.x,
    y: player.y - 25,
    vy: -520,
    radius: 5,
    damage: 1,
    pierce: 0,
    kind
  };

  if (kind === "half") {
    base.radius = 10;
    base.damage = 6;
    base.vy = -480;
    base.pierce = 2;
  }

  if (kind === "full") {
    base.radius = 17;
    base.damage = 14;
    base.vy = -620;
    base.pierce = 5;
  }

  if (kind === "normal") {
    state.playerBullets.push({ ...base, x: player.x - 6 });
    state.playerBullets.push({ ...base, x: player.x + 6 });
  } else {
    state.playerBullets.push(base);
    burst(player.x, player.y - 20, chargeRatio > 0.95 ? "#ffed82" : "#6df5ff", 16, 140);
  }
}

function startCharge() {
  if (player.charging || player.chargeCooldown > 0) return;
  player.charging = true;
  player.chargeStart = performance.now();
}

function releaseCharge() {
  if (!player.charging) return;
  const held = (performance.now() - player.chargeStart) / 1000;
  player.charging = false;
  player.lastChargeRatio = 0;
  if (held >= 2) {
    firePlayerBullet("full", 1);
    playTone(220, 0.18, "sawtooth", 0.055);
    playTone(660, 0.14, "triangle", 0.04);
    player.chargeCooldown = 1.2;
  } else if (held >= 0.8) {
    firePlayerBullet("half", held / 2);
    playTone(520, 0.12, "triangle", 0.04);
    player.chargeCooldown = 0.55;
  } else {
    firePlayerBullet("normal", 0);
    playTone(760, 0.045, "square", 0.022);
  }
}

function useItem() {
  if (player.items <= 0 || player.itemCooldown > 0 || state.mode !== "playing") return;
  player.items -= 1;
  player.itemCooldown = 4;
  burst(player.x, player.y, "#8ff7ff", 46, 380);
  state.enemyBullets.length = 0;
  for (const enemy of state.enemies) enemy.hp -= 5;
  if (state.boss) {
    state.boss.hp -= 85;
    state.boss.hitFlash = 0.22;
  }
  playTone(120, 0.22, "sawtooth", 0.075);
  playTone(340, 0.16, "triangle", 0.04);
  state.explosions.push({ x: player.x, y: player.y, r: 20, max: 240, life: 0.48 });
}

function fireEnemyBullet(x, y, vx, vy, radius = 5, color = "#ff5377") {
  state.enemyBullets.push({ x, y, vx, vy, radius, color });
}

function ensureAudio() {
  if (!audio.enabled) return null;
  if (!audio.context) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    audio.context = new AudioContext();
  }
  if (audio.context.state === "suspended") audio.context.resume();
  return audio.context;
}

function playTone(freq, duration, type = "sine", gain = 0.035) {
  const context = ensureAudio();
  if (!context) return;
  const oscillator = context.createOscillator();
  const volume = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(freq, context.currentTime);
  volume.gain.setValueAtTime(gain, context.currentTime);
  volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
  oscillator.connect(volume).connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + duration);
}

function toggleSound() {
  audio.enabled = !audio.enabled;
  localStorage.setItem("skyChargeSound", audio.enabled ? "on" : "off");
  ui.soundToggle.textContent = audio.enabled ? "Sound On" : "Sound Off";
  if (audio.enabled) playTone(600, 0.06, "triangle", 0.03);
}

function bossAttack(dt) {
  const boss = state.boss;
  const level = currentLevel();
  boss.fireTimer -= dt;
  boss.patternTimer += dt;
  if (boss.fireTimer > 0) return;
  boss.fireTimer = level.bossFireEvery;

  if (state.levelIndex === 0) {
    for (let i = -1; i <= 1; i++) fireEnemyBullet(boss.x + i * 36, boss.y + 46, i * 28, 190);
  } else if (state.levelIndex === 1) {
    for (let i = -2; i <= 2; i++) fireEnemyBullet(boss.x, boss.y + 38, i * 58, 205, 5, "#ff456e");
    if (Math.random() < 0.55) fireEnemyBullet(boss.x + rand(-70, 70), boss.y + 30, (player.x - boss.x) * 0.22, 245, 6, "#c265ff");
  } else {
    for (let i = 0; i < 12; i++) {
      const angle = Math.PI * 0.15 + i * (Math.PI * 0.7 / 11);
      fireEnemyBullet(boss.x, boss.y + 44, Math.cos(angle) * 150, Math.sin(angle) * 150 + 80, 5, i % 2 ? "#ff4d80" : "#ffb44f");
    }
    if (boss.patternTimer > 5.5) {
      boss.patternTimer = 0;
      for (let i = 0; i < 4; i++) {
        state.enemies.push({
          x: rand(44, width() - 44),
          y: boss.y + 40,
          radius: 18,
          hp: 2,
          maxHp: 2,
          speed: currentLevel().enemySpeed * 1.15,
          sway: 2,
          phase: rand(0, Math.PI * 2),
          shooter: true,
          elite: false,
          fireTimer: rand(0.6, 1.1),
          score: 45
        });
      }
    }
  }
}

function burst(x, y, color, count = 12, speed = 120) {
  for (let i = 0; i < count; i++) {
    const angle = rand(0, Math.PI * 2);
    const v = rand(speed * 0.25, speed);
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v,
      life: rand(0.28, 0.75),
      maxLife: 0.75,
      color,
      size: rand(1.5, 4.5)
    });
  }
}

function damagePlayer(amount = 1) {
  if (player.invincible > 0) return;
  player.hp -= amount;
  player.invincible = 1.1;
  burst(player.x, player.y, "#ff5d7a", 20, 180);
  playTone(180, 0.16, "sawtooth", 0.055);
  if (player.hp <= 0) endGame(false);
}

function endGame(victory) {
  state.mode = victory ? "victory" : "gameOver";
  state.best = Math.max(state.best, state.score);
  localStorage.setItem("skyChargeBest", String(state.best));
  showOverlay(
    victory ? "Mission Clear" : "Game Over",
    victory ? `三關 Boss 已全數擊破，分數 ${state.score}。` : `戰機被擊落，分數 ${state.score}。`,
    "Play Again"
  );
}

function advanceLevel() {
  if (state.levelIndex >= LEVELS.length - 1) {
    endGame(true);
    return;
  }
  state.levelIndex += 1;
  state.elapsed = 0;
  state.spawnTimer = 0;
  state.boss = null;
  state.bossAnnounced = false;
  state.enemies = [];
  state.enemyBullets = [];
  state.items = [];
  player.hp = Math.min(player.maxHp, player.hp + 1);
  player.items = Math.min(5, player.items + 1);
  player.invincible = 1.4;
  player.x = width() / 2;
  player.y = height() - 94;
}

function update(dt) {
  if (state.mode !== "playing") return;
  const level = currentLevel();
  state.elapsed += dt;
  state.bgScroll = (state.bgScroll + level.backgroundSpeed * dt) % height();
  state.cloudScroll += (level.backgroundSpeed + 28) * dt;
  player.invincible = Math.max(0, player.invincible - dt);
  player.itemCooldown = Math.max(0, player.itemCooldown - dt);
  player.chargeCooldown = Math.max(0, player.chargeCooldown - dt);
  player.rollTimer = Math.max(0, player.rollTimer - dt);

  updatePlayer(dt);
  updateClouds(dt);
  updateSpawns(dt);
  updateEnemies(dt);
  updateBoss(dt);
  updateBullets(dt);
  updateItems(dt);
  updateParticles(dt);
  checkCollisions();
}

function updatePlayer(dt) {
  let mx = 0;
  let my = 0;
  if (keys.has("arrowleft") || keys.has("a")) mx -= 1;
  if (keys.has("arrowright") || keys.has("d")) mx += 1;
  if (keys.has("arrowup") || keys.has("w")) my -= 1;
  if (keys.has("arrowdown") || keys.has("s")) my += 1;
  mx += touch.moveX;
  my += touch.moveY;
  const len = Math.hypot(mx, my) || 1;
  const chargingSlow = player.charging ? 0.76 : 1;
  player.x += (mx / len) * player.speed * chargingSlow * dt;
  player.y += (my / len) * player.speed * chargingSlow * dt;
  player.x = clamp(player.x, 26, width() - 26);
  player.y = clamp(player.y, 62, height() - 45);
  if (mx < -0.25 || mx > 0.25) player.rollTimer = 0.18;

  if (player.charging) {
    const held = (performance.now() - player.chargeStart) / 1000;
    player.lastChargeRatio = clamp(held / 2, 0, 1);
    if (Math.random() < 0.42) burst(player.x, player.y, player.lastChargeRatio > 0.96 ? "#ffef8b" : "#6df5ff", 1, 72);
  }
}

function updateClouds(dt) {
  for (const cloud of state.clouds) {
    cloud.y += cloud.speed * dt;
    if (cloud.y > height() + 90) {
      cloud.y = rand(-160, -60);
      cloud.x = rand(20, width() - 40);
    }
  }
}

function updateSpawns(dt) {
  const level = currentLevel();
  if (!state.boss && state.elapsed >= level.warmup) {
    spawnBoss();
    return;
  }
  if (state.boss) return;
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    spawnEnemy();
    if (Math.random() < 0.22 + state.levelIndex * 0.05) spawnEnemy();
    state.spawnTimer = level.spawnEvery;
  }
}

function updateEnemies(dt) {
  for (const enemy of state.enemies) {
    enemy.y += enemy.speed * dt;
    enemy.x += Math.sin(state.elapsed * enemy.sway + enemy.phase) * 42 * dt;
    enemy.fireTimer -= dt;
    if (enemy.shooter && enemy.fireTimer <= 0) {
      enemy.fireTimer = enemy.elite ? 0.9 : 1.55;
      fireEnemyBullet(enemy.x, enemy.y + 16, (player.x - enemy.x) * 0.14, 185 + state.levelIndex * 25, 5);
    }
  }
  for (const enemy of state.enemies) {
    if (enemy.y > height() + 50) damagePlayer(1);
  }
  state.enemies = state.enemies.filter((enemy) => enemy.y <= height() + 60 && enemy.hp > 0);
}

function updateBoss(dt) {
  const boss = state.boss;
  if (!boss) return;
  boss.hitFlash = Math.max(0, boss.hitFlash - dt);
  if (boss.entering) {
    boss.y += 42 * dt;
    if (boss.y >= 118) boss.entering = false;
  } else {
    boss.targetX = width() * 0.5 + Math.sin(state.elapsed * (0.55 + state.levelIndex * 0.18)) * width() * 0.24;
    boss.x += (boss.targetX - boss.x) * dt * 1.3;
    bossAttack(dt);
  }

  if (boss.hp <= 0) {
    burst(boss.x, boss.y, "#ffdb74", 90, 360);
    playTone(90, 0.28, "sawtooth", 0.07);
    playTone(260, 0.2, "triangle", 0.04);
    state.explosions.push({ x: boss.x, y: boss.y, r: 35, max: 310, life: 0.8 });
    state.score += 900 + state.levelIndex * 450;
    state.boss = null;
    state.levelTransitionTimer = 1.4;
    setTimeout(() => {
      if (state.mode === "playing") advanceLevel();
    }, 1100);
  }
}

function updateBullets(dt) {
  for (const b of state.playerBullets) {
    b.y += b.vy * dt;
  }
  for (const b of state.enemyBullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }
  state.playerBullets = state.playerBullets.filter((b) => b.y > -80);
  state.enemyBullets = state.enemyBullets.filter((b) => b.y < height() + 80 && b.x > -80 && b.x < width() + 80);
}

function updateItems(dt) {
  for (const item of state.items) {
    item.y += item.vy * dt;
    item.phase += dt * 5;
  }
  state.items = state.items.filter((item) => item.y < height() + 50);
}

function updateParticles(dt) {
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const ex of state.explosions) {
    ex.life -= dt;
    ex.r += (ex.max - ex.r) * dt * 4;
  }
  state.explosions = state.explosions.filter((ex) => ex.life > 0);
}

function dropItem(x, y) {
  if (Math.random() > 0.18) return;
  const types = ["bomb", "heal", "shield", "rapid", "charge"];
  state.items.push({ x, y, type: types[Math.floor(rand(0, types.length))], vy: 76, radius: 13, phase: 0 });
}

function applyPickup(item) {
  if (item.type === "heal") player.hp = Math.min(player.maxHp, player.hp + 1);
  if (item.type === "shield") player.invincible = 3.5;
  if (item.type === "bomb") player.items = Math.min(6, player.items + 1);
  if (item.type === "rapid") {
    for (let i = 0; i < 4; i++) setTimeout(() => firePlayerBullet("normal"), i * 120);
  }
  if (item.type === "charge") player.chargeCooldown = 0;
  burst(item.x, item.y, "#8ff7ff", 18, 140);
}

function checkCollisions() {
  for (const bullet of state.playerBullets) {
    for (const enemy of state.enemies) {
      if (dist(bullet, enemy) < bullet.radius + enemy.radius) {
        enemy.hp -= bullet.damage;
        bullet.pierce -= 1;
        bullet.y = bullet.pierce >= 0 ? bullet.y : -999;
        burst(enemy.x, enemy.y, "#6df5ff", 7, 95);
        if (enemy.hp <= 0) {
          state.score += enemy.score;
          dropItem(enemy.x, enemy.y);
          playTone(260, 0.055, "triangle", 0.024);
          state.explosions.push({ x: enemy.x, y: enemy.y, r: 6, max: 42, life: 0.38 });
        }
      }
    }
    if (state.boss && dist(bullet, state.boss) < bullet.radius + state.boss.radius) {
      state.boss.hp -= bullet.damage;
      state.boss.hitFlash = 0.12;
      bullet.pierce -= 1;
      bullet.y = bullet.pierce >= 0 ? bullet.y : -999;
      burst(bullet.x, bullet.y, "#ffec7f", 6, 105);
    }
  }

  for (const enemy of state.enemies) {
    if (dist(enemy, player) < enemy.radius + player.radius) {
      enemy.hp = 0;
      damagePlayer(1);
    }
  }

  if (state.boss && dist(state.boss, player) < state.boss.radius + player.radius) damagePlayer(2);

  for (const bullet of state.enemyBullets) {
    if (dist(bullet, player) < bullet.radius + player.radius) {
      bullet.y = height() + 999;
      damagePlayer(1);
    }
  }

  const picked = new Set();
  for (const item of state.items) {
    if (dist(item, player) < item.radius + player.radius + 4) {
      picked.add(item);
      applyPickup(item);
    }
  }
  state.items = state.items.filter((item) => !picked.has(item));
  state.playerBullets = state.playerBullets.filter((b) => b.y > -200);
}

function draw() {
  ctx.clearRect(0, 0, width(), height());
  drawBackground();
  drawItems();
  drawBullets();
  drawEnemies();
  drawBoss();
  drawPlayer();
  drawParticles();
  updateUi();
}

function drawBackground() {
  const w = width();
  const h = height();
  const city = images.get("city");
  if (city) {
    const scale = Math.max(w / city.width, h / city.height);
    const drawW = city.width * scale;
    const drawH = city.height * scale;
    const x = (w - drawW) / 2;
    const y = state.bgScroll % drawH;
    ctx.drawImage(city, x, y - drawH, drawW, drawH);
    ctx.drawImage(city, x, y, drawW, drawH);
  } else {
    const grd = ctx.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, "#08172b");
    grd.addColorStop(1, "#030711");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(106, 223, 255, 0.45)";
    for (let i = 0; i < 70; i++) {
      const x = (i * 73) % w;
      const y = (i * 131 + state.bgScroll * (1 + (i % 4) * 0.2)) % h;
      ctx.fillRect(x, y, 2, 10 + (i % 5) * 4);
    }
  }

  const cloudImage = images.get("clouds");
  for (const cloud of state.clouds) {
    ctx.globalAlpha = cloud.alpha;
    if (cloudImage) {
      const cols = manifest.backgrounds.clouds.columns || 3;
      const rows = manifest.backgrounds.clouds.rows || 2;
      const cellW = cloudImage.width / cols;
      const cellH = cloudImage.height / rows;
      const sx = (cloud.region % cols) * cellW;
      const sy = Math.floor(cloud.region / cols) * cellH;
      ctx.drawImage(cloudImage, sx, sy, cellW, cellH, cloud.x - cloud.w / 2, cloud.y - cloud.h / 2, cloud.w, cloud.h);
    } else {
      ctx.fillStyle = "#dff4ff";
      ctx.beginPath();
      ctx.ellipse(cloud.x, cloud.y, cloud.w / 2, cloud.h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function drawPlayer() {
  const image = images.get("player");
  const meta = manifest.sprites.player;
  const movingLeft = keys.has("arrowleft") || keys.has("a") || touch.moveX < -0.25;
  const movingRight = keys.has("arrowright") || keys.has("d") || touch.moveX > 0.25;
  let frame = movingLeft ? 0 : movingRight ? 1 : 2;
  if (player.rollTimer <= 0 && !movingLeft && !movingRight) frame = 2;

  if (player.invincible > 0 && Math.floor(performance.now() / 80) % 2 === 0) ctx.globalAlpha = 0.42;
  if (player.charging) {
    const r = 28 + player.lastChargeRatio * 36;
    ctx.strokeStyle = player.lastChargeRatio > 0.95 ? "rgba(255, 239, 123, 0.82)" : "rgba(109, 245, 255, 0.72)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(player.x, player.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (image) {
    ctx.drawImage(
      image,
      frame * meta.frameWidth,
      0,
      meta.frameWidth,
      meta.frameHeight,
      player.x - 36,
      player.y - 40,
      72,
      72
    );
  } else {
    ctx.fillStyle = "#dff7ff";
    ctx.beginPath();
    ctx.moveTo(player.x, player.y - 28);
    ctx.lineTo(player.x - 24, player.y + 24);
    ctx.lineTo(player.x, player.y + 12);
    ctx.lineTo(player.x + 24, player.y + 24);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawEnemies() {
  for (const enemy of state.enemies) {
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.fillStyle = enemy.elite ? "#cb53ff" : enemy.shooter ? "#ff5572" : "#ffb04b";
    ctx.strokeStyle = "#081018";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, enemy.radius + 8);
    ctx.lineTo(-enemy.radius, -enemy.radius * 0.7);
    ctx.lineTo(0, -enemy.radius * 0.2);
    ctx.lineTo(enemy.radius, -enemy.radius * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawBoss() {
  const boss = state.boss;
  if (!boss) return;
  const image = images.get(`boss-${boss.key}`);
  const frame = boss.hitFlash > 0 ? 2 : Math.floor(state.elapsed * 4) % 5 === 0 ? 1 : 0;
  const drawSize = boss.meta.frameWidth * boss.scale * (boss.key === "level3" ? 0.62 : 0.52);
  ctx.save();
  if (boss.hitFlash > 0) ctx.globalAlpha = 0.62;
  if (image) {
    ctx.drawImage(
      image,
      frame * boss.meta.frameWidth,
      0,
      boss.meta.frameWidth,
      boss.meta.frameHeight,
      boss.x - drawSize / 2,
      boss.y - drawSize / 2,
      drawSize,
      drawSize
    );
  } else {
    ctx.fillStyle = "#253547";
    ctx.strokeStyle = "#ff5377";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(boss.x, boss.y, boss.radius, boss.radius * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawBullets() {
  for (const b of state.playerBullets) {
    ctx.fillStyle = b.kind === "full" ? "#ffef72" : b.kind === "half" ? "#73faff" : "#9cf8ff";
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = b.kind === "normal" ? 8 : 20;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  for (const b of state.enemyBullets) {
    ctx.fillStyle = b.color;
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

function drawItems() {
  for (const item of state.items) {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.phase);
    ctx.fillStyle = item.type === "heal" ? "#75ff9c" : item.type === "shield" ? "#7bd0ff" : "#ffe16b";
    ctx.strokeStyle = "#08202c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(-10, -10, 20, 20);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawParticles() {
  for (const ex of state.explosions) {
    ctx.globalAlpha = clamp(ex.life * 2.2, 0, 1);
    ctx.strokeStyle = "#ffe174";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const p of state.particles) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function updateUi() {
  ui.score.textContent = String(state.score);
  ui.bestScore.textContent = String(Math.max(state.best, state.score));
  ui.level.textContent = String(state.levelIndex + 1);
  ui.hp.textContent = String(Math.max(0, player.hp));
  ui.items.textContent = String(player.items);
  ui.itemCooldown.textContent = player.itemCooldown > 0 ? `${player.itemCooldown.toFixed(1)}s` : "Ready";
  ui.stateBadge.textContent = state.mode === "playing" ? (state.boss ? "Boss" : "Flying") : state.mode;
  const chargePct = player.charging ? player.lastChargeRatio * 100 : player.chargeCooldown > 0 ? 0 : 0;
  ui.chargeFill.style.width = `${chargePct}%`;
  if (state.boss) {
    ui.bossPanel.style.display = "block";
    ui.bossFill.style.width = `${clamp((state.boss.hp / state.boss.maxHp) * 100, 0, 100)}%`;
  } else {
    ui.bossPanel.style.display = "none";
  }
}

function loop(time) {
  if (!state.lastTime) state.lastTime = time;
  const dt = Math.min(0.033, (time - state.lastTime) / 1000);
  state.lastTime = time;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

function togglePause() {
  if (state.mode === "playing") {
    state.mode = "paused";
    showOverlay("Paused", "任務暫停中。按 Start Mission 或 P 回到戰場。", "Resume");
  } else if (state.mode === "paused") {
    state.mode = "playing";
    ui.overlay.classList.add("hidden");
  }
}

window.addEventListener("resize", resizeCanvas);
window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(event.key.toLowerCase()) || event.code === "Space") {
    event.preventDefault();
  }
  if (event.code === "Space") startCharge();
  if (key === "e") useItem();
  if (key === "p") togglePause();
  keys.add(key);
});

window.addEventListener("keyup", (event) => {
  const key = event.key.toLowerCase();
  if (event.code === "Space") releaseCharge();
  keys.delete(key);
});

ui.startButton.addEventListener("click", () => {
  ensureAudio();
  if (state.mode === "paused") {
    state.mode = "playing";
    ui.overlay.classList.add("hidden");
  } else {
    resetGame();
  }
});

ui.soundToggle.addEventListener("click", toggleSound);

ui.touchShoot.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  touch.shootPointer = event.pointerId;
  ui.touchShoot.setPointerCapture(event.pointerId);
  startCharge();
});

ui.touchShoot.addEventListener("pointerup", (event) => {
  if (touch.shootPointer === event.pointerId) {
    touch.shootPointer = null;
    releaseCharge();
  }
});

ui.touchItem.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  useItem();
});

function updateStick(event) {
  const rect = ui.stickBase.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = event.clientX - cx;
  const dy = event.clientY - cy;
  const len = Math.hypot(dx, dy);
  const max = rect.width * 0.33;
  const nx = len > 0 ? dx / Math.max(max, len) : 0;
  const ny = len > 0 ? dy / Math.max(max, len) : 0;
  touch.moveX = clamp(nx, -1, 1);
  touch.moveY = clamp(ny, -1, 1);
  ui.stickKnob.style.transform = `translate(calc(-50% + ${touch.moveX * max}px), calc(-50% + ${touch.moveY * max}px))`;
}

ui.stickBase.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  touch.stickPointer = event.pointerId;
  ui.stickBase.setPointerCapture(event.pointerId);
  updateStick(event);
});

ui.stickBase.addEventListener("pointermove", (event) => {
  if (touch.stickPointer === event.pointerId) updateStick(event);
});

ui.stickBase.addEventListener("pointerup", (event) => {
  if (touch.stickPointer === event.pointerId) {
    touch.stickPointer = null;
    touch.moveX = 0;
    touch.moveY = 0;
    ui.stickKnob.style.transform = "translate(-50%, -50%)";
  }
});

async function boot() {
  resizeCanvas();
  await loadAssets();
  seedClouds();
  ui.bestScore.textContent = String(state.best);
  ui.soundToggle.textContent = audio.enabled ? "Sound On" : "Sound Off";
  showOverlay("Sky Charge Squadron", "三關 Boss 戰，E 丟道具，長按 Space 蓄力攻擊。", "Start Mission");
  requestAnimationFrame(loop);
}

window.__skyChargeDebug = () => ({
  mode: state.mode,
  level: state.levelIndex + 1,
  score: state.score,
  hp: player.hp,
  items: player.items,
  chargeRatio: player.lastChargeRatio,
  chargeCooldown: player.chargeCooldown,
  enemyCount: state.enemies.length,
  playerBulletCount: state.playerBullets.length,
  enemyBulletCount: state.enemyBullets.length,
  boss: state.boss ? {
    key: state.boss.key,
    hp: state.boss.hp,
    maxHp: state.boss.maxHp
  } : null,
  itemCooldown: player.itemCooldown,
  soundEnabled: audio.enabled,
  loadedImages: Array.from(images.keys())
});

boot();
