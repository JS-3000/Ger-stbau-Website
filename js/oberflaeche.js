/*
 * Oberfläche: Grundriss-Editor (SVG), Einstellungen, Ergebnisdarstellung, Export.
 * Nutzt Geometrie (geometrie.js) und Optimierung (optimierung.js).
 */
{
  'use strict';
  const Geo = window.Geometrie, Opt = window.Optimierung;
  const SPEICHER = 'geruestplaner-v1';
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (id) => document.getElementById(id);
  const fmt = (z, st = 0) => Number(z).toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st });

  const VORLAGEN = {
    rechteck: [{ x: 0, y: 0, b: 1000, t: 800 }],
    l: [{ x: 0, y: 0, b: 1200, t: 500 }, { x: 0, y: 500, b: 500, t: 600 }],
    t: [{ x: 0, y: 0, b: 1400, t: 450 }, { x: 450, y: 450, b: 500, t: 700 }],
    u: [{ x: 0, y: 0, b: 400, t: 1000 }, { x: 400, y: 0, b: 600, t: 400 }, { x: 1000, y: 0, b: 400, t: 1000 }]
  };

  function grundzustand() {
    return {
      rechtecke: VORLAGEN.l.map((r, i) => ({ id: i + 1, ...r })),
      auswahl: 1,
      breite: Opt.STANDARD.breite,
      laengen: Opt.STANDARD.laengen.slice(),
      abstandMin: 20, abstandIdeal: 25, abstandMax: 28,
      modus: 'ueberstand',
      vorrang: 'felder',
      prioritaet: {},
      seitenModus: {},
      raster: 10
    };
  }

  let z = laden() || grundzustand();
  let werkzeug = 'bearbeiten';
  let kontur = null, ergebnis = null;
  let ansicht = null; // { cx, cy, m } m = Pixel je cm
  const verlauf = { zurueck: [], vor: [] };

  function laden() {
    try {
      const s = JSON.parse(localStorage.getItem(SPEICHER));
      if (s && Array.isArray(s.rechtecke)) return Object.assign(grundzustand(), s);
    } catch (e) { /* kein Speicher verfügbar */ }
    return null;
  }
  function speichern() {
    try { localStorage.setItem(SPEICHER, JSON.stringify(z)); } catch (e) { /* ignorieren */ }
  }
  function schnappschuss() { return JSON.stringify(z); }
  function merken() {
    verlauf.zurueck.push(schnappschuss());
    if (verlauf.zurueck.length > 100) verlauf.zurueck.shift();
    verlauf.vor = [];
  }
  function zurueck() {
    if (!verlauf.zurueck.length) return;
    verlauf.vor.push(schnappschuss());
    z = JSON.parse(verlauf.zurueck.pop());
    allesNeu();
  }
  function vor() {
    if (!verlauf.vor.length) return;
    verlauf.zurueck.push(schnappschuss());
    z = JSON.parse(verlauf.vor.pop());
    allesNeu();
  }

  /* ---------- Farben je Feldlänge ---------- */
  const FARBTOENE = [212, 176, 128, 50, 26, 340, 280, 90, 0, 240, 150, 310];
  function farbe(laenge) {
    const sortiert = z.laengen.slice().sort((a, b) => b - a);
    let i = sortiert.indexOf(laenge);
    if (i < 0) i = sortiert.length;
    const h = FARBTOENE[i % FARBTOENE.length];
    const l = (h >= 40 && h <= 140) ? 62 : 72;
    return `hsl(${h} 70% ${l}%)`;
  }

  /* ---------- Berechnung ---------- */
  let rechenTimer = null;
  function berechne(sofort) {
    kontur = Geo.berechneKontur(z.rechtecke);
    clearTimeout(rechenTimer);
    const los = () => {
      ergebnis = Opt.berechneGeruest(kontur, {
        breite: z.breite, laengen: z.laengen,
        abstandMin: z.abstandMin, abstandMax: z.abstandMax, abstandIdeal: z.abstandIdeal,
        modus: z.modus, seitenModus: z.seitenModus, prioritaet: z.prioritaet,
        idealVorrang: z.vorrang === 'ideal'
      });
      zeichne(); zeigeErgebnis();
    };
    if (sofort) los(); else { ergebnis = null; zeichne(); rechenTimer = setTimeout(los, 120); }
  }
  function allesNeu() {
    speichern();
    zeigePanel();
    berechne(true);
  }

  /* ---------- Ansicht ---------- */
  const svg = $('svg'), leinwand = $('leinwand');
  function groesse() { return { w: leinwand.clientWidth || 600, h: leinwand.clientHeight || 400 }; }
  function einpassen() {
    const rs = z.rechtecke;
    if (!rs.length) { ansicht = { cx: 500, cy: 400, m: 0.4 }; return; }
    const rand = (z.abstandMax + z.breite) + 160;
    const x0 = Math.min(...rs.map(r => r.x)) - rand, x1 = Math.max(...rs.map(r => r.x + r.b)) + rand;
    const y0 = Math.min(...rs.map(r => r.y)) - rand, y1 = Math.max(...rs.map(r => r.y + r.t)) + rand;
    const { w, h } = groesse();
    ansicht = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, m: Math.min(w / (x1 - x0), h / (y1 - y0)) };
  }
  function viewBox() {
    const { w, h } = groesse();
    const vw = w / ansicht.m, vh = h / ansicht.m;
    return { x: ansicht.cx - vw / 2, y: ansicht.cy - vh / 2, w: vw, h: vh };
  }
  function zoom(faktor, px, py) {
    const vb = viewBox();
    const { w, h } = groesse();
    const wx = vb.x + (px ?? w / 2) / ansicht.m, wy = vb.y + (py ?? h / 2) / ansicht.m;
    const m = Math.max(0.02, Math.min(8, ansicht.m * faktor));
    ansicht.cx = wx + (ansicht.cx - wx) * ansicht.m / m;
    ansicht.cy = wy + (ansicht.cy - wy) * ansicht.m / m;
    ansicht.m = m;
    zeichne();
  }
  function welt(ev) {
    const r = svg.getBoundingClientRect(), vb = viewBox();
    return { x: vb.x + (ev.clientX - r.left) / ansicht.m, y: vb.y + (ev.clientY - r.top) / ansicht.m, px: ev.clientX - r.left, py: ev.clientY - r.top };
  }

  /* ---------- Zeichnen ---------- */
  function el(tag, attr, text) {
    let s = '<' + tag;
    for (const k in attr) if (attr[k] !== undefined && attr[k] !== null) s += ' ' + k + '="' + attr[k] + '"';
    return s + (text !== undefined ? '>' + text + '</' + tag + '>' : '/>');
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  const pts = (p) => p.map(q => r2(q.x) + ',' + r2(q.y)).join(' ');

  function zeichne() {
    if (!ansicht) einpassen();
    const vb = viewBox(), k = 1 / ansicht.m; // cm je Pixel
    svg.setAttribute('viewBox', [vb.x, vb.y, vb.w, vb.h].map(r2).join(' '));
    svg.classList.toggle('prio', werkzeug === 'prio');
    const teile = [];
    teile.push('<defs><pattern id="schraffur" width="' + r2(8 * k) + '" height="' + r2(8 * k) + '" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="' + r2(8 * k) + '" height="' + r2(8 * k) + '" fill="rgba(196,38,29,.10)"/><line x1="0" y1="0" x2="0" y2="' + r2(8 * k) + '" stroke="#c4261d" stroke-width="' + r2(2 * k) + '"/></pattern></defs>');

    // Raster
    const stufen = [10, 25, 50, 100, 250, 500, 1000, 2500];
    const fein = stufen.find(s => s / k >= 14) || 2500;
    const grob = fein < 100 ? 100 : fein * 5;
    let rl = '';
    for (let x = Math.floor(vb.x / fein) * fein; x <= vb.x + vb.w; x += fein)
      rl += el('line', { x1: x, y1: r2(vb.y), x2: x, y2: r2(vb.y + vb.h), class: x % grob === 0 ? 'raster-grob' : 'raster-fein', 'vector-effect': 'non-scaling-stroke' });
    for (let y = Math.floor(vb.y / fein) * fein; y <= vb.y + vb.h; y += fein)
      rl += el('line', { x1: r2(vb.x), y1: y, x2: r2(vb.x + vb.w), y2: y, class: y % grob === 0 ? 'raster-grob' : 'raster-fein', 'vector-effect': 'non-scaling-stroke' });
    teile.push('<g>' + rl + '</g>');

    // Hausfläche
    if (kontur && kontur.punkte.length) teile.push(el('polygon', { points: pts(kontur.punkte), class: 'hausflaeche' }));

    // Gerüst
    if (ergebnis) teile.push(zeichneGeruest(k));

    // Teilrechtecke (bearbeitbar)
    z.rechtecke.forEach(r => {
      teile.push(el('rect', { x: r.x, y: r.y, width: r.b, height: r.t, class: 'teilrechteck' + (r.id === z.auswahl ? ' aktiv' : ''), 'data-id': r.id, 'vector-effect': 'non-scaling-stroke' }));
    });

    // Außenkontur, Kanten, Bemaßung
    if (kontur) {
      kontur.kanten.forEach(kt => {
        const prio = !!z.prioritaet[kt.schluessel];
        teile.push(el('line', { x1: kt.a.x, y1: kt.a.y, x2: kt.e.x, y2: kt.e.y, class: 'kanten-treffer', 'data-kante': kt.schluessel, 'vector-effect': 'non-scaling-stroke' }));
        teile.push(el('line', { x1: kt.a.x, y1: kt.a.y, x2: kt.e.x, y2: kt.e.y, class: 'hauskante' + (prio ? ' prio' : ''), 'vector-effect': 'non-scaling-stroke' }));
        teile.push(bemassung(kt, k));
      });
      kontur.kanten.forEach(kt => teile.push(seitenmarke(kt, k)));
    }

    // Griffe des ausgewählten Rechtecks
    const sel = z.rechtecke.find(r => r.id === z.auswahl);
    if (sel && werkzeug === 'bearbeiten') {
      const g = 9 * k;
      griffPunkte(sel).forEach(([name, x, y]) => {
        teile.push(el('rect', { x: r2(x - g), y: r2(y - g), width: r2(2 * g), height: r2(2 * g), rx: r2(2 * k), class: 'griff', 'data-griff': name, 'data-id': sel.id, 'vector-effect': 'non-scaling-stroke', style: 'cursor:' + name + '-resize' }));
      });
    }
    svg.innerHTML = teile.join('');
    zeigeMassstab(k);
    $('hinweis').textContent = werkzeug === 'prio' ? 'Hauskante antippen, um die Seite zu priorisieren (läuft an den Ecken durch).' : (ergebnis ? '' : 'Berechne …');
  }

  function griffPunkte(r) {
    const mx = r.x + r.b / 2, my = r.y + r.t / 2;
    return [['nw', r.x, r.y], ['n', mx, r.y], ['ne', r.x + r.b, r.y], ['e', r.x + r.b, my],
      ['se', r.x + r.b, r.y + r.t], ['s', mx, r.y + r.t], ['sw', r.x, r.y + r.t], ['w', r.x, my]];
  }

  function textWinkel(u) { return Math.abs(u.x) > 0.5 ? 0 : -90; }

  function bemassung(kt, k) {
    // Maßlinie innerhalb des Hauses
    const off = 22 * k;
    const ix = -kt.n.x * off, iy = -kt.n.y * off;
    const a = { x: kt.a.x + ix, y: kt.a.y + iy }, e = { x: kt.e.x + ix, y: kt.e.y + iy };
    const t = 5 * k;
    let s = el('line', { x1: r2(a.x), y1: r2(a.y), x2: r2(e.x), y2: r2(e.y), class: 'bemassung', 'vector-effect': 'non-scaling-stroke' });
    [a, e].forEach(p => {
      s += el('line', { x1: r2(p.x - kt.n.x * t), y1: r2(p.y - kt.n.y * t), x2: r2(p.x + kt.n.x * t), y2: r2(p.y + kt.n.y * t), class: 'bemassung', 'vector-effect': 'non-scaling-stroke' });
    });
    const fs = 12 * k;
    if (kt.laenge / k > 34) {
      const mx = (a.x + e.x) / 2 - kt.n.x * fs * 0.9, my = (a.y + e.y) / 2 - kt.n.y * fs * 0.9;
      s += el('text', { x: r2(mx), y: r2(my), 'font-size': r2(fs), 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'bemassung-text', transform: `rotate(${textWinkel(kt.u)} ${r2(mx)} ${r2(my)})` }, fmt(kt.laenge));
    }
    return s;
  }

  function seitenmarke(kt, k) {
    const s = ergebnis && ergebnis.seiten[kt.index];
    const off = (s ? s.abstand + s.breite : z.abstandIdeal + z.breite) + 22 * k;
    // bei 30 % der Kante, damit die Mitte für Lücken-Beschriftung frei bleibt
    const mx = kt.a.x + (kt.e.x - kt.a.x) * 0.3 + kt.n.x * off, my = kt.a.y + (kt.e.y - kt.a.y) * 0.3 + kt.n.y * off;
    const prio = !!z.prioritaet[kt.schluessel];
    return '<g class="seitenmarke' + (prio ? ' prio' : '') + '">' +
      el('circle', { cx: r2(mx), cy: r2(my), r: r2(12 * k), 'vector-effect': 'non-scaling-stroke' }) +
      el('text', { x: r2(mx), y: r2(my), 'font-size': r2(13 * k), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, kt.name) + '</g>';
  }

  function zeichneGeruest(k) {
    let s = '';
    ergebnis.seiten.forEach(seite => {
      const winkel = textWinkel(seite.kante.u);
      seite.felder.forEach(f => {
        const p = Opt.abschnittPolygon(seite, f.von, f.bis);
        s += el('polygon', { points: pts(p), class: 'feld', fill: farbe(f.laenge), 'vector-effect': 'non-scaling-stroke' });
        const fs = Math.min(12 * k, seite.breite * 0.45);
        if (f.laenge / k > 26 && seite.breite / k > 11) {
          const c = mitte(p);
          s += el('text', { x: r2(c.x), y: r2(c.y), 'font-size': r2(fs), 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'feld-text', transform: `rotate(${winkel} ${r2(c.x)} ${r2(c.y)})` }, f.laenge);
        }
      });
      if (seite.luecke > 0) {
        const p = Opt.abschnittPolygon(seite, seite.lueckeVon, seite.lueckeBis);
        s += el('polygon', { points: pts(p), class: 'luecke', 'vector-effect': 'non-scaling-stroke' });
        const c = mitte(p), off = seite.breite / 2 + 12 * k;
        const tx = c.x + seite.kante.n.x * off, ty = c.y + seite.kante.n.y * off;
        s += el('text', { x: r2(tx), y: r2(ty), 'font-size': r2(11 * k), 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'luecke-text', transform: `rotate(${winkel} ${r2(tx)} ${r2(ty)})` }, 'Blech ' + seite.luecke);
      }
      [['ueberstandStart', 0, -1], ['ueberstandEnde', seite.benoetigt, 1]].forEach(([feld, pos, richtung]) => {
        const u = seite[feld];
        if (!u) return;
        const p = Opt.abschnittPolygon(seite, pos, pos);
        s += el('line', { x1: r2(p[0].x), y1: r2(p[0].y), x2: r2(p[3].x), y2: r2(p[3].y), class: 'ueber-linie', 'vector-effect': 'non-scaling-stroke' });
        const q = Opt.abschnittPolygon(seite, pos + richtung * u / 2, pos + richtung * u / 2);
        const off = 12 * k;
        const tx = q[3].x + seite.kante.n.x * off, ty = q[3].y + seite.kante.n.y * off;
        s += el('text', { x: r2(tx), y: r2(ty), 'font-size': r2(11 * k), 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'ueber-text', transform: `rotate(${winkel} ${r2(tx)} ${r2(ty)})` }, 'Ü ' + u);
      });
    });
    return '<g>' + s + '</g>';
  }
  function mitte(p) { return { x: (p[0].x + p[2].x) / 2, y: (p[0].y + p[2].y) / 2 }; }

  function zeigeMassstab(k) {
    const ziel = 120 * k;
    const stufen = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
    const l = stufen.reduce((b, s) => (s <= ziel ? s : b), 10);
    $('massstab').innerHTML = '<i style="width:' + Math.round(l / k) + 'px"></i>' + (l >= 100 ? fmt(l / 100) + ' m' : l + ' cm');
  }

  /* ---------- Maus / Touch ---------- */
  let zug = null;
  const zeiger = new Map();

  svg.addEventListener('pointerdown', ev => {
    svg.setPointerCapture(ev.pointerId);
    zeiger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (zeiger.size === 2) { // Zwei Finger: zoomen
      const [a, b] = [...zeiger.values()];
      zug = { art: 'pinch', abstand: Math.hypot(a.x - b.x, a.y - b.y), m: ansicht.m };
      return;
    }
    const w = welt(ev);
    const ziel = ev.target;
    if (werkzeug === 'prio' && ziel.dataset && ziel.dataset.kante) {
      merken();
      const key = ziel.dataset.kante;
      if (z.prioritaet[key]) delete z.prioritaet[key]; else z.prioritaet[key] = true;
      zug = null;
      allesNeu();
      return;
    }
    if (werkzeug === 'bearbeiten' && ziel.dataset && ziel.dataset.griff) {
      const r = z.rechtecke.find(q => q.id === +ziel.dataset.id);
      zug = { art: 'groesse', griff: ziel.dataset.griff, r, start: { ...r }, w, vorher: schnappschuss() };
      return;
    }
    if (werkzeug === 'bearbeiten' && ziel.dataset && ziel.dataset.id) {
      const r = z.rechtecke.find(q => q.id === +ziel.dataset.id);
      z.auswahl = r.id;
      zug = { art: 'verschieben', r, start: { ...r }, w, vorher: schnappschuss() };
      zeigePanel(); zeichne();
      return;
    }
    zug = { art: 'schwenken', w, cx: ansicht.cx, cy: ansicht.cy, px: w.px, py: w.py };
  });

  svg.addEventListener('pointermove', ev => {
    if (zeiger.has(ev.pointerId)) zeiger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (!zug) return;
    if (zug.art === 'pinch') {
      if (zeiger.size < 2) return;
      const [a, b] = [...zeiger.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = svg.getBoundingClientRect();
      zoom((zug.m * d / zug.abstand) / ansicht.m, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      return;
    }
    const w = welt(ev);
    if (zug.art === 'schwenken') {
      ansicht.cx = zug.cx - (w.px - zug.px) / ansicht.m;
      ansicht.cy = zug.cy - (w.py - zug.py) / ansicht.m;
      zeichne();
      return;
    }
    const dx = w.x - zug.w.x, dy = w.y - zug.w.y;
    const schwelle = 12 / ansicht.m;
    const andere = z.rechtecke.filter(q => q !== zug.r);
    const kx = andere.flatMap(q => [q.x, q.x + q.b]), ky = andere.flatMap(q => [q.y, q.y + q.t]);
    const s = zug.start, r = zug.r;
    if (zug.art === 'verschieben') {
      r.x = fangeVerschiebung(s.x + dx, s.b, kx, schwelle);
      r.y = fangeVerschiebung(s.y + dy, s.t, ky, schwelle);
    } else {
      const g = zug.griff, MIN = 20;
      if (g.includes('e')) { const re = fange(s.x + s.b + dx, kx, schwelle); r.b = Math.max(MIN, re - s.x); }
      if (g.includes('w')) { const li = Math.min(fange(s.x + dx, kx, schwelle), s.x + s.b - MIN); r.x = li; r.b = s.x + s.b - li; }
      if (g.includes('s')) { const un = fange(s.y + s.t + dy, ky, schwelle); r.t = Math.max(MIN, un - s.y); }
      if (g.includes('n')) { const ob = Math.min(fange(s.y + dy, ky, schwelle), s.y + s.t - MIN); r.y = ob; r.t = s.y + s.t - ob; }
    }
    zug.bewegt = true;
    zeigeMasse();
    berechne(false);
  });

  function beende(ev) {
    zeiger.delete(ev.pointerId);
    if (!zug) return;
    if (zug.art === 'pinch') { if (zeiger.size < 2) zug = null; return; }
    if ((zug.art === 'verschieben' || zug.art === 'groesse') && zug.bewegt) {
      verlauf.zurueck.push(zug.vorher); verlauf.vor = [];
      allesNeu();
    }
    zug = null;
  }
  svg.addEventListener('pointerup', beende);
  svg.addEventListener('pointercancel', beende);

  // Einrasten: an Kanten anderer Rechtecke, sonst am Raster
  function fange(wert, kandidaten, schwelle) {
    let best = null, bd = schwelle;
    kandidaten.forEach(c => { const d = Math.abs(c - wert); if (d <= bd) { bd = d; best = c; } });
    if (best !== null) return best;
    const st = +z.raster || 1;
    return Math.round(wert / st) * st;
  }
  function fangeVerschiebung(start, groesse, kandidaten, schwelle) {
    let best = null, bd = schwelle;
    kandidaten.forEach(c => {
      if (Math.abs(c - start) <= bd) { bd = Math.abs(c - start); best = c; }
      if (Math.abs(c - (start + groesse)) <= bd) { bd = Math.abs(c - (start + groesse)); best = c - groesse; }
    });
    if (best !== null) return best;
    const st = +z.raster || 1;
    return Math.round(start / st) * st;
  }

  svg.addEventListener('wheel', ev => {
    ev.preventDefault();
    const w = welt(ev);
    zoom(Math.exp(-ev.deltaY * 0.0015), w.px, w.py);
  }, { passive: false });

  /* ---------- Panel ---------- */
  function zeigePanel() {
    $('rechteckliste').innerHTML = z.rechtecke.map((r, i) =>
      `<li data-id="${r.id}" class="${r.id === z.auswahl ? 'aktiv' : ''}"><span>Rechteck ${i + 1}: ${fmt(r.b)} × ${fmt(r.t)} cm</span><button type="button" data-weg="${r.id}" aria-label="Rechteck ${i + 1} löschen">×</button></li>`).join('');
    zeigeMasse();
    $('raster').value = String(z.raster);
    $('breite').value = z.breite;
    const sortiert = z.laengen.map((l, i) => ({ l, i })).sort((a, b) => b.l - a.l);
    $('laengenliste').innerHTML = sortiert.map(({ l, i }) =>
      `<li><i style="background:${farbe(l)}"></i><input type="number" min="1" step="1" value="${l}" data-laenge="${i}" aria-label="Feldlänge in cm" inputmode="numeric"><button type="button" data-laenge-weg="${i}" aria-label="Länge ${l} cm entfernen">×</button></li>`).join('');
    $('d-min').value = z.abstandMin; $('d-ideal').value = z.abstandIdeal; $('d-max').value = z.abstandMax;
    $('vorrang').value = z.vorrang;
    $('vorrang').options[1].textContent = 'Wandabstand ' + z.abstandIdeal + ' cm halten';
    $('modus-ueberstand').setAttribute('aria-checked', z.modus === 'ueberstand');
    $('modus-luecke').setAttribute('aria-checked', z.modus === 'luecke');
    $('wz-bearbeiten').setAttribute('aria-checked', werkzeug === 'bearbeiten');
    $('wz-prio').setAttribute('aria-checked', werkzeug === 'prio');
    $('btn-zurueck').disabled = !verlauf.zurueck.length;
    $('btn-vor').disabled = !verlauf.vor.length;
    $('btn-loeschen').disabled = !z.rechtecke.find(r => r.id === z.auswahl);
    $('legende').innerHTML = sortiert.map(({ l }) => `<span><i style="background:${farbe(l)}"></i>${l} cm</span>`).join('') +
      '<span><i style="background:repeating-linear-gradient(45deg,#c4261d 0 2px,transparent 2px 6px)"></i>Lücke (Blech)</span><span><i style="background:#ffe600"></i>priorisierte Seite</span>';
  }
  function zeigeMasse() {
    const r = z.rechtecke.find(q => q.id === z.auswahl);
    ['x', 'y', 'b', 't'].forEach(k => { const f = $('r-' + k); f.disabled = !r; if (document.activeElement !== f) f.value = r ? r[k] : ''; });
    if (kontur && kontur.punkte.length) {
      const umfang = kontur.kanten.reduce((a, k) => a + k.laenge, 0);
      $('kontur-info').textContent = `Außenkontur: ${kontur.kanten.length} Seiten, Umfang ${fmt(umfang / 100, 2)} m, Grundfläche ${fmt(kontur.flaeche / 10000, 1)} m².`;
    } else $('kontur-info').textContent = '';
  }

  $('rechteckliste').addEventListener('click', ev => {
    const weg = ev.target.closest('[data-weg]');
    if (weg) { loescheRechteck(+weg.dataset.weg); return; }
    const li = ev.target.closest('li');
    if (li) { z.auswahl = +li.dataset.id; zeigePanel(); zeichne(); }
  });
  ['x', 'y', 'b', 't'].forEach(k => {
    $('r-' + k).addEventListener('change', ev => {
      const r = z.rechtecke.find(q => q.id === z.auswahl);
      const v = Math.round(+ev.target.value);
      if (!r || !isFinite(v) || ((k === 'b' || k === 't') && v < 1)) { zeigeMasse(); return; }
      merken(); r[k] = v; allesNeu();
    });
  });
  function loescheRechteck(id) {
    merken();
    z.rechtecke = z.rechtecke.filter(r => r.id !== id);
    if (z.auswahl === id) z.auswahl = z.rechtecke.length ? z.rechtecke[z.rechtecke.length - 1].id : null;
    allesNeu();
  }
  $('btn-loeschen').addEventListener('click', () => { if (z.auswahl) loescheRechteck(z.auswahl); });
  $('btn-neu').addEventListener('click', () => {
    merken();
    const id = Math.max(0, ...z.rechtecke.map(r => r.id)) + 1;
    let x = 0, y = 0;
    if (z.rechtecke.length) { // rechts oben an die bestehende Form anlegen
      x = Math.max(...z.rechtecke.map(r => r.x + r.b));
      y = Math.min(...z.rechtecke.map(r => r.y));
    }
    z.rechtecke.push({ id, x, y, b: 400, t: 400 });
    z.auswahl = id;
    allesNeu(); einpassen(); zeichne();
  });
  document.querySelectorAll('[data-vorlage]').forEach(b => b.addEventListener('click', () => {
    merken();
    z.rechtecke = VORLAGEN[b.dataset.vorlage].map((r, i) => ({ id: i + 1, ...r }));
    z.auswahl = 1; z.prioritaet = {}; z.seitenModus = {};
    allesNeu(); einpassen(); zeichne();
  }));
  $('raster').addEventListener('change', ev => { z.raster = +ev.target.value; speichern(); });

  $('breite').addEventListener('change', ev => {
    const v = Math.round(+ev.target.value);
    if (v > 0) { merken(); z.breite = v; }
    allesNeu();
  });
  $('laengenliste').addEventListener('change', ev => {
    const i = ev.target.dataset.laenge;
    if (i === undefined) return;
    const v = Math.round(+ev.target.value);
    if (v > 0) { merken(); z.laengen[+i] = v; z.laengen = [...new Set(z.laengen)]; }
    allesNeu();
  });
  $('laengenliste').addEventListener('click', ev => {
    const b = ev.target.closest('[data-laenge-weg]');
    if (!b) return;
    if (z.laengen.length <= 1) { $('export-info').textContent = 'Mindestens eine Feldlänge wird benötigt.'; return; }
    merken(); z.laengen.splice(+b.dataset.laengeWeg, 1); allesNeu();
  });
  $('neue-laenge').addEventListener('submit', ev => {
    ev.preventDefault();
    const v = Math.round(+$('laenge-neu').value);
    if (v > 0 && !z.laengen.includes(v)) { merken(); z.laengen.push(v); $('laenge-neu').value = ''; allesNeu(); }
  });
  $('btn-standard').addEventListener('click', () => {
    merken(); z.breite = Opt.STANDARD.breite; z.laengen = Opt.STANDARD.laengen.slice();
    z.abstandMin = 20; z.abstandIdeal = 25; z.abstandMax = 28; allesNeu();
  });
  $('modus-ueberstand').addEventListener('click', () => { merken(); z.modus = 'ueberstand'; allesNeu(); });
  $('modus-luecke').addEventListener('click', () => { merken(); z.modus = 'luecke'; allesNeu(); });
  [['d-min', 'abstandMin'], ['d-ideal', 'abstandIdeal'], ['d-max', 'abstandMax']].forEach(([id, key]) => {
    $(id).addEventListener('change', ev => {
      const v = Math.round(+ev.target.value);
      if (isFinite(v) && v >= 0) { merken(); z[key] = v; }
      if (z.abstandMin > z.abstandMax) [z.abstandMin, z.abstandMax] = [z.abstandMax, z.abstandMin];
      z.abstandIdeal = Math.min(z.abstandMax, Math.max(z.abstandMin, z.abstandIdeal));
      allesNeu();
    });
  });
  $('vorrang').addEventListener('change', ev => { merken(); z.vorrang = ev.target.value; allesNeu(); });
  $('btn-prio-weg').addEventListener('click', () => { merken(); z.prioritaet = {}; allesNeu(); });

  function setzeWerkzeug(w) { werkzeug = w; zeigePanel(); zeichne(); }
  $('wz-bearbeiten').addEventListener('click', () => setzeWerkzeug('bearbeiten'));
  $('wz-prio').addEventListener('click', () => setzeWerkzeug('prio'));
  $('btn-zurueck').addEventListener('click', zurueck);
  $('btn-vor').addEventListener('click', vor);
  $('btn-plus').addEventListener('click', () => zoom(1.25));
  $('btn-minus').addEventListener('click', () => zoom(0.8));
  $('btn-einpassen').addEventListener('click', () => { einpassen(); zeichne(); });
  document.addEventListener('keydown', ev => {
    if (ev.target.matches('input, select')) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? vor() : zurueck(); }
    else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') { ev.preventDefault(); vor(); }
    else if ((ev.key === 'Delete' || ev.key === 'Backspace') && z.auswahl) { ev.preventDefault(); loescheRechteck(z.auswahl); }
  });

  /* ---------- Ergebnis ---------- */
  function feldText(teile) {
    const n = {};
    teile.forEach(t => { n[t] = (n[t] || 0) + 1; });
    return Object.keys(n).map(Number).sort((a, b) => b - a).map(l => ({ l, n: n[l] }));
  }
  function eckText(s) {
    const a = (au, d) => (au ? 'Außen' : 'Innen') + 'ecke ' + (d ? 'durchlaufend' : 'anstoßend');
    return 'Anfang: ' + a(s.startAussen, s.startDurchlaufend) + '<br>Ende: ' + a(s.endeAussen, s.endeDurchlaufend);
  }
  function zeigeErgebnis() {
    if (!ergebnis) return;
    const w = (kontur.fehler || []).concat(ergebnis.warnungen);
    $('warnungen').innerHTML = w.length ? w.map(t => '<p>' + t + '</p>').join('') : '';
    const sl = ergebnis.stueckliste;
    $('kennzahlen').innerHTML = [
      [sl.anzahlFelder, 'Felder'],
      [fmt(sl.gesamtLaenge / 100, 2) + ' m', 'Gerüstlänge'],
      [ergebnis.seiten.length, 'Seiten'],
      [ergebnis.seiten.filter(s => s.typ !== 'exakt').length ? 'nein' : 'ja', 'alles exakt']
    ].map(([b, t]) => `<div><b>${b}</b><span>${t}</span></div>`).join('');

    $('seitentabelle').className = 'seitentabelle stack';
    $('seitentabelle').innerHTML = '<thead><tr><th>Seite</th><th class="zahl">Wand</th><th class="zahl">Abstand</th><th class="zahl">Gerüst</th><th>Felder</th><th>Überstand / Lücke</th><th>Ecken</th><th>Modus</th><th>Prio</th></tr></thead><tbody>' +
      ergebnis.seiten.map(s => {
        const rest = s.typ === 'ueberstand' ? `<span class="rot">Ü ${s.ueberstandStart} / ${s.ueberstandEnde} cm</span>`
          : s.typ === 'luecke' ? `<span class="rot">Lücke ${s.luecke} cm</span>`
            : s.typ === 'kollision' ? '<span class="rot">zu kurz</span>' : 'exakt';
        const chips = feldText(s.teile).map(({ l, n }) => `<span class="chip" style="background:${farbe(l)}">${n} × ${l}</span>`).join(' ') || '–';
        const m = z.seitenModus[s.schluessel] || '';
        return `<tr><td><span class="marke${s.prioritaet ? ' prio' : ''}">${s.name}</span></td>` +
          `<td class="zahl">${fmt(s.wandLaenge)} cm</td><td class="zahl">${s.abstand} cm</td>` +
          `<td class="zahl">${fmt(s.summe)} cm</td><td>${chips}</td><td>${rest}</td><td>${eckText(s)}</td>` +
          `<td><select data-seitenmodus="${s.schluessel}" aria-label="Modus Seite ${s.name}"><option value=""${m === '' ? ' selected' : ''}>Standard</option><option value="ueberstand"${m === 'ueberstand' ? ' selected' : ''}>Überstand</option><option value="luecke"${m === 'luecke' ? ' selected' : ''}>Lücke</option></select></td>` +
          `<td><input type="checkbox" data-prio="${s.schluessel}" ${s.prioritaet ? 'checked' : ''} aria-label="Seite ${s.name} priorisieren"></td></tr>`;
      }).join('') + '</tbody>';

    const zeilen = sl.felder.map(f => `<tr><td><span class="chip" style="background:${farbe(f.laenge)}">${f.laenge} cm</span></td><td class="zahl">${f.anzahl}</td><td class="zahl">${fmt(f.anzahl * f.laenge / 100, 2)} m</td></tr>`).join('');
    const bleche = sl.bleche.map(b => `<tr><td>Belagblech ${b.breite} cm</td><td class="zahl">${b.anzahl}</td><td class="zahl"></td></tr>`).join('');
    $('stuecktabelle').innerHTML = '<thead><tr><th>Feldlänge</th><th class="zahl">Anzahl</th><th class="zahl">Länge</th></tr></thead><tbody>' + zeilen + bleche +
      `</tbody><tfoot><tr><td>Summe Felder (Breite ${z.breite} cm)</td><td class="zahl">${sl.anzahlFelder}</td><td class="zahl">${fmt(sl.gesamtLaenge / 100, 2)} m</td></tr></tfoot>`;
    zeigePanel();
  }
  $('seitentabelle').addEventListener('change', ev => {
    const t = ev.target;
    if (t.dataset.seitenmodus) {
      merken();
      if (t.value) z.seitenModus[t.dataset.seitenmodus] = t.value; else delete z.seitenModus[t.dataset.seitenmodus];
      allesNeu();
    } else if (t.dataset.prio) {
      merken();
      if (t.checked) z.prioritaet[t.dataset.prio] = true; else delete z.prioritaet[t.dataset.prio];
      allesNeu();
    }
  });

  /* ---------- Export ---------- */
  function csv() {
    const z1 = (v) => String(v).replace('.', ',');
    const zeilen = [['Gerüstplaner – Stückliste'], ['Erstellt am', new Date().toLocaleDateString('de-DE')], ['Gerüstbreite (cm)', z.breite], [],
      ['Feldlänge (cm)', 'Anzahl', 'Länge gesamt (m)']];
    ergebnis.stueckliste.felder.forEach(f => zeilen.push([f.laenge, f.anzahl, z1((f.anzahl * f.laenge / 100).toFixed(2))]));
    zeilen.push(['Summe', ergebnis.stueckliste.anzahlFelder, z1((ergebnis.stueckliste.gesamtLaenge / 100).toFixed(2))]);
    if (ergebnis.stueckliste.bleche.length) {
      zeilen.push([], ['Belagblech Breite (cm)', 'Anzahl']);
      ergebnis.stueckliste.bleche.forEach(b => zeilen.push([b.breite, b.anzahl]));
    }
    zeilen.push([], ['Seite', 'Wandlänge (cm)', 'Wandabstand (cm)', 'Gerüstlänge (cm)', 'Felder', 'Überstand Anfang (cm)', 'Überstand Ende (cm)', 'Lücke/Blech (cm)']);
    ergebnis.seiten.forEach(s => zeilen.push([s.name, s.wandLaenge, s.abstand, s.summe, s.teile.join(' + '), s.ueberstandStart, s.ueberstandEnde, s.luecke]));
    return '﻿' + zeilen.map(r => r.map(v => /[;"\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(';')).join('\r\n');
  }
  $('btn-csv').addEventListener('click', () => {
    if (!ergebnis) return;
    try {
      const url = URL.createObjectURL(new Blob([csv()], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = 'Gerüst Stückliste.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      $('export-info').textContent = 'CSV wurde erstellt. Falls kein Download startet: „CSV kopieren“ nutzen und in Excel einfügen.';
    } catch (e) { $('export-info').textContent = 'Download nicht möglich. Bitte „CSV kopieren“ nutzen.'; }
  });
  $('btn-csv-kopieren').addEventListener('click', async () => {
    if (!ergebnis) return;
    try { await navigator.clipboard.writeText(csv().slice(1)); $('export-info').textContent = 'Stückliste in die Zwischenablage kopiert.'; }
    catch (e) { $('export-info').textContent = 'Kopieren nicht erlaubt in dieser Umgebung.'; }
  });
  $('btn-druck').addEventListener('click', () => {
    document.body.classList.add('druck');
    einpassen(); zeichne();
    try { window.print(); } catch (e) { /* Druck evtl. gesperrt */ }
  });
  $('btn-drucken').addEventListener('click', () => { try { window.print(); } catch (e) { /* gesperrt */ } });
  $('btn-druck-ende').addEventListener('click', () => { document.body.classList.remove('druck'); einpassen(); zeichne(); });
  window.addEventListener('beforeprint', () => { einpassen(); zeichne(); });

  /* ---------- Start ---------- */
  const beobachter = new ResizeObserver(() => { if (ansicht) zeichne(); });
  beobachter.observe(leinwand);
  einpassen();
  zeigePanel();
  berechne(true);
}
