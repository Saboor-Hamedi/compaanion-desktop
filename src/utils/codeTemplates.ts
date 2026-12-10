/**
 * @file src/utils/codeTemplates.ts
 * Starter HTML/CSS/JS templates and default constants for Companion Code Studio.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import type { StudioProjectFiles } from '../types/index.ts';

export type StudioFileKey = keyof StudioProjectFiles;

/** Default free playable preview duration (in seconds) for paid interactive products. */
export const DEFAULT_FREE_PREVIEW_SECONDS = 20;

/** Blank 3-file project state used when initializing a fresh Code Studio session. */
export const EMPTY_STUDIO_FILES: StudioProjectFiles = {
  html: '',
  css: '',
  js: '',
};

/** Built-in starter projects for quick game and interactive website prototyping. */
export const STARTER_TEMPLATES: Record<
  'game' | 'website',
  { label: string; files: StudioProjectFiles }
> = {
  game: {
    label: 'Arcade Canvas Starter',
    files: {
      html: `<div class="game-shell">
  <div class="hud">
    <span>Score: <strong id="score">0</strong></span>
    <button id="restartBtn" type="button">Restart</button>
  </div>
  <canvas id="game" width="640" height="360"></canvas>
  <p class="hint">Move with Arrow keys or drag/touch to catch the glowing orbs.</p>
</div>`,
      css: `* { box-sizing: border-box; }
html, body {
  margin: 0;
  height: 100%;
  background: #0b1020;
  color: #f8fafc;
  font-family: system-ui, -apple-system, sans-serif;
  display: grid;
  place-items: center;
}
.game-shell {
  width: min(94vw, 680px);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.hud {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 14px;
}
.hud button {
  background: #38bdf8;
  color: #082f49;
  border: none;
  border-radius: 6px;
  padding: 6px 12px;
  font-weight: 700;
  cursor: pointer;
}
canvas {
  width: 100%;
  height: auto;
  border-radius: 10px;
  background: radial-gradient(circle at top, #172554, #090d1a);
  border: 1px solid rgba(148, 163, 184, 0.25);
  touch-action: none;
}
.hint {
  margin: 0;
  font-size: 12px;
  color: #94a3b8;
  text-align: center;
}`,
      js: `const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const restartBtn = document.getElementById('restartBtn');

let player = { x: canvas.width / 2, y: canvas.height - 28, w: 84, h: 12 };
let orb = { x: 180, y: 20, r: 10, vy: 2.8 };
let keys = { left: false, right: false };
let score = 0;

function resetOrb() {
  orb.x = 24 + Math.random() * (canvas.width - 48);
  orb.y = -12;
  orb.vy = Math.min(7.5, 2.8 + score * 0.18);
}

function resetGame() {
  score = 0;
  scoreEl.textContent = '0';
  player.x = canvas.width / 2;
  resetOrb();
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = true;
  if (e.key === 'ArrowRight' || e.key === 'd') keys.right = true;
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd') keys.right = false;
});
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  player.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
});
restartBtn.addEventListener('click', resetGame);

function loop() {
  if (keys.left) player.x -= 6;
  if (keys.right) player.x += 6;
  player.x = Math.max(player.w / 2, Math.min(canvas.width - player.w / 2, player.x));

  orb.y += orb.vy;
  const hitY = orb.y + orb.r >= player.y && orb.y - orb.r <= player.y + player.h;
  const hitX = Math.abs(orb.x - player.x) <= player.w / 2 + orb.r;
  if (hitY && hitX) {
    score += 1;
    scoreEl.textContent = String(score);
    resetOrb();
  } else if (orb.y - orb.r > canvas.height) {
    resetOrb();
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(player.x - player.w / 2, player.y, player.w, player.h);

  requestAnimationFrame(loop);
}

resetGame();
loop();`,
    },
  },
  website: {
    label: 'Interactive Website Starter',
    files: {
      html: `<main class="page">
  <span class="badge">Interactive Demo</span>
  <h1>Build &amp; Ship Interactive Websites</h1>
  <p>Edit HTML, CSS, and JavaScript in separate tabs, then hit <strong>Preview Live Play</strong>.</p>
  <button id="actionBtn" type="button">Clicks: 0</button>
</main>`,
      css: `* { box-sizing: border-box; }
html, body {
  margin: 0;
  min-height: 100%;
  background: linear-gradient(140deg, #0f172a, #1e293b);
  color: #f8fafc;
  font-family: system-ui, -apple-system, sans-serif;
  display: grid;
  place-items: center;
  padding: 24px;
}
.page {
  max-width: 520px;
  text-align: center;
  padding: 32px;
  border-radius: 14px;
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.22);
}
.badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(56, 189, 248, 0.16);
  color: #38bdf8;
}
h1 { margin: 14px 0 8px; font-size: 26px; }
p { margin: 0 0 20px; color: #cbd5e1; line-height: 1.6; font-size: 14px; }
button {
  background: #38bdf8;
  color: #082f49;
  border: none;
  border-radius: 8px;
  padding: 10px 18px;
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
}`,
      js: `const btn = document.getElementById('actionBtn');
let count = 0;
btn.addEventListener('click', () => {
  count += 1;
  btn.textContent = 'Clicks: ' + count;
});`,
    },
  },
};
