import { createRenderer, parseConfig, stepPointer, IDLE_POINTER } from "./hazeglow.js";

// The gradient. Design another at https://hazeglow.dev/generator and paste its config here.
var config = parseConfig({
  version: 1, shape: "mesh", seed: 2026, softness: .9, warp: .32, warpScale: .8, grain: .2,
  motion: "drift", speed: .9, loop: 0, hover: .35, hoverMode: "pull", effect: "none",
  palette: ["#b9c4bb", "#5d8472", "#24342c", "#d9a766"], background: "#5b7668",
  mesh: [[0, 0, "#54776a"], [.3, .1, "#3f6d5a"], [.52, 0, "#5a6f58"], [.84, .1, "#dcaa73"], [1, 0, "#b97f45"], [.98, .46, "#1a2621"], [.5, .45, "#38544a"], [0, .5, "#5f8072"], [.14, 1, "#8fa398"], [.55, 1, "#56705f"], [.95, 1, "#a98456"]]
});

var still = matchMedia("(prefers-reduced-motion: reduce)");
var clamp = function (v) { return Math.min(Math.max(v, 0), 1); };

document.querySelectorAll("[data-haze]").forEach(haze);
document.querySelectorAll("[data-track]").forEach(track);
function bar() { document.body.classList.toggle("scrolled", scrollY > 24); }
addEventListener("scroll", bar, { passive: true }); bar();

// Calls draw every frame while el is on screen, or once per scroll or resize if the visitor prefers less motion.
// The pointer is null, or [x, y] inside el.
function animate(el, area, size, draw) {
  var seen = false, busy = false, last = 0, time = 8, pointer = null;
  function step(now) {
    var dt = Math.min((now - last) / 1000, .1); last = now;
    if (!still.matches) time += dt;
    draw(time, dt, still.matches ? null : pointer);
  }
  function loop(now) { busy = seen && !still.matches; if (busy) { step(now); requestAnimationFrame(loop); } }
  function wake() { if (still.matches) step(performance.now()); else if (!busy) { busy = true; requestAnimationFrame(loop); } }
  area.addEventListener("pointermove", function (e) { var r = el.getBoundingClientRect(); pointer = [e.clientX - r.left, e.clientY - r.top]; });
  area.addEventListener("pointerleave", function () { pointer = null; });
  new ResizeObserver(function () { size(); step(performance.now()); }).observe(el);
  new IntersectionObserver(function (e) { seen = e[0].isIntersecting; if (seen) wake(); }).observe(el);
  still.addEventListener("change", wake);
  addEventListener("scroll", function () { if (still.matches && seen) step(performance.now()); }, { passive: true });
}

function haze(frame) {
  var canvas = frame.querySelector("canvas"), glow = createRenderer(canvas), pull = IDLE_POINTER, slow = 0;
  // no graphics chip, or it gave up: the CSS gradient underneath takes over
  canvas.hidden = !glow;
  if (!glow) return;
  canvas.addEventListener("webglcontextlost", function () { glow = null; canvas.hidden = true; });
  animate(frame, document.documentElement, function () {
    if (!glow) return;
    var w = frame.clientWidth, h = frame.clientHeight, k = Math.min(devicePixelRatio || 1, 1.5, glow.maxSize / Math.max(w, h));
    glow.resize(Math.round(w * k), Math.round(h * k));
  }, function (time, dt, pointer) {
    pull = stepPointer(pull, pointer ? { x: pointer[0] / frame.clientWidth, y: pointer[1] / frame.clientHeight, inside: true } : { x: pull.x, y: pull.y, inside: false }, dt);
    slow = dt >= .1 ? slow + 1 : 0;
    if (glow && slow < 12) glow.render(config, time * config.speed, pull); // a struggling device keeps the last frame
  });
}

// Five lanes that wind past every card and fill as you scroll, with the car leading the middle one
function track(host) {
  var canvas = host.querySelector(".traces"), ctx = canvas.getContext("2d");
  var world = host.classList.contains("world");
  var car = host.querySelector(".car"), title = host.querySelector(".title"), cards = [].slice.call(host.querySelectorAll(".card"));
  var W, H, VH, lanes, spurs, hole, rows, small, gap, finish, power = 0, intro = 0;
  var icons = [].map.call(host.querySelectorAll("[data-at]"), function (el, i) {
    var a = el.dataset.at.split(" ").map(Number), box = el.viewBox.baseVal;
    return { el: el, x: a[0], y: a[1], depth: a[2], size: a[3], row: el.dataset.row, wide: box.width / box.height, seed: i * 2.4, dx: 0, dy: 0 };
  });

  // the same corners, moved sideways by o
  function beside(pts, o) {
    return pts.map(function (p, i) {
      var a = pts[i - 1] || p, b = pts[i + 1] || p, u = unit(a, p), v = unit(p, b);
      if (!i) u = v; if (i === pts.length - 1) v = u;
      var nx = u[1] + v[1], ny = -u[0] - v[0], k = o / (1 + u[0] * v[0] + u[1] * v[1]);
      return [p[0] + nx * k, p[1] + ny * k];
    });
  }
  function unit(a, b) { var d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; }

  // corners → a line with rounded bends. "key" is how much scrolling it takes to get there: down counts fully, sideways a little.
  function lane(pts, r, color, lag, w, pad) {
    var out = [pts[0]], len = [0], key = [0], path = new Path2D();
    for (var i = 1; i < pts.length - 1; i++) {
      var p = pts[i], a = unit(p, pts[i - 1]), b = unit(p, pts[i + 1]);
      var t = Math.min(r, Math.hypot(pts[i - 1][0] - p[0], pts[i - 1][1] - p[1]) / 2, Math.hypot(pts[i + 1][0] - p[0], pts[i + 1][1] - p[1]) / 2);
      for (var j = 0; j <= 12; j++) { var u = j / 12, v = 1 - u; out.push([p[0] + a[0] * t * v * v + b[0] * t * u * u, p[1] + a[1] * t * v * v + b[1] * t * u * u]); }
    }
    out.push(pts[pts.length - 1]);
    out.forEach(function (q, i) {
      if (!i) return path.moveTo(q[0], q[1]);
      var dx = q[0] - out[i - 1][0], dy = q[1] - out[i - 1][1];
      len.push(len[i - 1] + Math.hypot(dx, dy)); key.push(key[i - 1] + Math.abs(dy) + Math.abs(dx) * .3); path.lineTo(q[0], q[1]);
    });
    return { pts: out, len: len, key: key, total: len[len.length - 1], keys: key[key.length - 1], path: path, color: color, lag: lag, w: w, pad: pad };
  }
  function find(list, v) { var a = 1, b = list.length - 1; while (a < b) { var m = (a + b) >> 1; if (list[m] < v) a = m + 1; else b = m; } return [a, clamp((v - list[a - 1]) / (list[a] - list[a - 1] || 1))]; }
  function at(l, d) { var f = find(l.len, d), a = l.pts[f[0] - 1], b = l.pts[f[0]]; return [a[0] + (b[0] - a[0]) * f[1], a[1] + (b[1] - a[1]) * f[1]]; }
  function reach(l, k) { var f = find(l.key, k); return l.len[f[0] - 1] + (l.len[f[0]] - l.len[f[0] - 1]) * f[1]; }

  function size() {
    W = host.clientWidth; H = host.clientHeight; VH = world ? title.offsetHeight : H; small = W < 700; gap = small ? 6 : 17;
    var d = Math.min(devicePixelRatio || 1, 2, Math.sqrt(10e6 / (W * H))); // stay inside iPhone's canvas limit
    canvas.width = Math.round(W * d); canvas.height = Math.round(H * d); ctx.setTransform(d, 0, 0, d, 0, 0);
    var gold = "#ffcf66", mint = "#7dffb8", white = "#ffffff", s = small ? .6 : 1, round = small ? 40 : 90, X = W * (small ? .56 : .66);
    var L = small ? 34 : Math.max(W * .15, 215), R = small ? W - 34 : W * .87, main, top = host.getBoundingClientRect();
    rows = cards.map(function (c) { var r = c.getBoundingClientRect(), y = r.top - top.top; return { l: r.left - top.left, r: r.right - top.left, y: y, h: r.height, mid: y + r.height / 2 }; });

    if (world) {
      var cut = small ? W * .2 : Math.min(VH * .3, W * .16), base = VH * (small ? .92 : .9), x = small ? R : W * .72;
      main = [small ? [-60, 60] : [L, -30], [L, small ? 154 : 20], [L, base - cut], [L + cut, base]];
      rows.forEach(function (row, i) {
        // run down the open side of this card, then cross under it to the other side
        var next = rows[i + 1], y = next ? (row.y + row.h + next.y) / 2 : row.y + row.h + (H - row.y - row.h) * .36;
        var before = main[main.length - 1], c = Math.min(small ? 46 : 95, (y - before[1]) / 3), dir = Math.sign(x - before[0]), to = next ? (i % 2 ? (small ? R : W * .72) : (small ? L : W * .28)) : W / 2, on = Math.sign(to - x);
        main.push([x - dir * c, before[1]], [x, before[1] + c], [x, y - c], [x + on * c, y]);
        x = to;
      });
      var c = small ? 40 : 80, last = main[main.length - 1];
      finish = H - (small ? 84 : 104);
      main.push([x - Math.sign(x - last[0]) * c, last[1]], [x, last[1] + c], [x, finish]);
    } else {
      main = [[-20, H * .45], [W * .05, H * .45], [W * .05 + H * .42, H * .87], [W * .95 - H * .42, H * .87], [W * .95, H * .45], [W + 20, H * .45]];
      if (small) main = [[-20, H * .74], [W * .1, H * .74], [W * .1 + H * .14, H * .88], [W * .9 - H * .14, H * .88], [W * .9, H * .74], [W + 20, H * .74]];
      round = 50; gap = small ? 6 : 11;
    }
    lanes = [mint, white, gold, white, mint].map(function (color, k) { return lane(beside(main, (k - 2) * gap), round, color, [70, 26, 0, 48, 95][k], k === 2 ? 3.2 : 2.2); });

    // short tracks that end in a pad, one of them reaching for each card
    spurs = [];
    if (world) [mint, gold, mint].forEach(function (color, k) {
      var o = k * gap;
      spurs.push(lane([[X + o, -20], [X + o, VH * .07 - .41 * o], [X + o + 70 * s, VH * .07 - .41 * o + 70 * s], [X + 110 * s + k * 34 * s, VH * .07 - .41 * o + 70 * s]], 34, color, 60 + k * 70, 2, true));
      if (!small) spurs.push(lane([[-20, VH * .8 + o], [W * .03 - .41 * o, VH * .8 + o], [W * .03 - .41 * o + 60, VH * .8 + o + 60], [W * .03 - .41 * o + 90 + 30 * (2 - k), VH * .8 + o + 60]], 34, color === mint ? gold : white, 40 + k * 70, 2, true));
    });
    if (!small) rows.forEach(function (row, i) {
      var left = i % 2, edge = left ? row.l - 18 : row.r + 6, from = left ? W * .28 + 2 * gap : W * .72 - 2 * gap, dir = Math.sign(edge - from), jog = 34;
      var spur = lane([[from, row.mid - jog - 30], [from, row.mid - jog], [from + dir * jog, row.mid], [edge, row.mid]], 24, i % 2 ? gold : mint, 0, 2.2, true);
      spur.after = row.mid - jog - 30; spurs.push(spur);
    });
    var unit = Math.min(Math.max(W * .055, 36), 80);
    icons.forEach(function (o) { o.w = unit * o.size * Math.sqrt(o.wide); o.el.style.width = o.w + "px"; });
    if (icons.length) { var t = title.querySelector("h1").getBoundingClientRect(); hole = [W / 2, VH / 2, t.width * (small ? .55 : .6), VH * (small ? .2 : .26)]; }
  }

  function paint(l, d, time, i) {
    var end = l.pts[l.pts.length - 1], full = d >= l.total - 1;
    ctx.setLineDash([]); ctx.strokeStyle = "rgba(255,255,255,.3)"; ctx.lineWidth = l.w * .6; ctx.stroke(l.path);
    if (l.pad) {
      var px = end[0] + 6; ctx.lineWidth = 2; ctx.strokeStyle = full ? l.color : "rgba(255,255,255,.5)"; ctx.beginPath(); ctx.arc(px, end[1], 6, 0, 7); ctx.stroke();
      if (full) { ctx.beginPath(); ctx.arc(px, end[1], 2.4, 0, 7); ctx.fillStyle = l.color; ctx.fill(); }
    }
    if (d < 1) return;
    ctx.setLineDash([d, l.total * 2]); ctx.strokeStyle = l.color;
    ctx.globalAlpha = .16; ctx.lineWidth = l.w * 4.5; ctx.stroke(l.path);
    ctx.globalAlpha = 1; ctx.lineWidth = l.w; ctx.stroke(l.path);
    if (!still.matches && d > 80) { // sparks run along whatever is filled
      ctx.strokeStyle = "#fff"; ctx.globalAlpha = .9;
      for (var run = (time * 210 + i * 230) % 900 - 60; run < d - 40; run += 900) { ctx.setLineDash([0, Math.max(run, 0), 60 + Math.min(run, 0), l.total * 2]); ctx.stroke(l.path); }
      ctx.globalAlpha = 1;
    }
    if (!full) { var tip = at(l, d); ctx.beginPath(); ctx.arc(tip[0], tip[1], l.w * 1.5, 0, 7); ctx.fillStyle = "#fff"; ctx.fill(); }
  }

  function draw(time, dt, pointer) {
    var cam = world ? -host.getBoundingClientRect().top : 0, goal = world ? clamp(cam / (H - VH)) : 1;
    if (still.matches) { power = goal; intro = 1; }
    else { power += (goal - power) * Math.min(dt * (world ? 7 : 1.4), 1); intro += (1 - intro) * Math.min(dt * 2.2, 1); }

    ctx.save(); ctx.beginPath(); ctx.rect(0, cam - 200, W, VH + 400); ctx.clip(); ctx.clearRect(0, 0, W, H); ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (finish) {
      var n = small ? 10 : 14, q = small ? 6 : 9; // chequered line
      for (var i = 0; i < n * 3; i++) { ctx.fillStyle = (i % n + (i / n | 0)) % 2 ? "rgba(16,26,20,.85)" : "#fff"; ctx.fillRect(W / 2 + (i % n - n / 2) * q, finish - q * 1.5 + (i / n | 0) * q, q, q); }
    }
    var lead = 0, first = world ? VH * .5 + 30 : 0;
    lanes.forEach(function (l, i) {
      var k = first * intro + power * (l.keys - first), late = l.lag * (world ? 1 : 2) * Math.min(1, (1 - power) * 12), d = reach(l, Math.max(k - late, 0));
      if (world && i === 2) {
        lead = at(l, d)[1];
        var tip = at(l, d), a = at(l, d - 9), b = at(l, Math.min(d + 9, l.total)), turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
        car.style.transform = "translate(" + tip[0].toFixed(1) + "px," + tip[1].toFixed(1) + "px) translate(-50%,-50%) rotate(" + turn.toFixed(3) + "rad)";
      }
      paint(l, d, time, i);
    });
    spurs.forEach(function (l, i) {
      var t = l.after ? clamp((lead - l.after) / 110) : clamp((power * (H - VH) + 20 * intro - l.lag) / 420);
      if (still.matches && l.after) t = lead > l.after ? 1 : 0;
      paint(l, t * l.total, time, i + 5);
    });
    ctx.restore();
    if (!icons.length) return;

    host.style.setProperty("--power", power.toFixed(3));
    var t = still.matches ? 0 : time;
    icons.forEach(function (o) {
      var w = o.w, h = w / o.wide, row = rows[o.row], home;
      if (!row) home = o.y * VH;
      else if (small) home = row.y + row.h + 70 + (o.y > 0 ? 42 : -42); // phones: tucked into the gaps between cards
      else home = row.mid + o.y * 190;
      // closer icons move faster than the page, further ones slower
      var y = home + (home - cam - VH / 2) * (o.depth - 1) * (small ? .4 : 1) + Math.cos(t * .42 + o.seed * 1.7) * 12;
      var x = o.x * W + Math.sin(power * 9 + o.seed) * W * .02 + Math.sin(t * .5 + o.seed) * 12;
      x = Math.min(Math.max(x, w / 2 + (small && !row ? 64 : small ? 24 : 10)), W - w / 2 - (small ? 24 : 10));
      // slide round the title, never over it
      var nx = (x - hole[0]) / (hole[2] + w / 2), ny = (y - hole[1]) / (hole[3] + h / 2), m = Math.hypot(nx, ny) || .01;
      if (m < 1) { x = hole[0] + nx / m * (hole[2] + w / 2); y = hole[1] + ny / m * (hole[3] + h / 2); }
      // and shy away from the pointer
      var px = 0, py = 0;
      if (pointer) { var ax = x - pointer[0], ay = y - pointer[1], away = Math.hypot(ax, ay) || 1, push = Math.max(0, 1 - away / 190) * 90; px = ax / away * push; py = ay / away * push; }
      o.dx += (px - o.dx) * Math.min(dt * 5, 1); o.dy += (py - o.dy) * Math.min(dt * 5, 1);
      var tilt = Math.sin(t * .35 + o.seed) * 7 + Math.sin(power * 6 + o.seed) * 9 + o.dx * .12;
      o.el.style.transform = "translate(" + (x + o.dx - w / 2).toFixed(1) + "px," + (y + o.dy - h / 2).toFixed(1) + "px) rotate(" + tilt.toFixed(1) + "deg)";
      o.el.classList.toggle("on", home < lead + 60 && intro > .6);
    });
    host.classList.add("ready");
  }
  animate(host, host, size, draw);
}
