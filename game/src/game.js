// Twin Lanterns — Spot the Shift.
//
// Two pictures of the same lantern-lit night market sit side by side.
// The right-hand picture has quietly shifted: a lantern changed colour,
// a jar vanished, the cat moved. Click every difference in either panel
// before the lanterns burn down. Twelve campaign levels, an endless
// stream, and one daily puzzle seeded by the date.

import { makeLevel, drawPanel, roundRect, PANEL_W, PANEL_H } from "./scene.js";
import { dailySeed } from "./rng.js";
import {
  soundFound, soundMiss, soundHint, soundClick, soundWin, toggleMute, isMuted,
} from "./audio.js";

const W = 1280;
const H = 800;
const PANEL_Y = 172;
const LEFT_X = 36;
const RIGHT_X = W - 36 - PANEL_W;
const CAMPAIGN_LEVELS = 12;
const CLICK_RADIUS = 46;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusLine = document.getElementById("status");

const params = new URLSearchParams(location.search);
const shotMode = params.get("shot");

const game = {
  screen: "title",
  mode: "campaign",
  level: 1,
  seed: 7,
  data: null,
  found: 0,
  score: 0,
  combo: 0,
  bestCombo: 0,
  hints: 3,
  timeLeft: 0,
  elapsed: 0,
  misses: 0,
  rings: [],
  ripples: [],
  hintRing: null,
  shake: 0,
  message: "",
  messageUntil: 0,
  lastTick: performance.now(),
  finishedAt: 0,
};

function timeBudget(level) {
  return Math.max(75, 165 - level * 7);
}

function startLevel(mode, level, seed) {
  game.mode = mode;
  game.level = level;
  game.seed = seed;
  game.data = makeLevel(seed, level);
  game.found = 0;
  game.combo = 0;
  game.hints = 3;
  game.misses = 0;
  game.elapsed = 0;
  game.timeLeft = timeBudget(level);
  game.rings = [];
  game.ripples = [];
  game.hintRing = null;
  game.screen = "playing";
  announce(`Level ${level}. Find ${game.data.diffs.length} differences.`);
}

function startCampaign() {
  game.score = 0;
  game.bestCombo = 0;
  startLevel("campaign", 1, 7);
}

function startEndless() {
  game.score = 0;
  game.bestCombo = 0;
  startLevel("endless", 1, Math.floor(Math.random() * 100000) + 1);
}

function startDaily() {
  game.score = 0;
  game.bestCombo = 0;
  startLevel("daily", 6, dailySeed());
}

function remaining() {
  return game.data ? game.data.diffs.length - game.found : 0;
}

function announce(text) {
  statusLine.textContent = text;
}

function flashMessage(text, seconds = 1.6) {
  game.message = text;
  game.messageUntil = performance.now() / 1000 + seconds;
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

function toLogical(event) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / W, rect.height / H);
  const offsetX = (rect.width - W * scale) / 2;
  const offsetY = (rect.height - H * scale) / 2;
  return {
    x: (event.clientX - rect.left - offsetX) / scale,
    y: (event.clientY - rect.top - offsetY) / scale,
  };
}

const buttons = [];

function addButton(x, y, w, h, label, action, primary = false) {
  buttons.push({ x, y, w, h, label, action, primary });
}

canvas.addEventListener("pointerdown", (event) => {
  const point = toLogical(event);
  for (const button of buttons) {
    if (point.x >= button.x && point.x <= button.x + button.w &&
        point.y >= button.y && point.y <= button.y + button.h) {
      soundClick();
      button.action();
      return;
    }
  }
  if (game.screen !== "playing") return;
  const panel = panelAt(point);
  if (!panel) return;
  guess(panel.localX, panel.localY);
});

function panelAt(point) {
  if (point.y < PANEL_Y || point.y > PANEL_Y + PANEL_H) return null;
  if (point.x >= LEFT_X && point.x <= LEFT_X + PANEL_W) {
    return { side: "left", localX: point.x - LEFT_X, localY: point.y - PANEL_Y };
  }
  if (point.x >= RIGHT_X && point.x <= RIGHT_X + PANEL_W) {
    return { side: "right", localX: point.x - RIGHT_X, localY: point.y - PANEL_Y };
  }
  return null;
}

function guess(localX, localY) {
  const now = performance.now() / 1000;
  let nearest = null;
  let nearestDist = Infinity;
  for (const diff of game.data.diffs) {
    if (diff.found) continue;
    const dist = Math.hypot(diff.x - localX, diff.y - localY);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = diff;
    }
  }
  if (nearest && nearestDist <= CLICK_RADIUS) {
    nearest.found = true;
    game.found += 1;
    game.combo += 1;
    game.bestCombo = Math.max(game.bestCombo, game.combo);
    const points = 100 + (game.combo - 1) * 25;
    game.score += points;
    game.rings.push({ x: nearest.x, y: nearest.y, born: now, points });
    soundFound(game.combo);
    announce(`Found one. ${remaining()} remaining.`);
    if (remaining() === 0) completeLevel();
  } else {
    game.combo = 0;
    game.misses += 1;
    game.timeLeft = Math.max(0, game.timeLeft - 5);
    game.shake = 6;
    game.ripples.push({ x: localX, y: localY, born: now });
    soundMiss();
    flashMessage("Nothing shifted there  ·  −5s");
    announce(`Miss. ${remaining()} differences remain.`);
  }
}

function useHint() {
  if (game.screen !== "playing" || game.hints <= 0) return;
  const open = game.data.diffs.filter((d) => !d.found);
  if (!open.length) return;
  const diff = open[Math.floor(Math.random() * open.length)];
  game.hints -= 1;
  game.score = Math.max(0, game.score - 40);
  game.hintRing = { x: diff.x, y: diff.y, until: performance.now() / 1000 + 2.4 };
  soundHint();
  flashMessage("A lantern glows near one difference…");
}

function completeLevel() {
  const timeBonus = Math.round(game.timeLeft) * 4;
  game.score += timeBonus;
  game.finishedAt = performance.now() / 1000;
  soundWin();
  if (game.mode === "campaign" && game.level >= CAMPAIGN_LEVELS) {
    game.screen = "complete";
    announce(`Campaign complete. Final score ${game.score}.`);
  } else {
    game.screen = "levelDone";
    announce(`Level complete. Score ${game.score}.`);
  }
}

function nextLevel() {
  if (game.mode === "campaign") startLevel("campaign", game.level + 1, game.seed);
  else if (game.mode === "endless") {
    startLevel("endless", game.level + 1, Math.floor(Math.random() * 100000) + 1);
  } else startCampaign();
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (key === "m") {
    flashMessage(toggleMute() ? "Sound off" : "Sound on");
    return;
  }
  if (game.screen === "title") {
    if (key === "1" || key === "enter" || key === " ") startCampaign();
    if (key === "2") startEndless();
    if (key === "3") startDaily();
    return;
  }
  if (key === "h") useHint();
  if (key === "r" && game.data) startLevel(game.mode, game.level, game.seed);
  if (key === "escape") game.screen = "title";
  if ((key === "n" || key === "enter" || key === " ") &&
      (game.screen === "levelDone" || game.screen === "complete" || game.screen === "timeUp")) {
    if (game.screen === "levelDone") nextLevel();
    else startCampaign();
  }
});

// ---------------------------------------------------------------------------
// Frame loop
// ---------------------------------------------------------------------------

function frame(nowMs) {
  const now = nowMs / 1000;
  const dt = Math.min(0.05, now - game.lastTick / 1000);
  game.lastTick = nowMs;
  if (game.screen === "playing" && !shotMode) {
    game.elapsed += dt;
    game.timeLeft -= dt;
    if (game.timeLeft <= 0) {
      game.timeLeft = 0;
      game.screen = "timeUp";
      announce("The lanterns burned down.");
    }
  }
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 26);
  draw(now);
  requestAnimationFrame(frame);
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
}
window.addEventListener("resize", resize);
resize();

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

function draw(now) {
  buttons.length = 0;
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / W, rect.height / H) *
    (canvas.width / Math.max(1, rect.width));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#0d1026";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate((canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
  ctx.scale(scale, scale);
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  }
  paintBackdrop(now);
  if (game.screen === "title") drawTitle(now);
  else drawGame(now);
}

function paintBackdrop(now) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#171c40");
  grad.addColorStop(0.6, "#241d47");
  grad.addColorStop(1, "#150f2e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    const x = (i * 173) % W;
    const y = (i * 97) % 150;
    ctx.fillStyle = `rgba(255,244,200,${0.25 + 0.35 * Math.abs(Math.sin(now + i))})`;
    ctx.fillRect(x, y, 2, 2);
  }
}

function drawTitle(now) {
  // A live preview of a market panel behind the menu.
  if (!game.data) game.data = makeLevel(7, 4);
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.translate(W / 2 - PANEL_W / 2, 210);
  drawPanel(ctx, game.data, true, now);
  ctx.restore();
  const shade = ctx.createLinearGradient(0, 120, 0, H);
  shade.addColorStop(0, "rgba(13,16,38,0.25)");
  shade.addColorStop(1, "rgba(13,16,38,0.88)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffe9a8";
  ctx.font = "bold 92px Georgia, serif";
  ctx.fillText("Twin Lanterns", W / 2, 138);
  ctx.fillStyle = "#ffb84d";
  ctx.font = "italic 30px Georgia, serif";
  ctx.fillText("— spot the shift —", W / 2, 184);
  ctx.fillStyle = "#e8e3f5";
  ctx.font = "22px Georgia, serif";
  ctx.fillText("Two pictures of the same night market. One of them has quietly changed.", W / 2, 238);
  ctx.fillText("Click every difference, in either picture, before the lanterns burn down.", W / 2, 270);

  addButton(W / 2 - 190, 330, 380, 62, "🏮  Campaign · 12 levels", startCampaign, true);
  addButton(W / 2 - 190, 408, 380, 56, "∞  Endless market", startEndless);
  addButton(W / 2 - 190, 478, 380, 56, "☾  Today's daily puzzle", startDaily);
  drawButtons();

  ctx.fillStyle = "rgba(232,227,245,0.75)";
  ctx.font = "18px Georgia, serif";
  ctx.fillText("Mouse or touch to click a difference  ·  H for a hint  ·  R to restart  ·  M for sound", W / 2, 592);
  ctx.fillText("A wrong click costs 5 seconds. Streaks earn bonus points. Hints are precious: three per level.", W / 2, 622);
}

function drawGame(now) {
  drawHud(now);
  drawPanelFrame(LEFT_X, "The market as it was");
  drawPanelFrame(RIGHT_X, "The market as it is");
  for (const [x, mutated] of [[LEFT_X, false], [RIGHT_X, true]]) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, PANEL_Y, PANEL_W, PANEL_H);
    ctx.clip();
    ctx.translate(x, PANEL_Y);
    drawPanel(ctx, game.data, mutated, now);
    drawMarkers(now);
    ctx.restore();
  }
  drawFooter(now);
  if (game.screen === "levelDone") drawLevelDone(now);
  if (game.screen === "complete") drawComplete(now);
  if (game.screen === "timeUp") drawTimeUp(now);
}

function drawPanelFrame(x, caption) {
  ctx.fillStyle = "rgba(255,233,168,0.92)";
  ctx.font = "italic 19px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(caption, x + PANEL_W / 2, PANEL_Y - 14);
  ctx.strokeStyle = "#c9973f";
  ctx.lineWidth = 4;
  roundRect(ctx, x - 3, PANEL_Y - 3, PANEL_W + 6, PANEL_H + 6, 14);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,233,168,0.35)";
  ctx.lineWidth = 1.6;
  roundRect(ctx, x + 3, PANEL_Y + 3, PANEL_W - 6, PANEL_H - 6, 10);
  ctx.stroke();
}

function drawMarkers(now) {
  for (const diff of game.data.diffs) {
    if (!diff.found) continue;
    const pulse = 1 + Math.sin(now * 3 + diff.id) * 0.05;
    ctx.strokeStyle = "#7be0a3";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(diff.x, diff.y, 34 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(diff.x, diff.y, 39 * pulse, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const ring of game.rings) {
    const age = now - ring.born;
    if (age > 1.1) continue;
    ctx.globalAlpha = 1 - age / 1.1;
    ctx.strokeStyle = "#ffe066";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, 34 + age * 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ffe9a8";
    ctx.font = "bold 24px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(`+${ring.points}`, ring.x, ring.y - 48 - age * 26);
    ctx.globalAlpha = 1;
  }
  for (const ripple of game.ripples) {
    const age = now - ripple.born;
    if (age > 0.6) continue;
    ctx.globalAlpha = 1 - age / 0.6;
    ctx.strokeStyle = "#ff5d5d";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, 10 + age * 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (game.hintRing && now < game.hintRing.until) {
    const left = game.hintRing.until - now;
    ctx.globalAlpha = Math.min(1, left);
    ctx.strokeStyle = "#5dc8ff";
    ctx.lineWidth = 3.4;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(game.hintRing.x, game.hintRing.y, 78 + Math.sin(now * 5) * 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
}

function drawHud(now) {
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffe9a8";
  ctx.font = "bold 34px Georgia, serif";
  const modeName = { campaign: "Campaign", endless: "Endless", daily: "Daily" }[game.mode];
  ctx.fillText(`🏮 Twin Lanterns`, 36, 52);
  ctx.fillStyle = "#e8e3f5";
  ctx.font = "21px Georgia, serif";
  ctx.fillText(`${modeName} · Level ${game.level}`, 38, 84);

  // The counter the whole game turns on: how many differences remain.
  const total = game.data.diffs.length;
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(20,16,48,0.72)";
  roundRect(ctx, W / 2 - 215, 18, 430, 92, 16);
  ctx.fill();
  ctx.strokeStyle = "#c9973f";
  ctx.lineWidth = 2.4;
  roundRect(ctx, W / 2 - 215, 18, 430, 92, 16);
  ctx.stroke();
  for (let i = 0; i < total; i++) {
    const x = W / 2 - (total - 1) * 17 + i * 34;
    ctx.fillStyle = i < game.found ? "#7be0a3" : "rgba(255,233,168,0.28)";
    ctx.beginPath();
    ctx.ellipse(x, 48, 10, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    if (i < game.found) {
      ctx.strokeStyle = "#14532d";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(x - 5, 48); ctx.lineTo(x - 1, 53); ctx.lineTo(x + 6, 42);
      ctx.stroke();
    }
  }
  ctx.fillStyle = "#fff7e6";
  ctx.font = "bold 30px Georgia, serif";
  ctx.fillText(
    remaining() === 0 ? "All differences found!" :
      `${remaining()} difference${remaining() === 1 ? "" : "s"} remaining`,
    W / 2, 94);

  ctx.textAlign = "right";
  ctx.fillStyle = "#ffe9a8";
  ctx.font = "bold 32px Georgia, serif";
  ctx.fillText(`${game.score}`, W - 36, 52);
  ctx.fillStyle = "#e8e3f5";
  ctx.font = "19px Georgia, serif";
  ctx.fillText(game.combo > 1 ? `points · streak ×${game.combo}` : "points", W - 36, 82);

  // Lantern-burn timer bar.
  const frac = Math.max(0, game.timeLeft / timeBudget(game.level));
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  roundRect(ctx, 36, 118, W - 72, 14, 7);
  ctx.fill();
  const barGrad = ctx.createLinearGradient(36, 0, W - 36, 0);
  barGrad.addColorStop(0, frac < 0.22 ? "#ff5d5d" : "#ffb84d");
  barGrad.addColorStop(1, "#ffe066");
  ctx.fillStyle = barGrad;
  if (frac > 0) {
    roundRect(ctx, 36, 118, (W - 72) * frac, 14, 7);
    ctx.fill();
  }
  ctx.textAlign = "right";
  ctx.fillStyle = frac < 0.22 ? "#ff8f8f" : "#e8e3f5";
  ctx.font = "bold 19px Georgia, serif";
  ctx.fillText(`☾ ${Math.ceil(game.timeLeft)}s left`, W - 40, 152);
}

function drawFooter(now) {
  const y = PANEL_Y + PANEL_H + 18;
  addButton(36, y, 196, 48, `✦ Hint (${game.hints} left)`, useHint);
  addButton(246, y, 150, 48, "↺ Restart", () => startLevel(game.mode, game.level, game.seed));
  addButton(W - 186, y, 150, 48, "☰ Menu", () => { game.screen = "title"; });
  drawButtons();
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(232,227,245,0.85)";
  ctx.font = "18px Georgia, serif";
  const text = now < game.messageUntil ? game.message :
    "Click a difference in either picture.";
  ctx.fillText(text, W / 2 + 40, y + 30);
  ctx.fillStyle = "rgba(232,227,245,0.55)";
  ctx.font = "15px Georgia, serif";
  ctx.fillText(isMuted() ? "sound off (M)" : "colour · missing · moved · resized · mirrored · extra   —   H hint · R restart · M sound", W / 2 + 40, y + 56);
}

function drawButtons() {
  for (const button of buttons) {
    ctx.fillStyle = button.primary ? "#e4572e" : "rgba(43,42,85,0.92)";
    roundRect(ctx, button.x, button.y, button.w, button.h, 14);
    ctx.fill();
    ctx.strokeStyle = button.primary ? "#ffb84d" : "#c9973f";
    ctx.lineWidth = 2.2;
    roundRect(ctx, button.x, button.y, button.w, button.h, 14);
    ctx.stroke();
    ctx.fillStyle = "#fff7e6";
    ctx.font = `bold ${button.h > 58 ? 25 : 21}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(button.label, button.x + button.w / 2, button.y + button.h / 2 + 1);
    ctx.textBaseline = "alphabetic";
  }
}

function overlayCard(title, lines, buttonLabel, action) {
  ctx.fillStyle = "rgba(10,8,30,0.66)";
  ctx.fillRect(0, 0, W, H);
  const cardW = 620, cardH = 380;
  const x = W / 2 - cardW / 2, y = H / 2 - cardH / 2;
  ctx.fillStyle = "#241d47";
  roundRect(ctx, x, y, cardW, cardH, 22);
  ctx.fill();
  ctx.strokeStyle = "#c9973f";
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, cardW, cardH, 22);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffe9a8";
  ctx.font = "bold 46px Georgia, serif";
  ctx.fillText(title, W / 2, y + 78);
  ctx.fillStyle = "#e8e3f5";
  ctx.font = "23px Georgia, serif";
  lines.forEach((line, i) => ctx.fillText(line, W / 2, y + 136 + i * 38));
  addButton(W / 2 - 170, y + cardH - 92, 340, 60, buttonLabel, action, true);
  drawButtons();
}

function drawLevelDone() {
  overlayCard("🏮 Level lit!", [
    `Every difference found with ${Math.ceil(game.timeLeft)}s to spare.`,
    `Score ${game.score} · best streak ×${game.bestCombo} · ${game.misses} miss${game.misses === 1 ? "" : "es"}`,
    game.mode === "campaign"
      ? `Next: level ${game.level + 1} of ${CAMPAIGN_LEVELS}, ${game.level + 1 >= 7 ? "subtler shifts" : "more shifts"}.`
      : "The market reshuffles for another round.",
  ], game.mode === "daily" ? "Play the campaign" : "Next level  →", nextLevel);
}

function drawComplete() {
  overlayCard("🎉 Festival master!", [
    "All twelve levels of the twin market are lit.",
    `Final score ${game.score} · best streak ×${game.bestCombo}`,
    "Try the endless market, or today's daily puzzle.",
  ], "Play again", startCampaign);
}

function drawTimeUp() {
  // Reveal what was missed so the round still teaches the eye.
  overlayCard("☾ The lanterns dim…", [
    `${remaining()} difference${remaining() === 1 ? "" : "s"} stayed hidden this time.`,
    `Score ${game.score} · found ${game.found} of ${game.data.diffs.length}`,
    "The market keeps its secrets — for now.",
  ], "Try this level again", () => startLevel(game.mode, game.level, game.seed));
}

// ---------------------------------------------------------------------------
// Screenshot staging: ?shot=start|play|late|win&seed=N renders a fixed,
// representative moment for the entry screenshots.
// ---------------------------------------------------------------------------

function stageShot() {
  const seed = Number(params.get("seed") || 7);
  if (shotMode === "start") {
    game.data = makeLevel(seed, 4);
    game.screen = "title";
  } else if (shotMode === "play") {
    startLevel("campaign", 4, seed);
    game.score = 475;
    game.combo = 3;
    game.bestCombo = 3;
    game.timeLeft = 96;
    game.data.diffs.slice(0, 3).forEach((d) => { d.found = true; });
    game.found = 3;
  } else if (shotMode === "late") {
    startLevel("campaign", 10, seed + 3);
    game.score = 2380;
    game.combo = 5;
    game.bestCombo = 6;
    game.hints = 1;
    game.timeLeft = 61;
    game.data.diffs.slice(0, 5).forEach((d) => { d.found = true; });
    game.found = 5;
  } else if (shotMode === "win") {
    startLevel("campaign", 4, seed);
    game.score = 1240;
    game.bestCombo = 6;
    game.timeLeft = 58;
    game.data.diffs.forEach((d) => { d.found = true; });
    game.found = game.data.diffs.length;
    game.screen = "levelDone";
  }
}

if (shotMode) stageShot();
requestAnimationFrame(frame);
