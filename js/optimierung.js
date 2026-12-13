/*
 * Optimierung: wählt pro Hausseite Wandabstand, Eckstoß (durchlaufend oder
 * anstoßend) und die Feldlängen so, dass das Gerüst lückenlos um das Haus
 * läuft und möglichst wenige, möglichst große Felder verwendet werden.
 *
 * Unabhängig von Oberfläche und Zeichnung. Erwartet eine Kontur aus geometrie.js.
 */
(function (root) {
  'use strict';

  var STANDARD = {
    breite: 78,
    laengen: [73, 109, 157, 207, 257, 307],
    abstandMin: 20,
    abstandMax: 28,
    abstandIdeal: 25,
    modus: 'ueberstand',      // 'ueberstand' (Modus 1) oder 'luecke' (Modus 2)
    seitenModus: {},          // Kantenschlüssel -> 'ueberstand' | 'luecke'
    prioritaet: {},           // Kantenschlüssel -> true (Seite läuft an den Ecken durch)
    idealVorrang: true        // true: erst 25 cm halten, dann wenige Felder; false: umgekehrt
  };

  // Gewichte der Kostenfunktion (lexikografisch gestaffelt)
  var G_KOLLISION = 1e12;     // Seite wird durch die Ecken negativ lang
  var G_BLOCKIERT = 1e10;     // Überstand wäre nur an anstoßenden Enden möglich
  var G_ABWEICHUNG = 1e6;     // je cm Überstand bzw. Lücke

  /* ---------- Zerlegung einer Länge in Felder ---------- */

  /**
   * Tabelle aller exakt erreichbaren Summen bis maxLaenge.
   * Für jede Summe: kleinste Feldanzahl; bei Gleichstand das größte erste Feld
   * (ergibt "große Felder zuerst").
   */
  function baueZerlegung(laengen, maxLaenge) {
    var L = laengen.filter(function (x) { return x > 0; }).map(Math.round)
      .filter(function (x, i, a) { return a.indexOf(x) === i; })
      .sort(function (a, b) { return b - a; });
    var max = Math.max(0, Math.ceil(maxLaenge));
    var anzahl = new Int32Array(max + 1).fill(-1);
    var wahl = new Int32Array(max + 1);
    anzahl[0] = 0;
    for (var t = 1; t <= max; t++) {
      var best = -1, bestTeil = 0;
      for (var k = 0; k < L.length; k++) {  // absteigend: bei Gleichstand gewinnt das größte Feld
        var s = L[k];
        if (s <= t && anzahl[t - s] >= 0) {
          var c = anzahl[t - s] + 1;
          if (best < 0 || c < best) { best = c; bestTeil = s; }
        }
      }
      anzahl[t] = best;
      wahl[t] = bestTeil;
    }
    // nächste erreichbare Summe nach oben / unten
    var hoch = new Int32Array(max + 1), runter = new Int32Array(max + 1);
    var letzte = 0;
    for (t = 0; t <= max; t++) { if (anzahl[t] >= 0) letzte = t; runter[t] = letzte; }
    var naechste = -1;
    for (t = max; t >= 0; t--) { if (anzahl[t] >= 0) naechste = t; hoch[t] = naechste; }

    function teile(summe) {
      var r = [];
      while (summe > 0) { r.push(wahl[summe]); summe -= wahl[summe]; }
      return r.sort(function (a, b) { return b - a; });
    }
    return {
      laengen: L, max: max, anzahl: anzahl, teile: teile,
      exakt: function (t) { return t >= 0 && t <= max && anzahl[t] >= 0; },
      hoch: function (t) { return t < 0 ? 0 : (t > max ? -1 : hoch[t]); },
      runter: function (t) { return t < 0 ? -1 : runter[Math.min(t, max)]; },
      kleinste: L.length ? L[L.length - 1] : 0,
      groesste: L.length ? L[0] : 0
    };
  }

  /* ---------- Eckgeometrie ---------- */

  /**
   * Verlängerung einer Seite über ihre Hauskante hinaus an einer Ecke.
   * Außenecke: durchlaufend = Abstand der Nachbarseite + Gerüstbreite, anstoßend = Abstand der Nachbarseite.
   * Innenecke: durchlaufend = -Abstand der Nachbarseite, anstoßend = -(Abstand der Nachbarseite + Gerüstbreite).
   */
  function eckVerlaengerung(aussen, durchlaufend, abstandNachbar, breite) {
    if (aussen) return durchlaufend ? abstandNachbar + breite : abstandNachbar;
    return durchlaufend ? -abstandNachbar : -(abstandNachbar + breite);
  }

  /* ---------- Bewertung einer Seite ---------- */

  function bewerteSeite(Z, benoetigt, modus, startFrei, endeFrei, gw) {
    var r = { benoetigt: benoetigt, teile: [], summe: 0, abweichung: 0, typ: 'exakt', kosten: 0, blockiert: false };
    if (benoetigt < 0) { r.typ = 'kollision'; r.kosten = G_KOLLISION + (-benoetigt) * G_ABWEICHUNG; return r; }
    if (benoetigt === 0) return r;
    var summe;
    if (Z.exakt(benoetigt)) {
      summe = benoetigt;
    } else if (modus === 'luecke') {
      summe = Z.runter(benoetigt);
      r.typ = 'luecke';
    } else {
      summe = Z.hoch(benoetigt);
      r.typ = 'ueberstand';
      if (!startFrei && !endeFrei) { r.blockiert = true; }
    }
    r.summe = summe;
    r.teile = Z.teile(summe);
    r.abweichung = Math.abs(summe - benoetigt);
    var klein = 0;
    r.teile.forEach(function (t) { klein += (Z.groesste - t) / Z.groesste; });
    r.kosten = r.abweichung * G_ABWEICHUNG + (r.blockiert ? G_BLOCKIERT : 0) +
      (r.teile.length + (r.typ === 'luecke' ? 1 : 0)) * gw.anzahl + klein * 0.01;
    return r;
  }

  /* ---------- Hauptberechnung ---------- */

  /**
   * @param kontur  Ergebnis von Geometrie.berechneKontur
   * @param eing    Einstellungen (siehe STANDARD)
   */
  function berechneGeruest(kontur, eing) {
    var e = Object.assign({}, STANDARD, eing || {});
    var kanten = kontur.kanten, ecken = kontur.ecken, n = kanten.length;
    var B = Math.round(e.breite);
    var warnungen = [];
    if (n < 4) return { seiten: [], stueckliste: stueckliste([], e), warnungen: ['Kein gültiger Grundriss.'], einstellungen: e };
    var laengen = (e.laengen || []).map(Math.round).filter(function (x) { return x > 0; });
    if (!laengen.length) return { seiten: [], stueckliste: stueckliste([], e), warnungen: ['Keine Feldlängen definiert.'], einstellungen: e };

    var D = [];
    var dMin = Math.round(Math.min(e.abstandMin, e.abstandMax)), dMax = Math.round(Math.max(e.abstandMin, e.abstandMax));
    for (var d = dMin; d <= dMax; d++) D.push(d);
    var ideal = Math.min(dMax, Math.max(dMin, Math.round(e.abstandIdeal)));
    var gw = e.idealVorrang ? { abstand: 1e3, anzahl: 10 } : { abstand: 1, anzahl: 1e4 };

    var maxWand = Math.max.apply(null, kanten.map(function (k) { return k.laenge; }));
    var Z = baueZerlegung(laengen, maxWand + 2 * (dMax + B) + Math.max.apply(null, laengen) * 2 + 10);

    var nD = D.length, K = nD * 2; // Zustand x = dIndex*2 + c
    var modi = kanten.map(function (k) { return e.seitenModus[k.schluessel] || e.modus; });
    var prio = kanten.map(function (k) { return !!e.prioritaet[k.schluessel]; });

    // erlaubte Eckwahl: c=1 -> Seite i (nachher) läuft durch, c=0 -> Seite i-1 (vorher) läuft durch
    var eckErlaubt = ecken.map(function (ek, i) {
      var pv = prio[(i - 1 + n) % n], pn = prio[i];
      if (pn && !pv) return [false, true];
      if (pv && !pn) return [true, false];
      return [true, true];
    });
    // Bei freier Wahl: kleiner Bonus, wenn die längere Seite durchläuft
    var eckStrafe = ecken.map(function (ek, i) {
      var lv = kanten[(i - 1 + n) % n].laenge, ln = kanten[i].laenge;
      if (lv === ln) return [0, 0];
      return lv > ln ? [0, 0.4] : [0.4, 0];
    });
    function G(i, x) {
      var di = x >> 1, c = x & 1;
      if (!eckErlaubt[i][c]) return Infinity;
      return Math.abs(D[di] - ideal) * gw.abstand + eckStrafe[i][c];
    }

    // Seitenkosten vorberechnen: F[i][dv][ci][cn][dn]
    var F = [], cache = {};
    for (var i = 0; i < n; i++) {
      var arr = new Float64Array(nD * 2 * 2 * nD);
      var ekA = ecken[i], ekE = ecken[(i + 1) % n];
      for (var dv = 0; dv < nD; dv++) for (var ci = 0; ci < 2; ci++) for (var cn = 0; cn < 2; cn++) for (var dn = 0; dn < nD; dn++) {
        var startDurch = ci === 1, endeDurch = cn === 0;
        var ls = kanten[i].laenge + eckVerlaengerung(ekA.aussen, startDurch, D[dv], B) + eckVerlaengerung(ekE.aussen, endeDurch, D[dn], B);
        var sf = ekA.aussen && startDurch, ef = ekE.aussen && endeDurch;
        var key = ls + '|' + modi[i] + '|' + (sf ? 1 : 0) + (ef ? 1 : 0);
        if (!(key in cache)) cache[key] = bewerteSeite(Z, ls, modi[i], sf, ef, gw).kosten;
        arr[((dv * 2 + ci) * 2 + cn) * nD + dn] = cache[key];
      }
      F.push(arr);
    }
    function f(i, xv, xi, xn) {
      return F[i][(((xv >> 1) * 2 + (xi & 1)) * 2 + (xn & 1)) * nD + (xn >> 1)];
    }

    // Dynamische Programmierung über den Ring (Fenster aus drei Nachbarseiten)
    function laufe(x0, x1, mitPfad) {
      var KK = K * K;
      var dp = new Float64Array(KK).fill(Infinity);
      var g0 = G(0, x0), g1 = G(1, x1);
      if (!isFinite(g0) || !isFinite(g1)) return { kosten: Infinity };
      dp[x0 * K + x1] = g0 + g1;
      var pfade = [];
      for (var i = 1; i <= n - 2; i++) {
        var neu = new Float64Array(KK).fill(Infinity);
        var vor = mitPfad ? new Int16Array(KK).fill(-1) : null;
        var Gn = new Float64Array(K);
        for (var x = 0; x < K; x++) Gn[x] = G(i + 1, x);
        for (var a = 0; a < K; a++) {
          for (var b = 0; b < K; b++) {
            var w = dp[a * K + b];
            if (w === Infinity) continue;
            for (var c = 0; c < K; c++) {
              if (Gn[c] === Infinity) continue;
              var v = w + f(i, a, b, c) + Gn[c];
              var idx = b * K + c;
              if (v < neu[idx]) { neu[idx] = v; if (vor) vor[idx] = a; }
            }
          }
        }
        dp = neu;
        if (mitPfad) pfade.push(vor);
      }
      var best = Infinity, bestIdx = -1;
      for (var a2 = 0; a2 < K; a2++) for (var b2 = 0; b2 < K; b2++) {
        var w2 = dp[a2 * K + b2];
        if (w2 === Infinity) continue;
        var tot = w2 + f(n - 1, a2, b2, x0) + f(0, b2, x0, x1);
        if (tot < best) { best = tot; bestIdx = a2 * K + b2; }
      }
      if (!mitPfad || bestIdx < 0) return { kosten: best };
      // Rückverfolgung
      var xs = new Array(n);
      xs[0] = x0; xs[1] = x1;
      var aa = Math.floor(bestIdx / K), bb = bestIdx % K;
      xs[n - 1] = bb; xs[n - 2] = aa;
      // Schritt i = j-1 erzeugte den Zustand (x_{j-1}, x_j) mit Vorgänger x_{j-2}
      for (var j = n - 1; j >= 3; j--) {
        xs[j - 2] = pfade[j - 2][xs[j - 1] * K + xs[j]];
      }
      return { kosten: best, x: xs };
    }

    var bestK = Infinity, bestStart = null;
    for (var x0 = 0; x0 < K; x0++) for (var x1 = 0; x1 < K; x1++) {
      var r = laufe(x0, x1, false);
      if (r.kosten < bestK) { bestK = r.kosten; bestStart = [x0, x1]; }
    }
    if (!bestStart) return { seiten: [], stueckliste: stueckliste([], e), warnungen: ['Keine gültige Eckausbildung möglich (Priorität prüfen).'], einstellungen: e };
    var loesung = laufe(bestStart[0], bestStart[1], true).x;

    // Ergebnis je Seite aufbauen
    var abst = loesung.map(function (x) { return D[x >> 1]; });
    var eckDurch = loesung.map(function (x) { return x & 1; }); // je Ecke i
    var seiten = kanten.map(function (k, i) {
      var iv = (i - 1 + n) % n, inx = (i + 1) % n;
      var ekA = ecken[i], ekE = ecken[inx];
      var startDurch = eckDurch[i] === 1, endeDurch = eckDurch[inx] === 0;
      var vStart = eckVerlaengerung(ekA.aussen, startDurch, abst[iv], B);
      var vEnde = eckVerlaengerung(ekE.aussen, endeDurch, abst[inx], B);
      var ls = k.laenge + vStart + vEnde;
      var sf = ekA.aussen && startDurch, ef = ekE.aussen && endeDurch;
      var bw = bewerteSeite(Z, ls, modi[i], sf, ef, gw);
      var s = {
        index: i, name: k.name, schluessel: k.schluessel, kante: k,
        wandLaenge: k.laenge, abstand: abst[i], breite: B,
        modus: modi[i], modusUeberschrieben: !!e.seitenModus[k.schluessel],
        prioritaet: prio[i],
        startDurchlaufend: startDurch, endeDurchlaufend: endeDurch,
        startAussen: ekA.aussen, endeAussen: ekE.aussen,
        verlaengerungStart: vStart, verlaengerungEnde: vEnde,
        benoetigt: ls, summe: bw.summe, teile: bw.teile, typ: bw.typ,
        abweichung: bw.abweichung, ueberstandStart: 0, ueberstandEnde: 0, luecke: 0,
        felder: [], warnungen: []
      };
      legeFelderAus(s, sf, ef);
      if (s.typ === 'kollision') s.warnungen.push('Seite ' + s.name + ' ist zu kurz: Die Gerüste der Nachbarseiten überschneiden sich hier um ' + (-ls) + ' cm (Innenhof bzw. Rücksprung zu schmal).');
      if (s.typ === 'ueberstand') {
        s.warnungen.push('Seite ' + s.name + ': Mit Wandabstand ' + dMin + '–' + dMax + ' cm geht die Länge nicht exakt auf. Kleinste Abweichung ' + s.abweichung + ' cm, gelöst durch Überstand' +
          (s.ueberstandStart && s.ueberstandEnde ? ' von ' + s.ueberstandStart + ' cm am Anfang und ' + s.ueberstandEnde + ' cm am Ende.' : ' von ' + s.abweichung + ' cm am ' + (s.ueberstandStart ? 'Anfang.' : 'Ende.')));
        if (bw.blockiert) s.warnungen.push('Achtung Seite ' + s.name + ': Beide Enden stoßen gegen ein anderes Gerüst, der Überstand kollidiert. Seite priorisieren oder Modus „Lücke“ wählen.');
      }
      if (s.typ === 'luecke') s.warnungen.push('Seite ' + s.name + ': Mit Wandabstand ' + dMin + '–' + dMax + ' cm geht die Länge nicht exakt auf. Kleinste Abweichung ' + s.abweichung + ' cm, gelöst durch eine Lücke in der Mitte (Blech ' + s.luecke + ' cm).');
      return s;
    });
    seiten.forEach(function (s) { warnungen = warnungen.concat(s.warnungen); });
    return { seiten: seiten, stueckliste: stueckliste(seiten, e), warnungen: warnungen, einstellungen: e, kosten: bestK };
  }

  /**
   * Verteilt die Felder einer Seite: große Felder an die Enden (abwechselnd links/rechts),
   * kleine in die Mitte. Bei Lücke bleibt diese zwischen beiden Hälften.
   * Positionen in cm entlang der Seite, 0 = Gerüstanfang ohne Überstand.
   */
  function legeFelderAus(s, startFrei, endeFrei) {
    var links = [], rechts = [], sl = 0, sr = 0;
    s.teile.forEach(function (t) {
      if (sl <= sr) { links.push(t); sl += t; } else { rechts.push(t); sr += t; }
    });
    var beginn = 0;
    if (s.typ === 'ueberstand') {
      var u = s.abweichung;
      if (startFrei && endeFrei) { s.ueberstandStart = Math.floor(u / 2); s.ueberstandEnde = u - s.ueberstandStart; }
      else if (startFrei) { s.ueberstandStart = u; }
      else if (endeFrei) { s.ueberstandEnde = u; }
      else { s.ueberstandStart = Math.floor(u / 2); s.ueberstandEnde = u - s.ueberstandStart; }
      beginn = -s.ueberstandStart;
    }
    var pos = beginn;
    links.forEach(function (t) { s.felder.push({ laenge: t, von: pos, bis: pos + t }); pos += t; });
    if (s.typ === 'luecke') {
      s.luecke = s.abweichung;
      s.lueckeVon = pos; s.lueckeBis = pos + s.luecke;
      pos += s.luecke;
    }
    rechts.slice().reverse().forEach(function (t) { s.felder.push({ laenge: t, von: pos, bis: pos + t }); pos += t; });
  }

  /** Weltkoordinaten (Polygon) eines Abschnitts von..bis entlang einer Seite. */
  function abschnittPolygon(s, von, bis) {
    var k = s.kante, u = k.u, nn = k.n;
    var ox = k.a.x - u.x * s.verlaengerungStart, oy = k.a.y - u.y * s.verlaengerungStart;
    var q0 = s.abstand, q1 = s.abstand + s.breite;
    function p(t, q) { return { x: ox + u.x * t + nn.x * q, y: oy + u.y * t + nn.y * q }; }
    return [p(von, q0), p(bis, q0), p(bis, q1), p(von, q1)];
  }

  /** Achsparalleles Rechteck {x0,y0,x1,y1} eines Abschnitts. */
  function abschnittRechteck(s, von, bis) {
    var pts = abschnittPolygon(s, von, bis);
    var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    return { x0: Math.min.apply(null, xs), y0: Math.min.apply(null, ys), x1: Math.max.apply(null, xs), y1: Math.max.apply(null, ys) };
  }

  function stueckliste(seiten, e) {
    var felder = {}, bleche = {}, anzahl = 0, laenge = 0;
    seiten.forEach(function (s) {
      s.teile.forEach(function (t) { felder[t] = (felder[t] || 0) + 1; anzahl++; laenge += t; });
      if (s.luecke > 0) bleche[s.luecke] = (bleche[s.luecke] || 0) + 1;
    });
    var fl = Object.keys(felder).map(Number).sort(function (a, b) { return b - a; })
      .map(function (l) { return { laenge: l, anzahl: felder[l] }; });
    var bl = Object.keys(bleche).map(Number).sort(function (a, b) { return b - a; })
      .map(function (l) { return { breite: l, anzahl: bleche[l] }; });
    return { felder: fl, bleche: bl, anzahlFelder: anzahl, gesamtLaenge: laenge, breite: e ? e.breite : 0 };
  }

  var Optimierung = {
    STANDARD: STANDARD,
    baueZerlegung: baueZerlegung,
    eckVerlaengerung: eckVerlaengerung,
    berechneGeruest: berechneGeruest,
    abschnittPolygon: abschnittPolygon,
    abschnittRechteck: abschnittRechteck,
    stueckliste: stueckliste
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Optimierung;
  else root.Optimierung = Optimierung;
})(typeof self !== 'undefined' ? self : this);
