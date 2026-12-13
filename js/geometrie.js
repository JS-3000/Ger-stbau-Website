/*
 * Geometrie: Vereinigung achsparalleler Rechtecke zu einer rechtwinkligen
 * Außenkontur (Polygon), Kanten mit Richtung und Außennormale, Eckentypen.
 *
 * Koordinaten in cm, x nach rechts, y nach unten (wie am Bildschirm).
 * Die Kontur wird im Uhrzeigersinn (am Bildschirm) durchlaufen, das Haus
 * liegt also immer rechts der Laufrichtung.
 */
(function (root) {
  'use strict';

  function eindeutigSortiert(werte) {
    return Array.from(new Set(werte)).sort(function (a, b) { return a - b; });
  }

  /**
   * Berechnet die Außenkontur der Vereinigung aller Rechtecke.
   * @param {Array<{x:number,y:number,b:number,t:number}>} rechtecke  b = Breite (x), t = Tiefe (y)
   * @returns {{punkte:Array<{x,y}>, kanten:Array, ecken:Array, fehler:Array<string>, flaeche:number}}
   */
  function berechneKontur(rechtecke) {
    var fehler = [];
    var gueltig = (rechtecke || []).filter(function (r) { return r.b > 0 && r.t > 0; });
    if (!gueltig.length) return { punkte: [], kanten: [], ecken: [], fehler: ['Kein Rechteck vorhanden.'], flaeche: 0 };

    var xs = eindeutigSortiert([].concat.apply([], gueltig.map(function (r) { return [r.x, r.x + r.b]; })));
    var ys = eindeutigSortiert([].concat.apply([], gueltig.map(function (r) { return [r.y, r.y + r.t]; })));
    var nx = xs.length - 1, ny = ys.length - 1;

    // Rasterzellen belegen
    var belegt = [];
    var flaeche = 0;
    for (var i = 0; i < nx; i++) {
      belegt[i] = [];
      var cx = (xs[i] + xs[i + 1]) / 2;
      for (var j = 0; j < ny; j++) {
        var cy = (ys[j] + ys[j + 1]) / 2;
        var drin = gueltig.some(function (r) { return cx > r.x && cx < r.x + r.b && cy > r.y && cy < r.y + r.t; });
        belegt[i][j] = drin;
        if (drin) flaeche += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
      }
    }
    function voll(i, j) { return i >= 0 && j >= 0 && i < nx && j < ny && belegt[i][j]; }

    // Gerichtete Randkanten (Uhrzeigersinn am Bildschirm)
    var randkanten = [];
    for (i = 0; i < nx; i++) {
      for (j = 0; j < ny; j++) {
        if (!belegt[i][j]) continue;
        var x0 = xs[i], x1 = xs[i + 1], y0 = ys[j], y1 = ys[j + 1];
        if (!voll(i, j - 1)) randkanten.push({ a: { x: x0, y: y0 }, e: { x: x1, y: y0 } }); // oben
        if (!voll(i + 1, j)) randkanten.push({ a: { x: x1, y: y0 }, e: { x: x1, y: y1 } }); // rechts
        if (!voll(i, j + 1)) randkanten.push({ a: { x: x1, y: y1 }, e: { x: x0, y: y1 } }); // unten
        if (!voll(i - 1, j)) randkanten.push({ a: { x: x0, y: y1 }, e: { x: x0, y: y0 } }); // links
      }
    }

    function schluessel(p) { return p.x + ',' + p.y; }
    var abStart = {};
    randkanten.forEach(function (k) {
      var s = schluessel(k.a);
      (abStart[s] = abStart[s] || []).push(k);
    });
    Object.keys(abStart).forEach(function (s) {
      if (abStart[s].length > 1) fehler.push('Rechtecke berühren sich nur an einer Ecke (bei ' + s.replace(',', ' / ') + ' cm). Bitte verbinden oder trennen.');
    });

    // Kanten zu geschlossenen Schleifen verketten
    var benutzt = new Set();
    var schleifen = [];
    randkanten.forEach(function (start) {
      if (benutzt.has(start)) return;
      var schleife = [];
      var k = start;
      var schutz = 0;
      while (k && !benutzt.has(k) && schutz++ < 100000) {
        benutzt.add(k);
        schleife.push(k);
        var weiter = (abStart[schluessel(k.e)] || []).filter(function (n) { return !benutzt.has(n); });
        // Bei Mehrdeutigkeit (Eckberührung) rechts abbiegen bevorzugen
        if (weiter.length > 1) {
          var d = richtung(k.a, k.e);
          weiter.sort(function (p, q) { return kreuz(d, richtung(q.a, q.e)) - kreuz(d, richtung(p.a, p.e)); });
        }
        k = weiter[0];
      }
      schleifen.push(schleife);
    });

    // Größte Schleife mit positiver Fläche (im Uhrzeigersinn) ist die Außenkontur
    var beste = null, besteFl = -Infinity;
    schleifen.forEach(function (s) {
      var fl = polygonFlaeche(s.map(function (k) { return k.a; }));
      if (fl > besteFl) { besteFl = fl; beste = s; }
    });
    var aussen = schleifen.filter(function (s) { return polygonFlaeche(s.map(function (k) { return k.a; })) > 0; });
    if (aussen.length > 1) fehler.push('Die Rechtecke bilden mehrere getrennte Gebäude. Es wird nur das größte berechnet.');
    if (schleifen.length > aussen.length) fehler.push('Der Grundriss hat einen geschlossenen Innenhof. Dieser wird ignoriert.');

    var punkte = vereinfache(beste.map(function (k) { return k.a; }));
    punkte = startObenLinks(punkte);
    var kanten = baueKanten(punkte);
    var ecken = baueEcken(kanten);
    return { punkte: punkte, kanten: kanten, ecken: ecken, fehler: fehler, flaeche: flaeche };
  }

  function richtung(a, e) {
    var dx = e.x - a.x, dy = e.y - a.y, l = Math.hypot(dx, dy) || 1;
    return { x: dx / l, y: dy / l };
  }
  function kreuz(u, v) { return u.x * v.y - u.y * v.x; }

  // Fläche mit Vorzeichen: positiv bei Uhrzeigersinn am Bildschirm (y nach unten)
  function polygonFlaeche(p) {
    var s = 0;
    for (var i = 0; i < p.length; i++) {
      var a = p[i], b = p[(i + 1) % p.length];
      s += a.x * b.y - b.x * a.y;
    }
    return s / 2;
  }

  // Kollineare Zwischenpunkte entfernen
  function vereinfache(p) {
    var ergebnis = p.slice();
    var geaendert = true;
    while (geaendert && ergebnis.length > 3) {
      geaendert = false;
      for (var i = 0; i < ergebnis.length; i++) {
        var a = ergebnis[(i - 1 + ergebnis.length) % ergebnis.length], b = ergebnis[i], c = ergebnis[(i + 1) % ergebnis.length];
        if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) {
          ergebnis.splice(i, 1);
          geaendert = true;
          break;
        }
      }
    }
    return ergebnis;
  }

  // Beginn beim obersten, linkesten Punkt, dessen Kante nach rechts läuft
  function startObenLinks(p) {
    var best = 0;
    for (var i = 1; i < p.length; i++) {
      if (p[i].y < p[best].y || (p[i].y === p[best].y && p[i].x < p[best].x)) best = i;
    }
    return p.slice(best).concat(p.slice(0, best));
  }

  function baueKanten(punkte) {
    var n = punkte.length;
    return punkte.map(function (a, i) {
      var e = punkte[(i + 1) % n];
      var u = richtung(a, e);
      return {
        index: i,
        name: seitenName(i),
        a: a,
        e: e,
        laenge: Math.round(Math.hypot(e.x - a.x, e.y - a.y)),
        u: u,
        // Außennormale: Haus liegt rechts, außen also links der Laufrichtung
        n: { x: u.y, y: -u.x },
        schluessel: kantenSchluessel(a, e)
      };
    });
  }

  /** Ecke i liegt am Anfang von Kante i (zwischen Kante i-1 und i). */
  function baueEcken(kanten) {
    var n = kanten.length;
    return kanten.map(function (k, i) {
      var vor = kanten[(i - 1 + n) % n];
      var c = kreuz(vor.u, k.u);
      return { index: i, punkt: k.a, aussen: c > 0, vorher: vor.index, nachher: k.index };
    });
  }

  function seitenName(i) {
    var s = '';
    i = i + 1;
    while (i > 0) { var r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }

  function kantenSchluessel(a, e) {
    return a.x + ',' + a.y + '>' + e.x + ',' + e.y;
  }

  /** Rechteck-Hilfen für Tests und Darstellung */
  function rechteckUeberlappung(p, q) {
    var w = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0);
    var h = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0);
    return { w: w, h: h, flaeche: (w > 0 && h > 0) ? w * h : 0 };
  }

  var Geometrie = {
    berechneKontur: berechneKontur,
    polygonFlaeche: polygonFlaeche,
    seitenName: seitenName,
    rechteckUeberlappung: rechteckUeberlappung
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Geometrie;
  else root.Geometrie = Geometrie;
})(typeof self !== 'undefined' ? self : this);
