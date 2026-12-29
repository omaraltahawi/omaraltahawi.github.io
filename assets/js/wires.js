// The wires around the chip: 3D tubes routed like circuit board tracks, with 45 degree bends and ring pads.
// They fill with gold or green towards the chip as you scroll, and light up near the pointer. Plain WebGL2.
(function () {
  "use strict";
  var hero = document.querySelector("[data-wires]");
  if (!hero) return;
  var canvas = hero.querySelector("canvas"), chip = hero.querySelector(".chip");
  var gl = canvas.getContext("webgl2", { antialias: true, alpha: true });
  if (!gl) return; // the page still reads fine without them

  var VERT = `#version 300 es
  precision highp float;
  in vec3 pos, normal;                // CSS pixels, origin mid-screen, y up
  in float along; in vec2 seed;       // along: 0 at the screen edge, 1 at the chip
  uniform vec2 res, mouse; uniform float shadow;
  out vec3 n; out vec2 at; out float t; flat out vec2 s;
  void main() {
    vec3 p = pos;
    vec2 d = p.xy - mouse;
    p.xy += d / (length(d) + 30.) * exp(-dot(d, d) / 9000.) * 16. * (1. - smoothstep(.75, 1., along));
    if (shadow > 0.) { p.xy += normal.xy * shadow * 2.4 + vec2(3., -5.) * shadow; p.z = -90.; }
    n = normal; at = p.xy; t = along; s = seed;
    gl_Position = vec4(p.xy / (res * .5), -p.z / 100., 1.);
  }`;

  var FRAG = `#version 300 es
  precision highp float;
  in vec3 n; in vec2 at; in float t; flat in vec2 s;
  uniform vec2 mouse; uniform float fill, time, shadow;
  out vec4 color;
  void main() {
    if (shadow > 0.) { color = vec4(.02, .05, .04, 1.) * .03; return; }
    vec3 N = normalize(n), L = normalize(vec3(-.4, .8, .6)), H = normalize(L + vec3(0, 0, 1));
    float lit = dot(N, L), spec = pow(max(dot(N, H), 0.), 60.);

    // empty: a satin white sleeve
    vec3 sleeve = mix(vec3(.62, .65, .68), vec3(1.), smoothstep(-.6, .7, lit)) + spec * .2;

    // full: polished gold, or green enamel
    float up = dot(reflect(vec3(0, 0, -1), N), normalize(vec3(-.4, 1., 0)));
    float sky = smoothstep(-.8, .9, up), strip = smoothstep(.45, .6, up) * (1. - smoothstep(.8, .92, up));
    vec3 gold = mix(vec3(.50, .30, .03), vec3(1., .77, .24), sky) + strip * vec3(.3, .26, .18) + spec * .4;
    vec3 green = mix(vec3(0., .27, .15), vec3(.06, .69, .38), smoothstep(-.6, .9, lit)) + strip * .14 + spec * .6;
    vec3 metal = s.x < .55 ? gold : green;
    float wave = fract(t * 1.4 - time * (.16 + s.y * .12) + s.y * 7.);        // current heading for the chip
    metal += metal * .6 * exp(-pow((wave - .5) * 14., 2.));

    float d = fill * 1.62 - s.y * .5 - min(t, 1.);
    float on = max(smoothstep(0., .002, d), smoothstep(150., 70., distance(at, mouse)));
    vec3 c = t > 1.5 ? vec3(.80, .82, .835) : mix(sleeve, metal, on);          // t > 1.5: the hole in a pad
    color = vec4(c, 1.);
  }`;

  function shader(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  var prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);

  var vbuf = gl.createBuffer(), ibuf = gl.createBuffer(), count = 0, U = {};
  gl.bindBuffer(gl.ARRAY_BUFFER, vbuf);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
  [["pos", 3, 0], ["normal", 3, 12], ["along", 1, 24], ["seed", 2, 28]].forEach(function (a) {
    var loc = gl.getAttribLocation(prog, a[0]);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, a[1], gl.FLOAT, false, 36, a[2]);
  });
  ["res", "mouse", "time", "fill", "shadow"].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });
  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  /* ---------- Shapes ---------- */
  var verts, index, TAU = Math.PI * 2;
  function grid(rows, cols, vertex) { // a surface of rows x cols quads
    var base = verts.length / 9, i, j;
    for (i = 0; i <= rows; i++) for (j = 0; j <= cols; j++) verts.push.apply(verts, vertex(i, j / cols * TAU));
    for (i = 0; i < rows; i++) for (j = 0; j < cols; j++) {
      var a = base + i * (cols + 1) + j, b = a + cols + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // points run from the screen edge to the chip; corners are rounded off
  function tube(points, r, seed, start) {
    var path = [points[0]], len = [0], i, k;
    for (i = 1; i < points.length - 1; i++) {
      var p = points[i], a = points[i - 1], b = points[i + 1];
      var la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
      if (la < 1 || lb < 1) continue;
      var c = Math.min(r * 2.6, la / 2, lb / 2);
      for (k = 0; k <= 6; k++) {
        var t = k / 6, u = (1 - t) * (1 - t), v = t * t;
        path.push([p[0] + (a[0] - p[0]) / la * c * u + (b[0] - p[0]) / lb * c * v, p[1] + (a[1] - p[1]) / la * c * u + (b[1] - p[1]) / lb * c * v]);
      }
    }
    path.push(points[points.length - 1]);
    // extra points along straight runs, so they can bend near the pointer
    var fine = [path[0]];
    for (i = 1; i < path.length; i++) {
      var q = path[i - 1], w = path[i], steps = Math.max(1, Math.round(Math.hypot(w[0] - q[0], w[1] - q[1]) / 24));
      for (k = 1; k <= steps; k++) fine.push([q[0] + (w[0] - q[0]) * k / steps, q[1] + (w[1] - q[1]) * k / steps]);
    }
    for (i = 1; i < fine.length; i++) len[i] = len[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]);
    grid(fine.length - 1, 12, function (i, a) {
      var p = fine[Math.max(i - 1, 0)], n = fine[Math.min(i + 1, fine.length - 1)], l = Math.hypot(n[0] - p[0], n[1] - p[1]) || 1;
      var x = (n[1] - p[1]) / l * Math.cos(a), y = -(n[0] - p[0]) / l * Math.cos(a), z = Math.sin(a);
      return [fine[i][0] + x * r, fine[i][1] + y * r, z * r, x, y, z, start + len[i] / len[len.length - 1] * (1 - start), seed[0], seed[1]];
    });
  }
  function pad(x, y, r, thick, seed) {
    grid(28, 10, function (i, a) {
      var b = i / 28 * TAU, k = r + Math.cos(a) * thick, nx = Math.cos(a) * Math.cos(b), ny = Math.cos(a) * Math.sin(b), nz = Math.sin(a);
      return [x + Math.cos(b) * k, y + Math.sin(b) * k, nz * thick + 7, nx, ny, nz, 1, seed[0], seed[1]];
    });
    grid(1, 28, function (i, a) { return [x + Math.cos(a) * r * i, y + Math.sin(a) * r * i, 13, -.15, .3, .9, 2, seed[0], seed[1]]; });
  }

  /* ---------- Routing ---------- */
  var W, H;
  function route() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), c = canvas.getBoundingClientRect(), b = chip.getBoundingClientRect();
    W = c.width; H = c.height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.res, W, H);

    var rnd = 7, random = function () { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; }; // same board every visit
    var k = Math.min(Math.max(Math.min(W, H) / 850, .56), 1.1), r = 6.5 * k, ring = 15 * k;
    var cx = b.left + b.width / 2 - c.left - W / 2, cy = H / 2 - (b.top + b.height / 2 - c.top);
    verts = []; index = [];

    // each side of the chip, worked out as "distance out" and "position along the side"
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dir) {
      var flat = dir[0] !== 0, half = (flat ? b.width : b.height) / 2, side = (flat ? b.height : b.width);
      var room = (flat ? W : H) / 2 - half, across = flat ? H : W, edge = room + 40;
      var place = function (out, lat) { return flat ? [cx + dir[0] * (half + out), cy + lat] : [cx + lat, cy + dir[1] * (half + out)]; };
      var pins = Math.max(3, Math.round(side * .8 / (54 * Math.max(k, .8)))), mid = (pins - 1) / 2, pitch = side * .8 / pins;
      var lane = Math.min(Math.max(across * (flat ? .36 : .44) / Math.max(mid, 1), pitch * 1.25), pitch * (flat ? 1.7 : 3.2));
      var stub = 34 * k, jog = Math.min(room * .16, 70 * k), far = room * .42, i;

      for (i = 0; i < pins; i++) {
        var q = i - mid, sign = Math.sign(q), inner = mid - Math.abs(q), seed = [random(), random()];
        var from = q * pitch, to = q * lane;
        var a = stub + ring + (12 + inner * pitch * .55) * k, turn = a + Math.abs(to - from); // outer wires turn first, so none cross
        var turn2 = Math.max(turn + 20 * k, far + inner * lane * .45 + random() * 8);
        var pts = [[edge, to + sign * jog], [turn2 + jog, to + sign * jog], [turn2, to], [turn, to], [a, from], [stub, from]];
        if (turn2 + jog > edge) pts = turn > edge ? [[edge, from + sign * (edge - a)], [a, from], [stub, from]] : [[edge, to]].concat(pts.slice(3));
        tube(pts.map(function (p) { return place(p[0], p[1]); }), r, seed, 0);
        tube([place(stub, from), place(-12, from)], r * 1.5, seed, .99);
        var o = place(stub, from);
        pad(o[0], o[1], ring, r * .8, seed);
      }
      // loose tracks between the lanes, ending in small pads
      for (i = -mid - 1.5; i <= mid + 1.5; i++) {
        var s2 = [random(), random()], lat = i * lane + Math.sign(i) * jog, reach = random(), bend = (random() < .5 ? -1 : 1) * lane * .22;
        var stop = far + Math.max(mid - Math.abs(i) + .5, 0) * lane * .45 + jog + (24 + reach * 90) * k; // past the last bend of both neighbours
        if (stop > room - 30 * k || lane < 40 * k || Math.abs(lat) > across / 2) continue;
        var turn3 = Math.min(stop + (40 + random() * 60) * k, edge - 10);
        tube([[edge, lat + bend], [turn3 + Math.abs(bend), lat + bend], [turn3, lat], [stop, lat]].map(function (p) { return place(p[0], p[1]); }), r * .62, s2, 0);
        var e = place(stop, lat);
        pad(e[0], e[1], ring * .62, r * .55, s2);
      }
    });
    count = index.length;
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW);
  }

  /* ---------- Drawing ---------- */
  var still = window.matchMedia("(prefers-reduced-motion: reduce)");
  var START = .3, fill = 0, target = { x: 1e4, y: 1e4 }, mouse = { x: 1e4, y: 1e4 }, visible = false, queued = false;

  function scrolled() {
    var travel = Math.max(hero.offsetHeight - window.innerHeight, hero.offsetHeight * .6);
    return Math.min(Math.max(-hero.getBoundingClientRect().top / travel, 0), 1);
  }
  function draw(shadow) {
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(U.shadow, shadow);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
  }
  function frame(now) {
    queued = false;
    var goal = START + scrolled() * (1 - START);
    fill = still.matches ? goal : fill + (goal - fill) * .07;
    mouse.x += (target.x - mouse.x) * .14; mouse.y += (target.y - mouse.y) * .14;
    hero.style.setProperty("--power", Math.min(Math.max((fill - .7) / .27, 0), 1).toFixed(3)); // the chip switches on last
    gl.uniform1f(U.fill, fill);
    gl.uniform1f(U.time, still.matches ? 0 : now / 1000);
    gl.uniform2f(U.mouse, mouse.x, mouse.y);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    for (var i = 1; i <= 7; i++) draw(i * .45);
    gl.disable(gl.BLEND);
    draw(0);
    if (visible && !still.matches) tick();
  }
  function tick() { if (!queued) { queued = true; requestAnimationFrame(frame); } }

  hero.addEventListener("pointermove", function (e) {
    if (still.matches) return;
    var c = canvas.getBoundingClientRect();
    target.x = e.clientX - c.left - W / 2; target.y = H / 2 - (e.clientY - c.top);
    if (Math.abs(mouse.x) > 3000 || Math.abs(mouse.y) > 2500) { mouse.x = target.x; mouse.y = target.y; }
  });
  hero.addEventListener("pointerleave", function () { target.y = 1e4; });
  window.addEventListener("scroll", tick, { passive: true });
  new ResizeObserver(function () { route(); tick(); }).observe(canvas);
  new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (visible) tick(); }).observe(hero);
})();
