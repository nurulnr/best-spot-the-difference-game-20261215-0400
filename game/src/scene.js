// The night-market scene generator and painter.
//
// A level is a list of objects placed on a 560x520 panel. The left panel
// draws the list as generated; the right panel draws the same list with a
// handful of mutations applied (a colour swapped, an object gone, one
// shifted, one resized, one mirrored, one extra). Those mutations are the
// differences the player hunts. Because both panels come from one list,
// the count of differences is exact by construction.

import { makeRng, range, pick, shuffle } from "./rng.js";

export const PANEL_W = 560;
export const PANEL_H = 520;

const LANTERN_COLORS = ["#ff5d5d", "#ffb84d", "#ffe066", "#7be0a3", "#5dc8ff", "#c792ff", "#ff8fd1"];
const AWNING_COLORS = ["#e4572e", "#2e86ab", "#f2b134", "#7fb069", "#9b5de5", "#ef476f"];
const WOOD = "#7a4a2b";
const WOOD_DARK = "#5b3620";

// ---------------------------------------------------------------------------
// Level generation
// ---------------------------------------------------------------------------

export function differencesForLevel(level) {
  return Math.min(3 + Math.floor((level - 1) * 0.7), 10);
}

export function makeLevel(seed, level) {
  const rng = makeRng(seed * 7919 + level * 104729);
  const objects = [];
  let id = 0;
  const add = (kind, x, y, s, extra = {}) =>
    objects.push({ id: id++, kind, x, y, s, flip: 1, ...extra });

  // Sky furniture: moon, stars, distant roofs.
  add("moon", range(rng, 430, 510), range(rng, 46, 78), range(rng, 24, 32));
  for (let i = 0; i < 26; i++) {
    add("star", range(rng, 14, PANEL_W - 14), range(rng, 12, 170), range(rng, 2.2, 4.6));
  }
  const roofCount = 5;
  for (let i = 0; i < roofCount; i++) {
    add("roof", 56 + i * 112 + range(rng, -8, 8), range(rng, 196, 222), range(rng, 0.9, 1.15),
      { color: pick(rng, ["#232946", "#1d2440", "#2a2f52"]) });
  }
  // Lit windows on the skyline.
  for (let i = 0; i < 14; i++) {
    add("window", range(rng, 20, PANEL_W - 20), range(rng, 150, 205), range(rng, 0.8, 1.2),
      { lit: rng() > 0.35 });
  }

  // Two strings of lanterns sagging across the market.
  for (const [baseY, sag] of [[96, 44], [158, 38]]) {
    const count = 7;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const x = 34 + t * (PANEL_W - 68);
      const y = baseY + Math.sin(t * Math.PI) * sag;
      add("lantern", x, y + 16, range(rng, 0.85, 1.15),
        { color: pick(rng, LANTERN_COLORS), round: rng() > 0.45 });
    }
  }

  // Market stalls along the street.
  const stallXs = [86, 214, 342, 470];
  for (const x of stallXs) {
    add("stall", x + range(rng, -6, 6), 392, range(rng, 0.94, 1.06),
      { color: pick(rng, AWNING_COLORS), goods: pick(rng, ["fruit", "jars", "cloth", "fish"]) });
  }
  // Crates, jars and plants between the stalls.
  for (const x of [30, 152, 280, 408, 532]) {
    const kind = pick(rng, ["crate", "jar", "plant", "barrel"]);
    add(kind, x + range(rng, -8, 8), range(rng, 448, 472), range(rng, 0.85, 1.15),
      { color: pick(rng, LANTERN_COLORS) });
  }
  // Signs hanging over the street.
  for (const x of [120, 300, 452]) {
    add("sign", x + range(rng, -10, 10), range(rng, 252, 272), range(rng, 0.9, 1.1),
      { glyph: pick(rng, ["茶", "麺", "灯", "魚", "花", "酒"]), color: pick(rng, AWNING_COLORS) });
  }
  // The resident cat, somewhere it can be spotted.
  add("cat", pick(rng, [64, 196, 330, 492]) + range(rng, -10, 10), pick(rng, [330, 452, 486]),
    range(rng, 0.9, 1.1), { color: pick(rng, ["#f4a259", "#e8e3d9", "#4a4e69"]) });
  // A boat on the canal at the bottom edge.
  add("boat", range(rng, 120, 440), 502, range(rng, 0.9, 1.1),
    { color: pick(rng, AWNING_COLORS) });
  // Paper umbrellas leaning by the stalls.
  for (const x of [168, 392]) {
    add("umbrella", x + range(rng, -12, 12), 430, range(rng, 0.9, 1.1),
      { color: pick(rng, LANTERN_COLORS) });
  }

  const diffs = chooseDifferences(rng, objects, differencesForLevel(level), level);
  return { seed, level, objects, diffs };
}

// Pick mutation targets that sit far enough apart that one click can never
// cover two differences, and prefer objects a player can actually see.
function chooseDifferences(rng, objects, wanted, level) {
  const kinds = ["recolor", "vanish", "shift", "resize", "mirror", "extra"];
  const subtle = level >= 7;
  const pool = shuffle(rng, objects.filter((o) => o.kind !== "star" || rng() > 0.6));
  const chosen = [];
  for (const obj of pool) {
    if (chosen.length >= wanted) break;
    if (chosen.some((d) => Math.hypot(d.x - obj.x, d.y - obj.y) < 78)) continue;
    let kind = pick(rng, kinds);
    if (obj.kind === "star" || obj.kind === "window") kind = pick(rng, ["vanish", "resize", "recolor"]);
    if (obj.kind === "moon") kind = pick(rng, ["resize", "shift", "vanish"]);
    if (obj.kind === "roof") kind = pick(rng, ["recolor", "shift"]);
    const diff = { id: chosen.length, targetId: obj.id, kind, x: obj.x, y: obj.y, found: false };
    if (kind === "recolor") {
      const palette = obj.kind === "lantern" || obj.kind === "umbrella" ? LANTERN_COLORS : AWNING_COLORS;
      diff.color = pick(rng, palette.filter((c) => c !== obj.color));
      if (subtle && obj.color) diff.color = shadeShift(obj.color);
    }
    if (kind === "shift") {
      const step = subtle ? 13 : 22;
      diff.dx = (rng() > 0.5 ? 1 : -1) * step;
      diff.dy = (rng() > 0.5 ? 1 : -1) * step * 0.6;
      diff.x += diff.dx / 2;
      diff.y += diff.dy / 2;
    }
    if (kind === "resize") diff.factor = subtle ? pick(rng, [0.78, 1.26]) : pick(rng, [0.62, 1.45]);
    if (kind === "extra") {
      diff.extraKind = pick(rng, ["lantern", "jar", "plant", "crate"]);
      diff.color = pick(rng, LANTERN_COLORS);
      diff.x = Math.min(PANEL_W - 36, Math.max(36, obj.x + range(rng, -46, 46)));
      diff.y = Math.min(PANEL_H - 40, Math.max(70, obj.y + range(rng, -30, 30)));
    }
    chosen.push(diff);
  }
  return chosen;
}

function shadeShift(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) + 46);
  const g = Math.max(0, ((n >> 8) & 255) - 38);
  const b = Math.min(255, (n & 255) + 30);
  return `rgb(${r},${g},${b})`;
}

// ---------------------------------------------------------------------------
// Painting. drawPanel paints one side; `mutated` applies the differences.
// ---------------------------------------------------------------------------

export function drawPanel(ctx, levelData, mutated, time) {
  paintSky(ctx, time);
  const byId = new Map(levelData.diffs.map((d) => [d.targetId, d]));
  const sorted = levelData.objects.slice().sort((a, b) => layerOf(a) - layerOf(b));
  for (const obj of sorted) {
    const diff = mutated ? byId.get(obj.id) : null;
    if (diff && diff.kind === "vanish") continue;
    const view = { ...obj };
    if (diff) {
      if (diff.kind === "recolor") view.color = diff.color;
      if (diff.kind === "shift") { view.x += diff.dx; view.y += diff.dy; }
      if (diff.kind === "resize") view.s *= diff.factor;
      if (diff.kind === "mirror") view.flip = -1;
    }
    paintObject(ctx, view, time);
  }
  if (mutated) {
    for (const diff of levelData.diffs) {
      if (diff.kind !== "extra") continue;
      paintObject(ctx, {
        kind: diff.extraKind, x: diff.x, y: diff.y, s: 1, flip: 1, color: diff.color, round: true,
      }, time);
    }
  }
  paintForeground(ctx, time);
}

function layerOf(obj) {
  const order = { star: 0, moon: 1, roof: 2, window: 3, sign: 4, lantern: 5, stall: 6,
    umbrella: 7, crate: 8, jar: 8, plant: 8, barrel: 8, cat: 9, boat: 10 };
  return order[obj.kind] ?? 6;
}

function paintSky(ctx, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, PANEL_H);
  grad.addColorStop(0, "#141a3d");
  grad.addColorStop(0.45, "#2b2a55");
  grad.addColorStop(0.72, "#4a3566");
  grad.addColorStop(1, "#2e2440");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, PANEL_W, PANEL_H);
  // Lantern strings (the wires; the lanterns themselves are objects).
  ctx.strokeStyle = "rgba(10,10,24,0.85)";
  ctx.lineWidth = 2;
  for (const [baseY, sag] of [[96, 44], [158, 38]]) {
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = 20 + t * (PANEL_W - 40);
      const y = baseY + Math.sin(t * Math.PI) * sag;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Street and canal.
  ctx.fillStyle = "#3a2c46";
  ctx.fillRect(0, 428, PANEL_W, 62);
  ctx.fillStyle = "rgba(255,200,120,0.10)";
  for (let i = 0; i < 9; i++) ctx.fillRect(18 + i * 62, 456, 34, 4);
  const water = ctx.createLinearGradient(0, 490, 0, PANEL_H);
  water.addColorStop(0, "#1d2b52");
  water.addColorStop(1, "#121c3a");
  ctx.fillStyle = water;
  ctx.fillRect(0, 490, PANEL_W, PANEL_H - 490);
  ctx.strokeStyle = "rgba(140,190,255,0.35)";
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 7; i++) {
    const y = 498 + i * 3.4;
    const drift = Math.sin(time * 0.7 + i * 1.7) * 6;
    ctx.beginPath();
    ctx.moveTo(24 + i * 74 + drift, y);
    ctx.lineTo(62 + i * 74 + drift, y);
    ctx.stroke();
  }
}

function paintForeground(ctx, time) {
  // Soft vignette so the panel reads as one picture.
  const grad = ctx.createRadialGradient(PANEL_W / 2, PANEL_H / 2, PANEL_H * 0.42,
    PANEL_W / 2, PANEL_H / 2, PANEL_H * 0.86);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(5,4,18,0.38)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, PANEL_W, PANEL_H);
}

function paintObject(ctx, o, time) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.scale(o.s * (o.flip || 1), o.s);
  const painters = {
    star: paintStar, moon: paintMoon, roof: paintRoof, window: paintWindow,
    lantern: paintLantern, stall: paintStall, crate: paintCrate, jar: paintJar,
    plant: paintPlant, barrel: paintBarrel, sign: paintSign, cat: paintCat,
    boat: paintBoat, umbrella: paintUmbrella,
  };
  (painters[o.kind] || paintCrate)(ctx, o, time);
  ctx.restore();
}

function paintStar(ctx, o, time) {
  const twinkle = 0.75 + 0.25 * Math.sin(time * 2.4 + o.x);
  ctx.fillStyle = `rgba(255,244,200,${twinkle})`;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    // Unit space: paintObject already scaled by o.s (the star's size).
    const r = i % 2 === 0 ? 2.4 : 1;
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function paintMoon(ctx, o) {
  // o.s is the moon's radius in panel pixels; the painter works in unit
  // space because paintObject already scaled by o.s, so divide it back out.
  const r = 1;
  const glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.6);
  glow.addColorStop(0, "rgba(255,240,190,0.5)");
  glow.addColorStop(1, "rgba(255,240,190,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, r * 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#f7ead0";
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(210,190,150,0.55)";
  for (const [x, y, cr] of [[-0.3, -0.2, 0.18], [0.25, 0.3, 0.13], [0.05, -0.45, 0.1]]) {
    ctx.beginPath(); ctx.arc(x * r, y * r, cr * r, 0, Math.PI * 2); ctx.fill();
  }
}

function paintRoof(ctx, o) {
  ctx.fillStyle = o.color;
  ctx.fillRect(-52, -6, 104, 34);
  ctx.beginPath();
  ctx.moveTo(-60, -4); ctx.lineTo(0, -34); ctx.lineTo(60, -4);
  ctx.closePath();
  ctx.fillStyle = "#171d38";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,190,110,0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-60, -4); ctx.lineTo(0, -34); ctx.lineTo(60, -4); ctx.stroke();
}

function paintWindow(ctx, o) {
  ctx.fillStyle = o.lit ? (o.color || "#ffd98a") : "#232946";
  ctx.fillRect(-6, -8, 12, 16);
  ctx.strokeStyle = "rgba(0,0,0,0.5)";
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-6, -8, 12, 16);
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 8); ctx.stroke();
}

function paintLantern(ctx, o, time) {
  const sway = Math.sin(time * 1.3 + o.x * 0.05) * 0.05;
  ctx.rotate(sway);
  ctx.strokeStyle = "rgba(10,10,24,0.9)";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(0, -14); ctx.stroke();
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 40);
  glow.addColorStop(0, "rgba(255,214,140,0.55)");
  glow.addColorStop(1, "rgba(255,214,140,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, 40, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = o.color || "#ffb84d";
  ctx.beginPath();
  if (o.round) ctx.ellipse(0, 0, 17, 15, 0, 0, Math.PI * 2);
  else ctx.ellipse(0, 0, 12, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(90,30,10,0.45)";
  ctx.lineWidth = 1.4;
  for (const t of [-0.55, 0, 0.55]) {
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.abs(t) * 17 + 3, o.round ? 15 : 19, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#8a5a1e";
  ctx.fillRect(-7, -18, 14, 4);
  ctx.fillRect(-7, 14, 14, 4);
  ctx.strokeStyle = "#e4572e";
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(0, 18); ctx.lineTo(0, 30); ctx.stroke();
}

function paintStall(ctx, o) {
  // Counter and posts.
  ctx.fillStyle = WOOD;
  ctx.fillRect(-52, 6, 104, 34);
  ctx.fillStyle = WOOD_DARK;
  ctx.fillRect(-52, 6, 104, 7);
  ctx.fillRect(-56, -44, 6, 84);
  ctx.fillRect(50, -44, 6, 84);
  // Striped awning.
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 === 0 ? o.color : "#f6ead8";
    ctx.beginPath();
    ctx.moveTo(-62 + i * 21, -44);
    ctx.lineTo(-41 + i * 21, -44);
    ctx.lineTo(-36 + i * 21, -66);
    ctx.lineTo(-57 + i * 21, -66);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(-62, -46, 126, 5);
  // Goods on the counter.
  if (o.goods === "fruit") {
    const cols = ["#ff8c42", "#ffd23f", "#ef476f", "#7fb069"];
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = cols[i % 4];
      ctx.beginPath();
      ctx.arc(-40 + i * 11.5, -2 - (i % 2) * 7, 6.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (o.goods === "jars") {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = ["#5dc8ff", "#c792ff", "#7be0a3", "#ffb84d", "#ff8fd1"][i];
      ctx.fillRect(-42 + i * 19, -18, 13, 20);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(-40 + i * 19, -18, 4, 20);
    }
  } else if (o.goods === "cloth") {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = ["#ef476f", "#2e86ab", "#f2b134", "#9b5de5"][i];
      ctx.fillRect(-44 + i * 23, -14, 19, 16);
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fillRect(-44 + i * 23, -14, 19, 4);
    }
  } else {
    ctx.fillStyle = "#a8dadc";
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(-36 + i * 24, -6);
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(10, 0); ctx.lineTo(17, -5); ctx.lineTo(17, 5);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  // Hanging bulb under the awning.
  ctx.fillStyle = "#ffe9a8";
  ctx.beginPath(); ctx.arc(0, -34, 5, 0, Math.PI * 2); ctx.fill();
}

function paintCrate(ctx, o) {
  ctx.fillStyle = "#9a6a3f";
  ctx.fillRect(-20, -18, 40, 36);
  ctx.strokeStyle = WOOD_DARK;
  ctx.lineWidth = 3;
  ctx.strokeRect(-20, -18, 40, 36);
  ctx.beginPath();
  ctx.moveTo(-20, -18); ctx.lineTo(20, 18);
  ctx.moveTo(20, -18); ctx.lineTo(-20, 18);
  ctx.stroke();
  if (o.color) {
    ctx.fillStyle = o.color;
    ctx.beginPath(); ctx.arc(-8, -22, 7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(7, -24, 7, 0, Math.PI * 2); ctx.fill();
  }
}

function paintJar(ctx, o) {
  ctx.fillStyle = o.color || "#5dc8ff";
  ctx.beginPath();
  ctx.moveTo(-9, -24); ctx.lineTo(9, -24); ctx.lineTo(15, -6);
  ctx.quadraticCurveTo(17, 14, 9, 20);
  ctx.lineTo(-9, 20);
  ctx.quadraticCurveTo(-17, 14, -15, -6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.fillRect(-11, -14, 5, 26);
  ctx.fillStyle = "#8a5a1e";
  ctx.fillRect(-10, -29, 20, 6);
}

function paintPlant(ctx) {
  ctx.fillStyle = "#b5542d";
  ctx.beginPath();
  ctx.moveTo(-14, 2); ctx.lineTo(14, 2); ctx.lineTo(10, 22); ctx.lineTo(-10, 22);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#3f7d44";
  ctx.lineWidth = 3.4;
  for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) {
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.quadraticCurveTo(Math.sin(a) * 16, -14, Math.sin(a) * 24, -26 + Math.abs(a) * 8);
    ctx.stroke();
  }
  ctx.fillStyle = "#7fb069";
  for (const [x, y] of [[-20, -20], [0, -30], [20, -20], [-11, -27], [12, -28]]) {
    ctx.beginPath(); ctx.ellipse(x, y, 7, 4, x * 0.04, 0, Math.PI * 2); ctx.fill();
  }
}

function paintBarrel(ctx) {
  ctx.fillStyle = "#8a5a33";
  ctx.beginPath();
  ctx.moveTo(-15, -22); ctx.lineTo(15, -22);
  ctx.quadraticCurveTo(20, 0, 15, 22);
  ctx.lineTo(-15, 22);
  ctx.quadraticCurveTo(-20, 0, -15, -22);
  ctx.fill();
  ctx.strokeStyle = "#4c4c55";
  ctx.lineWidth = 3.4;
  for (const y of [-14, 0, 14]) {
    ctx.beginPath(); ctx.moveTo(-17, y); ctx.lineTo(17, y); ctx.stroke();
  }
}

function paintSign(ctx, o) {
  ctx.strokeStyle = "rgba(10,10,24,0.9)";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-16, -34); ctx.lineTo(-16, -20);
  ctx.moveTo(16, -34); ctx.lineTo(16, -20);
  ctx.stroke();
  ctx.fillStyle = o.color || "#e4572e";
  roundRect(ctx, -24, -20, 48, 46, 6);
  ctx.fill();
  ctx.strokeStyle = "#f6ead8";
  ctx.lineWidth = 2.4;
  roundRect(ctx, -19, -15, 38, 36, 4);
  ctx.stroke();
  ctx.fillStyle = "#fff7e6";
  ctx.font = "bold 30px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(o.glyph || "灯", 0, 4);
}

function paintCat(ctx, o, time) {
  const tail = Math.sin(time * 2.2 + o.x) * 0.35;
  ctx.fillStyle = o.color || "#f4a259";
  ctx.beginPath(); ctx.ellipse(0, 6, 17, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(14, -4, 9.5, 0, Math.PI * 2); ctx.fill();
  for (const dx of [8, 19]) {
    ctx.beginPath();
    ctx.moveTo(dx - 4, -11); ctx.lineTo(dx, -20); ctx.lineTo(dx + 4, -11);
    ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = o.color || "#f4a259";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-15, 8);
  ctx.quadraticCurveTo(-26, 2, -24 + Math.sin(tail) * 6, -14);
  ctx.stroke();
  ctx.fillStyle = "#23202b";
  ctx.beginPath(); ctx.arc(17.5, -5, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(35,32,43,0.6)";
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(20, -1); ctx.lineTo(27, -2); ctx.stroke();
}

function paintBoat(ctx, o, time) {
  const bob = Math.sin(time * 1.4 + o.x * 0.03) * 1.6;
  ctx.translate(0, bob);
  ctx.fillStyle = WOOD_DARK;
  ctx.beginPath();
  ctx.moveTo(-46, -6); ctx.lineTo(46, -6); ctx.lineTo(34, 8); ctx.lineTo(-34, 8);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = o.color || "#2e86ab";
  ctx.beginPath();
  ctx.moveTo(-30, -6); ctx.lineTo(30, -6); ctx.lineTo(20, -24); ctx.lineTo(-20, -24);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffe9a8";
  ctx.beginPath(); ctx.arc(38, -14, 5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(10,10,24,0.8)";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(38, -24); ctx.lineTo(38, -8); ctx.stroke();
}

function paintUmbrella(ctx, o) {
  ctx.rotate(0.32);
  ctx.strokeStyle = WOOD_DARK;
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(0, 26); ctx.lineTo(0, -16); ctx.stroke();
  ctx.fillStyle = o.color || "#ff8fd1";
  ctx.beginPath();
  ctx.moveTo(-34, -8);
  ctx.quadraticCurveTo(0, -44, 34, -8);
  ctx.quadraticCurveTo(22, -16, 11, -8);
  ctx.quadraticCurveTo(0, -16, -11, -8);
  ctx.quadraticCurveTo(-22, -16, -34, -8);
  ctx.fill();
  ctx.strokeStyle = "rgba(90,30,10,0.4)";
  ctx.lineWidth = 1.6;
  for (const x of [-22, 0, 22]) {
    ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(x, -10); ctx.stroke();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
