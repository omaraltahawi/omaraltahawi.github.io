import { createRenderer, parseConfig, stepPointer, IDLE_POINTER } from "./hazeglow.js";

// The gradient. Design another at https://hazeglow.dev/generator and paste its config here.
var haze = parseConfig({
  version: 1, shape: "mesh", seed: 2026, softness: .9, warp: .32, warpScale: .8, grain: .2,
  motion: "drift", speed: .9, loop: 0, hover: .35, hoverMode: "pull", effect: "none",
  palette: ["#b9c4bb", "#5d8472", "#24342c", "#d9a766"], background: "#7d9285",
  mesh: [[0, .02, "#a9b8ae"], [.26, .16, "#4a7966"], [.66, .56, "#4a6358"], [.7, 0, "#ecc79c"], [1, .06, "#c98f52"], [.96, .4, "#1d2a24"], [.5, .4, "#3b574b"], [0, .56, "#8fa59a"], [.12, 1, "#cbd2cb"], [.55, 1, "#a7b1a6"], [1, .95, "#d8bd96"]]
});

var still = matchMedia("(prefers-reduced-motion: reduce)");
var clamp = function (v) { return Math.min(Math.max(v, 0), 1); };

document.querySelectorAll("[data-haze]").forEach(function (frame) {
  var canvas = frame.querySelector(".haze"), glow = createRenderer(canvas), slow = 0;
  var tracks = frame.querySelector(".traces"), run = tracks && traces(frame, tracks);
  var pointer = null, pull = IDLE_POINTER, seen = false, time = 8, last = 0;

  // no graphics chip, or it gave up: the CSS gradient underneath takes over
  canvas.hidden = !glow;
  canvas.addEventListener("webglcontextlost", function () { glow = null; canvas.hidden = true; });

  function size() {
    var r = frame.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 1.5);
    if (glow) { var k = Math.min(1, glow.maxSize / (Math.max(r.width, r.height) * d)) * d; glow.resize(Math.round(r.width * k), Math.round(r.height * k)); }
    if (run) run.size(r.width, r.height);
    draw(performance.now());
  }
  function draw(now) {
    var dt = Math.min((now - last) / 1000, .1); last = now;
    if (!still.matches) time += dt;
    if (pointer) pull = stepPointer(pull, { x: pointer[0] / frame.clientWidth, y: pointer[1] / frame.clientHeight, inside: true }, dt);
    else pull = stepPointer(pull, { x: pull.x, y: pull.y, inside: false }, dt);
    slow = dt >= .1 ? slow + 1 : 0;
    if (glow && (slow < 12)) glow.render(haze, time * haze.speed, pull); // a struggling device keeps the last frame
    if (run) run.draw(time, dt, pointer);
  }
  function loop(now) {
    if (!seen || still.matches) return;
    draw(now); requestAnimationFrame(loop);
  }
  frame.addEventListener("pointermove", function (e) { var r = frame.getBoundingClientRect(); pointer = [e.clientX - r.left, e.clientY - r.top]; });
  frame.addEventListener("pointerleave", function () { pointer = null; });
  new ResizeObserver(size).observe(frame);
  new IntersectionObserver(function (e) { var on = e[0].isIntersecting; if (on && !seen) requestAnimationFrame(loop); seen = on; }).observe(frame);
  still.addEventListener("change", function () { requestAnimationFrame(loop); });
  addEventListener("scroll", function () { if (still.matches && seen) draw(performance.now()); }, { passive: true });
});

// Lanes that sweep under the title and fill as you scroll, with the car leading the middle one
function traces(frame, canvas) {
  var hero = frame.closest("[data-hero]"), ctx = canvas.getContext("2d"), W, H, lanes = [], power = 0, intro = 0;
  var car = frame.querySelector(".car"), title = frame.querySelector(".title");
  var icons = [].map.call(frame.querySelectorAll("[data-at]"), function (el, i) {
    var a = el.dataset.at.split(" ").map(Number), box = el.viewBox.baseVal;
    return { el: el, x: a[0], y: a[1], rise: a[2], size: a[3], wide: box.width / box.height, seed: i * 2.4, dx: 0, dy: 0 };
  });
  var hole;

  // corners → an evenly walked line with rounded bends
  function lane(pts, r, color, lag, w, pad) {
    var out = [pts[0]], len = [0];
    for (var i = 1; i < pts.length - 1; i++) {
      var p = pts[i], a = pts[i - 1], b = pts[i + 1], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), t = Math.min(r, la / 2, lb / 2);
      var s = [p[0] + (a[0] - p[0]) / la * t, p[1] + (a[1] - p[1]) / la * t], e = [p[0] + (b[0] - p[0]) / lb * t, p[1] + (b[1] - p[1]) / lb * t];
      for (var j = 0; j <= 14; j++) { var u = j / 14, v = 1 - u; out.push([v * v * s[0] + 2 * v * u * p[0] + u * u * e[0], v * v * s[1] + 2 * v * u * p[1] + u * u * e[1]]); }
    }
    out.push(pts[pts.length - 1]);
    var path = new Path2D();
    out.forEach(function (q, i) { if (i) { len.push(len[i - 1] + Math.hypot(q[0] - out[i - 1][0], q[1] - out[i - 1][1])); path.lineTo(q[0], q[1]); } else path.moveTo(q[0], q[1]); });
    lanes.push({ pts: out, len: len, total: len[len.length - 1], path: path, color: color, lag: lag, w: w, pad: pad });
  }
  function at(l, d) {
    d = Math.min(Math.max(d, 0), l.total);
    var i = 1; while (i < l.len.length - 1 && l.len[i] < d) i++;
    var a = l.pts[i - 1], b = l.pts[i], k = (d - l.len[i - 1]) / (l.len[i] - l.len[i - 1] || 1);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  }

  function size(w, h) {
    W = w; H = h; lanes = [];
    var d = Math.min(devicePixelRatio || 1, 2); canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
    var gold = "#ffcf66", mint = "#7dffb8", white = "#ffffff", small = W < 700, g = small ? 7 : 17, bend = Math.SQRT2 - 1;
    var L = small ? 17 : W * .13, R = small ? W - 17 : W * .87, B = H * (small ? .9 : .885), cut = small ? W * .2 : Math.min(H * .3, W * .16), r = small ? 40 : 90, exit = H * .36;
    [mint, white, gold, white, mint].forEach(function (color, k) {
      var o = (k - 2) * g; // + is towards the title
      lane([[L + o, -20], [L + o, B - cut - bend * o], [L + cut + bend * o, B - o], [R - cut - bend * o, B - o], [R - o, B - cut - bend * o], [R - o, exit + cut * .5 - bend * o], [W + 40, exit + cut * .5 - bend * o - (W + 40 - R + o)]], r, color, [.1, .04, 0, .07, .13][k], k === 2 ? 3.2 : 2.2);
    });
    // short tracks that end in a pad
    var s = small ? .6 : 1;
    [[mint, .02], [gold, .12], [mint, .2]].forEach(function (c, k) {
      var o = k * g;
      lane([[W * .66 + o, -20], [W * .66 + o, H * .07 - bend * o], [W * .66 + o + 70 * s, H * .07 - bend * o + 70 * s], [W * .66 + 110 * s + k * 34 * s, H * .07 - bend * o + 70 * s]], 34, c[0], c[1] + .15, 2, true);
      lane([[-20, H * .8 + o], [W * .03 - bend * o, H * .8 + o], [W * .03 - bend * o + 60 * s, H * .8 + o + 60 * s], [W * .03 - bend * o + (90 + 30 * (2 - k)) * s, H * .8 + o + 60 * s]], 34, c[0] === mint ? gold : white, c[1] + .1, 2, true);
    });
    if (icons.length) { var f = frame.getBoundingClientRect(), t = title.getBoundingClientRect(); hole = [t.left - f.left + t.width / 2, t.top - f.top + t.height / 2, t.width / 2 * (small ? 1.1 : 1.25), t.height / 2 * 1.35]; }
  }

  function draw(time, dt, pointer) {
    var goal = 1;
    if (hero) { var box = hero.getBoundingClientRect(), room = box.height - innerHeight; goal = room > 0 ? clamp(-box.top / room) : 1; }
    if (still.matches) { power = goal; intro = 1; }
    else { power += (goal - power) * Math.min(dt * (hero ? 6 : 1.4), 1); intro += (1 - intro) * Math.min(dt * 2.2, 1); }

    ctx.clearRect(0, 0, W, H); ctx.lineCap = "round"; ctx.lineJoin = "round";
    lanes.forEach(function (l, i) {
      var fill = clamp((power * 1.2 + (hero ? .2 * intro : 0) - l.lag * Math.min(1, .5 + power)) ), d = fill * l.total, end = l.pts[l.pts.length - 1];
      ctx.setLineDash([]); ctx.strokeStyle = "rgba(255,255,255,.3)"; ctx.lineWidth = l.w * .6; ctx.stroke(l.path);
      if (l.pad) { ctx.beginPath(); ctx.arc(end[0] + 6, end[1], 6, 0, 7); ctx.strokeStyle = fill > .99 ? l.color : "rgba(255,255,255,.45)"; ctx.lineWidth = 2; ctx.stroke(); if (fill > .99) { ctx.beginPath(); ctx.arc(end[0] + 6, end[1], 2.4, 0, 7); ctx.fillStyle = l.color; ctx.fill(); } }
      if (d < 1) return;
      ctx.setLineDash([d, l.total * 2]); ctx.strokeStyle = l.color;
      ctx.globalAlpha = .16; ctx.lineWidth = l.w * 4.5; ctx.stroke(l.path);
      ctx.globalAlpha = 1; ctx.lineWidth = l.w; ctx.stroke(l.path);
      // a spark runs along whatever is filled
      if (!still.matches && d > 80) {
        var run = ((time * 190 + i * 230) % (l.total + 260)) - 60;
        if (run < d - 40) { ctx.setLineDash([0, Math.max(run, 0), 60 + Math.min(run, 0), l.total * 2]); ctx.strokeStyle = "#fff"; ctx.globalAlpha = .9; ctx.stroke(l.path); ctx.globalAlpha = 1; }
      }
      var tip = at(l, d);
      if (car && i === 2) {
        var a = at(l, d - 9), b = at(l, d + 9);
        car.style.transform = "translate(" + tip[0] + "px," + tip[1] + "px) translate(-50%,-50%) rotate(" + Math.atan2(b[1] - a[1], b[0] - a[0]) + "rad)";
      } else if (fill < .995) { ctx.beginPath(); ctx.arc(tip[0], tip[1], l.w * 1.5, 0, 7); ctx.fillStyle = "#fff"; ctx.fill(); }
    });
    ctx.setLineDash([]);
    if (!icons.length) return;

    frame.style.setProperty("--power", power.toFixed(3));
    var unit = Math.min(Math.max(W * .055, 40), 80), t = still.matches ? 0 : time;
    icons.forEach(function (o) {
      var w = unit * o.size * Math.sqrt(o.wide), h = w / o.wide;
      var x = o.x * W + Math.sin(power * 5 + o.seed) * W * .035 + Math.sin(t * .5 + o.seed) * 12;
      var y = (o.y - power * o.rise * 1.25) * H + Math.cos(t * .42 + o.seed * 1.7) * 14;
      x = Math.min(Math.max(x, w / 2 + 10), W - w / 2 - 10);
      // slide round the title, never over it
      var nx = (x - hole[0]) / (hole[2] + w / 2), ny = (y - hole[1]) / (hole[3] + h / 2), m = Math.hypot(nx, ny) || .01;
      if (m < 1) { x = hole[0] + nx / m * (hole[2] + w / 2); y = hole[1] + ny / m * (hole[3] + h / 2); }
      // and shy away from the pointer
      var px = 0, py = 0;
      if (pointer && !still.matches) { var ax = x - pointer[0], ay = y - pointer[1], away = Math.hypot(ax, ay) || 1, push = Math.max(0, 1 - away / 190) * 90; px = ax / away * push; py = ay / away * push; }
      o.dx += (px - o.dx) * Math.min(dt * 5, 1); o.dy += (py - o.dy) * Math.min(dt * 5, 1);
      var tilt = Math.sin(t * .35 + o.seed) * 7 + Math.sin(power * 4 + o.seed) * 9 + o.dx * .12;
      o.el.style.width = w + "px";
      o.el.style.transform = "translate(" + (x + o.dx - w / 2).toFixed(1) + "px," + (y + o.dy - h / 2).toFixed(1) + "px) rotate(" + tilt.toFixed(1) + "deg)";
      o.el.classList.toggle("on", y < H * (.35 + power * .75) && intro > .6);
    });
    frame.classList.add("ready");
  }
  return { size: size, draw: draw };
}
