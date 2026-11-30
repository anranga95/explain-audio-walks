import { geoOrthographic, geoPath, geoGraticule10, geoDistance } from "d3-geo";
import cities from "./world-cities.json";
import countries from "./globe-countries.json";
import land from "./world-land.json";
const major = cities.filter((c) => c[4]);
const cityPlace = (c) => ({
  isCity: true,
  name: c[0],
  city: c[0] + ", " + c[1],
  lng: c[2],
  lat: c[3],
});
const fold = (s) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
const grid = geoGraticule10();

function luckyGlobe(canvas, button, pick, active) {
  const ctx = canvas.getContext("2d"),
    mid = 120;
  const projection = geoOrthographic()
    .scale(113)
    .translate([mid, mid])
    .rotate([-18, -12]);
  const path = geoPath(projection, ctx);
  const skin = document.querySelector("#globe-skin");
  try {
    skin.value =
      localStorage.getItem("globe-skin") === "ornamental"
        ? "ornamental"
        : "atlas";
  } catch {}
  const draw = () => {
    const antique = skin.value === "ornamental";
    const cy = antique ? 99 : mid,
      r = antique ? 84 : 113;
    projection.scale(r).translate([mid, cy]);
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 240, 240);
    if (antique) {
      const wood = ctx.createLinearGradient(0, 184, 0, 236);
      wood.addColorStop(0, "#785134");
      wood.addColorStop(0.45, "#39291f");
      wood.addColorStop(0.65, "#87552e");
      wood.addColorStop(1, "#32281d");
      ctx.fillStyle = wood;
      ctx.beginPath();
      ctx.moveTo(115, 187);
      ctx.bezierCurveTo(118, 204, 117, 212, 101, 217);
      ctx.bezierCurveTo(68, 220, 68, 233, 120, 234);
      ctx.bezierCurveTo(169, 233, 173, 220, 139, 217);
      ctx.bezierCurveTo(123, 212, 122, 203, 126, 186);
      ctx.closePath();
      ctx.fill();
    }
    for (const [shape, color, stroke] of [
      [{ type: "Sphere" }, antique ? "#ead9ac" : "#d8e9e3"],
      [grid, antique ? "#b99d67" : "#b7d1c9", true],
      [land, antique ? "#c2ac77" : "#4f7765"],
    ]) {
      ctx.beginPath();
      path(shape);
      if (stroke) {
        ctx.lineWidth = 0.55;
        ctx.strokeStyle = color;
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.fill();
      }
    }
    ctx.beginPath();
    if (antique) {
      const inks = [
        "#d2ad78",
        "#b6b589",
        "#ce9778",
        "#dbc68c",
        "#9da893",
        "#d1b59c",
      ];
      for (const [ink, shape] of countries) {
        ctx.beginPath();
        path(shape);
        ctx.fillStyle = inks[ink];
        ctx.fill();
        ctx.strokeStyle = "#9c855d";
        ctx.lineWidth = 0.35;
        ctx.stroke();
      }
      ctx.beginPath();
      path(grid);
      ctx.strokeStyle = "rgba(112,89,49,.32)";
      ctx.stroke();
      const shade = ctx.createRadialGradient(mid - 32, cy - 35, 8, mid, cy, r);
      shade.addColorStop(0, "rgba(255,249,213,.28)");
      shade.addColorStop(0.7, "rgba(127,92,39,.02)");
      shade.addColorStop(1, "rgba(71,49,26,.29)");
      ctx.beginPath();
      ctx.arc(mid, cy, r, 0, 2 * Math.PI);
      ctx.fillStyle = shade;
      ctx.fill();
      const brass = ctx.createLinearGradient(24, 50, 165, 189);
      brass.addColorStop(0, "#755333");
      brass.addColorStop(0.4, "#e8c77d");
      brass.addColorStop(0.7, "#886236");
      brass.addColorStop(1, "#d1aa64");
      ctx.beginPath();
      ctx.arc(mid, cy, r + 7, 1.17, 4.31);
      ctx.lineWidth = 6;
      ctx.strokeStyle = brass;
      ctx.stroke();
      ctx.save();
      ctx.translate(mid, cy);
      ctx.rotate(-0.4);
      ctx.beginPath();
      ctx.ellipse(0, 0, r + 1, 14, 0, 0, Math.PI);
      ctx.strokeStyle = brass;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(mid, cy, 3.3, 0, 2 * Math.PI);
    ctx.fillStyle = "#c75828";
    ctx.fill();
    ctx.strokeStyle = "white";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  };
  skin.onchange = () => {
    try {
      localStorage.setItem("globe-skin", skin.value);
    } catch {}
    draw();
  };
  function landAt(point) {
    let nearest = major[0],
      best = Infinity;
    for (const c of major) {
      const d = geoDistance(point, [c[2], c[3]]);
      if (d < best) {
        nearest = c;
        best = d;
      }
    }
    projection.rotate([-nearest[2], -nearest[3]]);
    draw();
    pick(cityPlace(nearest));
  }
  let frame = 0,
    drag;
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    button.textContent = "I’m feeling lucky";
  }
  button.onclick = () => {
    if (frame) {
      stop();
      landAt(projection.invert(projection.translate()));
      return;
    }
    const target = [
      Math.random() * 360 - 180,
      (Math.asin(Math.random() * 2 - 1) * 180) / Math.PI,
    ];
    const start = projection.rotate(),
      time = performance.now();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      landAt(target);
      return;
    }
    button.textContent = "Stop globe";
    function tick(now) {
      if (!active()) {
        stop();
        return;
      }
      const t = Math.min(1, (now - time) / 1750),
        ease = 1 - (1 - t) ** 2;
      projection.rotate([
        start[0] + (540 + ((-target[0] - start[0] + 540) % 360)) * ease,
        start[1] + (-target[1] - start[1]) * ease,
      ]);
      draw();
      if (t < 1) frame = requestAnimationFrame(tick);
      else {
        stop();
        landAt(target);
      }
    }
    frame = requestAnimationFrame(tick);
  };
  canvas.onpointerdown = (e) => {
    stop();
    drag = { x: e.clientX, y: e.clientY, rotation: projection.rotate() };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    projection.rotate([
      drag.rotation[0] + (e.clientX - drag.x) * 0.7,
      Math.max(
        -87,
        Math.min(87, drag.rotation[1] - (e.clientY - drag.y) * 0.7),
      ),
    ]);
    draw();
  };
  canvas.onpointercancel = () => {
    drag = null;
  };
  canvas.onpointerup = (e) => {
    if (!drag) return;
    drag = null;
    const box = canvas.getBoundingClientRect(),
      x = ((e.clientX - box.left) * 240) / box.width,
      y = ((e.clientY - box.top) * 240) / box.height;
    landAt(
      projection.invert(
        Math.hypot(x - mid, y - projection.translate()[1]) <= projection.scale()
          ? [x, y]
          : projection.translate(),
      ),
    );
  };
  draw();
  return stop;
}
export function chooseDestination({ modal, city, anchor, commit }) {
  modal(
    city ? "Add a stop" : "Where shall we walk?",
    '<div id="destination-picker"><label for="place-query">' +
      (city ? "Search nearby" : "Search for a city, landmark or address") +
      '</label><input id="place-query" type="search" autocomplete="off" maxlength="100" placeholder="e.g. Kyoto or Eiffel Tower, Paris" aria-autocomplete="list" aria-controls="place-hits"><div id="place-hits"></div>' +
      (city
        ? ""
        : '<section class="lucky"><canvas id="globe" width="480" height="480" aria-label="Drag the globe or tap a spot to find a nearby city"></canvas><div><h3>Spin the globe</h3><p>Tap anywhere to find the nearest major city.</p><button id="lucky-button" class="secondary">I’m feeling lucky</button><label class="skin-label" for="globe-skin">Globe style</label><select id="globe-skin"><option value="atlas">Modern atlas</option><option value="ornamental">Ornamental</option></select></div></section>') +
      '<p id="place-choice" role="status"></p><button id="place-go" class="primary" disabled>' +
      (city ? "Add this stop" : "Plan this walk") +
      '</button><small class="geo-credit">Map data © OpenStreetMap contributors · Natural Earth</small></div>',
  );
  const root = document.querySelector("#destination-picker"),
    get = (s) => root.querySelector(s);
  const field = get("input"),
    hits = get("#place-hits"),
    status = get("#place-choice"),
    go = get("#place-go");
  if (city) get("label").textContent = "Search near " + city;
  const active = () => root.isConnected && root.closest("dialog")?.open;
  let selected = null,
    timer,
    controller,
    version = 0,
    stopSpin = () => {};
  function pick(p) {
    version++;
    clearTimeout(timer);
    controller?.abort();
    stopSpin();
    selected = p;
    field.value = p.name;
    hits.replaceChildren();
    status.textContent = p.city === p.name ? p.name : p.city;
    go.disabled = false;
  }
  if (!city)
    stopSpin = luckyGlobe(get("canvas"), get("#lucky-button"), pick, active);
  function show(list) {
    hits.replaceChildren();
    for (const p of list.slice(0, 6)) {
      const b = document.createElement("button");
      b.className = "result";
      const title = document.createElement("b"),
        detail = document.createElement("small");
      title.textContent = p.name;
      detail.textContent = p.detail || p.city;
      b.append(title, detail);
      b.onclick = () => pick(p);
      hits.append(b);
    }
  }
  field.oninput = () => {
    const q = field.value.trim(),
      token = ++version;
    clearTimeout(timer);
    controller?.abort();
    stopSpin();
    selected = null;
    go.disabled = true;
    hits.replaceChildren();
    status.textContent = "";
    if (q.length < 2) return;
    const local = city
      ? []
      : cities
          .filter((c) => fold(c[0] + ", " + c[1]).startsWith(fold(q)))
          .slice(0, 5)
          .map(cityPlace);
    show(local);
    timer = setTimeout(async () => {
      controller = new AbortController();
      const params = new URLSearchParams({ q, limit: "7", lang: "en" });
      if (anchor) {
        params.set("lat", anchor.lat);
        params.set("lon", anchor.lng);
        const lon = 0.4 / Math.max(0.1, Math.cos((anchor.lat * Math.PI) / 180));
        params.set(
          "bbox",
          [
            Math.max(-180, anchor.lng - lon),
            Math.max(-90, anchor.lat - 0.4),
            Math.min(180, anchor.lng + lon),
            Math.min(90, anchor.lat + 0.4),
          ].join(","),
        );
      }
      const timeout = setTimeout(() => controller?.abort(), 6500);
      try {
        const r = await fetch("/api/autocomplete?" + params, {
          signal: controller.signal,
        });
        if (!r.ok) throw Error();
        const data = await r.json();
        if (token !== version || !active()) return;
        const remote = data.features
          .map((f) => {
            const v = f.properties,
              [lng, lat] = f.geometry.coordinates,
              street = [v.housenumber, v.street].filter(Boolean).join(" ");
            const name = v.name || street || v.city,
              locality = v.city || v.district || v.county || v.state || name;
            return {
              name,
              isCity:
                ["city", "town", "village", "municipality"].includes(v.type) ||
                ["city", "town", "village"].includes(v.osm_value),
              city: city || [locality, v.country].filter(Boolean).join(", "),
              lng,
              lat,
              detail: [street !== name ? street : "", locality, v.country]
                .filter(Boolean)
                .join(", "),
            };
          })
          .filter(
            (p) =>
              p.name && p.city && p.name.length <= 90 && p.city.length <= 90,
          );
        const merged = [
          ...local,
          ...remote.filter(
            (p) =>
              !local.some(
                (l) =>
                  fold(l.name) === fold(p.name) &&
                  Math.abs(l.lat - p.lat) < 0.2,
              ),
          ),
        ];
        show(merged);
        if (!merged.length)
          status.textContent =
            "No matches. Try a nearby landmark or add the city name.";
      } catch {
        if (token === version && active())
          status.textContent = local.length
            ? "Showing saved city matches."
            : "Place search is unavailable. Try again in a moment.";
      } finally {
        clearTimeout(timeout);
      }
    }, 350);
  };
  root.onkeydown = (e) => {
    const buttons = [...hits.querySelectorAll("button")],
      i = buttons.indexOf(document.activeElement);
    if (
      (e.key === "ArrowDown" || e.key === "ArrowUp") &&
      buttons.length &&
      (e.target === field || i >= 0)
    ) {
      e.preventDefault();
      buttons[
        Math.max(
          0,
          Math.min(buttons.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)),
        )
      ].focus();
    } else if (e.target === field && e.key === "Enter" && buttons.length) {
      e.preventDefault();
      buttons[0].click();
    }
  };
  go.onclick = async () => {
    if (!selected) return;
    go.disabled = true;
    try {
      const token = version;
      status.textContent = city
        ? "Adding your stop…"
        : "Finding nearby landmarks…";
      await commit(selected, () => active() && version === token);
    } catch (e) {
      if (active()) {
        status.textContent = e.message;
        go.disabled = false;
      }
    }
  };
  root.closest("dialog").addEventListener(
    "close",
    () => {
      stopSpin();
      clearTimeout(timer);
      controller?.abort();
    },
    { once: true },
  );
}
