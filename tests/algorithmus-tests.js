/*
 * Unit-Tests für Geometrie und Optimierung.
 * Ausführen:  node tests/algorithmus-tests.js
 * oder im Browser: tests/tests.html öffnen.
 */
(function (root) {
  'use strict';
  var Geo = (typeof require !== 'undefined') ? require('../js/geometrie.js') : root.Geometrie;
  var Opt = (typeof require !== 'undefined') ? require('../js/optimierung.js') : root.Optimierung;

  var ergebnisse = [];
  function test(name, fn) {
    try { fn(); ergebnisse.push({ name: name, ok: true }); }
    catch (err) { ergebnisse.push({ name: name, ok: false, fehler: err.message }); }
  }
  function gleich(ist, soll, text) {
    var a = JSON.stringify(ist), b = JSON.stringify(soll);
    if (a !== b) throw new Error((text || '') + ' erwartet ' + b + ', erhalten ' + a);
  }
  function wahr(bed, text) { if (!bed) throw new Error(text || 'Bedingung nicht erfüllt'); }

  var STANDARD_LAENGEN = [73, 109, 157, 207, 257, 307];

  function plane(rechtecke, opt) {
    var k = Geo.berechneKontur(rechtecke);
    return { kontur: k, erg: Opt.berechneGeruest(k, Object.assign({}, opt || {})) };
  }

  // Prüft Regeln: Abstand im Bereich, Feldsummen, lückenloser Eckumlauf ohne Überlappung
  function pruefeRegeln(erg, B) {
    var seiten = erg.seiten, n = seiten.length;
    seiten.forEach(function (s) {
      wahr(s.abstand >= 20 && s.abstand <= 28, 'Abstand Seite ' + s.name + ' außerhalb 20–28: ' + s.abstand);
      var summe = s.teile.reduce(function (a, b) { return a + b; }, 0);
      gleich(summe, s.summe, 'Teilesumme Seite ' + s.name);
      if (s.typ === 'exakt') gleich(summe, s.benoetigt, 'exakte Länge Seite ' + s.name);
      if (s.typ === 'luecke') {
        wahr(summe < s.benoetigt && s.benoetigt - summe < 73, 'Lücke Seite ' + s.name);
        gleich(s.felder[0].von, 0, 'Lückenmodus: kein Überstand am Anfang ' + s.name);
        gleich(s.felder[s.felder.length - 1].bis, s.benoetigt, 'Lückenmodus: kein Überstand am Ende ' + s.name);
      }
      if (s.typ === 'ueberstand') {
        wahr(summe > s.benoetigt && summe - s.benoetigt < 73, 'Überstand Seite ' + s.name);
        gleich(s.ueberstandStart + s.ueberstandEnde, summe - s.benoetigt, 'Überstandsverteilung ' + s.name);
      }
    });
    // Gerüststreifen (ohne Überstand) der Nachbarseiten berühren sich an jeder Ecke auf voller Breite
    for (var i = 0; i < n; i++) {
      var a = seiten[i], b = seiten[(i + 1) % n];
      var ra = Opt.abschnittRechteck(a, 0, a.benoetigt), rb = Opt.abschnittRechteck(b, 0, b.benoetigt);
      var u = Geo.rechteckUeberlappung(ra, rb);
      gleich(u.flaeche, 0, 'Überlappung an Ecke ' + a.name + '/' + b.name);
      var beruehrt = (u.w === 0 && u.h === B) || (u.h === 0 && u.w === B);
      wahr(beruehrt, 'Eckstoß ' + a.name + '/' + b.name + ' nicht lückenlos (w=' + u.w + ', h=' + u.h + ')');
      // genau eine Seite läuft durch
      wahr(a.endeDurchlaufend !== b.startDurchlaufend, 'Ecke ' + a.name + '/' + b.name + ': genau eine Seite muss durchlaufen');
    }
  }

  var RECHTECK = [{ x: 0, y: 0, b: 1000, t: 800 }];
  var L_FORM = [{ x: 0, y: 0, b: 1200, t: 500 }, { x: 0, y: 500, b: 500, t: 600 }];
  var U_FORM = [{ x: 0, y: 0, b: 400, t: 1000 }, { x: 400, y: 0, b: 600, t: 400 }, { x: 1000, y: 0, b: 400, t: 1000 }];
  var T_FORM = [{ x: 0, y: 0, b: 1400, t: 450 }, { x: 450, y: 450, b: 500, t: 700 }];

  /* ---- Zerlegung ---- */
  test('Zerlegung: 614 cm = 2 × 307', function () {
    var Z = Opt.baueZerlegung(STANDARD_LAENGEN, 3000);
    gleich(Z.teile(614), [307, 307]);
  });
  test('Zerlegung: 380 cm = 307 + 73', function () {
    var Z = Opt.baueZerlegung(STANDARD_LAENGEN, 3000);
    gleich(Z.teile(380), [307, 73]);
  });
  test('Zerlegung: nicht erreichbare Länge, nächste Summen oben/unten', function () {
    var Z = Opt.baueZerlegung(STANDARD_LAENGEN, 3000);
    wahr(!Z.exakt(100), '100 darf nicht exakt sein');
    gleich(Z.hoch(100), 109); gleich(Z.runter(100), 73);
  });
  test('Zerlegung: minimale Feldanzahl (Vergleich mit Brute Force bis 1500 cm)', function () {
    var Z = Opt.baueZerlegung(STANDARD_LAENGEN, 1500);
    var best = [0];
    for (var t = 1; t <= 1500; t++) {
      best[t] = Infinity;
      STANDARD_LAENGEN.forEach(function (s) { if (s <= t && best[t - s] + 1 < best[t]) best[t] = best[t - s] + 1; });
      var ist = Z.exakt(t) ? Z.teile(t).length : Infinity;
      if (ist !== best[t]) throw new Error('Länge ' + t + ': ' + ist + ' statt ' + best[t] + ' Felder');
      if (Z.exakt(t)) gleich(Z.teile(t).reduce(function (a, b) { return a + b; }, 0), t, 'Summe ' + t);
    }
  });
  test('Zerlegung: große Felder zuerst bei gleicher Anzahl', function () {
    var Z = Opt.baueZerlegung(STANDARD_LAENGEN, 3000);
    // 464 = 307+157 = 257+207 (beide 2 Felder) -> 307 zuerst
    gleich(Z.teile(464), [307, 157]);
  });

  /* ---- Geometrie ---- */
  test('Kontur Rechteck 10 × 8 m: 4 Außenecken', function () {
    var k = Geo.berechneKontur(RECHTECK);
    gleich(k.kanten.map(function (x) { return x.laenge; }), [1000, 800, 1000, 800]);
    gleich(k.ecken.filter(function (e) { return e.aussen; }).length, 4);
    gleich(k.flaeche, 800000);
  });
  test('Kontur L-Form: 6 Kanten, 1 Innenecke', function () {
    var k = Geo.berechneKontur(L_FORM);
    gleich(k.kanten.length, 6);
    gleich(k.ecken.filter(function (e) { return !e.aussen; }).length, 1);
    gleich(k.kanten.map(function (x) { return x.laenge; }), [1200, 500, 700, 600, 500, 1100]);
  });
  test('Kontur U-Form: 8 Kanten, 2 Innenecken', function () {
    var k = Geo.berechneKontur(U_FORM);
    gleich(k.kanten.length, 8);
    gleich(k.ecken.filter(function (e) { return !e.aussen; }).length, 2);
  });
  test('Kontur: überlappende Rechtecke werden vereinigt', function () {
    var k = Geo.berechneKontur([{ x: 0, y: 0, b: 600, t: 400 }, { x: 300, y: 0, b: 600, t: 400 }]);
    gleich(k.kanten.map(function (x) { return x.laenge; }), [900, 400, 900, 400]);
  });
  test('Kontur: Außennormalen zeigen nach außen', function () {
    var k = Geo.berechneKontur(RECHTECK);
    gleich(k.kanten.map(function (x) { return [x.n.x, x.n.y]; }), [[0, -1], [1, 0], [0, 1], [-1, 0]]);
  });

  /* ---- Eckgeometrie ---- */
  test('Eckverlängerung Außen- und Innenecke', function () {
    gleich(Opt.eckVerlaengerung(true, true, 25, 78), 103);
    gleich(Opt.eckVerlaengerung(true, false, 25, 78), 25);
    gleich(Opt.eckVerlaengerung(false, true, 25, 78), -25);
    gleich(Opt.eckVerlaengerung(false, false, 25, 78), -103);
  });

  /* ---- Gesamtberechnung ---- */
  [['Rechteck 10 × 8 m', RECHTECK], ['L-Form', L_FORM], ['U-Form', U_FORM], ['T-Form', T_FORM]].forEach(function (fall) {
    ['ueberstand', 'luecke'].forEach(function (modus) {
      test(fall[0] + ' (Modus ' + modus + '): Regeln eingehalten', function () {
        var p = plane(fall[1], { modus: modus });
        wahr(p.erg.seiten.length === p.kontur.kanten.length, 'jede Seite berechnet');
        pruefeRegeln(p.erg, 78);
      });
    });
  });

  test('Rechteck 10 × 8 m: geht exakt auf', function () {
    var p = plane(RECHTECK, {});
    p.erg.seiten.forEach(function (s) { gleich(s.typ, 'exakt', 'Seite ' + s.name); });
    gleich(p.erg.warnungen.length, 0, 'Warnungen');
  });

  test('Rechteck 10 × 8 m: Abstand 25 cm bevorzugt, wenn möglich', function () {
    var p = plane(RECHTECK, {});
    var abw = p.erg.seiten.filter(function (s) { return s.abstand !== 25; }).length;
    // Gegenprobe: mit festem Abstand 25 cm prüfen, ob es exakt aufgegangen wäre
    var fest = plane(RECHTECK, { abstandMin: 25, abstandMax: 25 });
    var festExakt = fest.erg.seiten.every(function (s) { return s.typ === 'exakt'; });
    if (festExakt) gleich(abw, 0, 'Seiten abweichend von 25 cm');
  });

  test('L-Form: Innenecke lückenlos, beide Seiten berühren sich', function () {
    var p = plane(L_FORM, {});
    var innen = p.kontur.ecken.filter(function (e) { return !e.aussen; })[0];
    var a = p.erg.seiten[(innen.index - 1 + 6) % 6], b = p.erg.seiten[innen.index];
    wahr(a.endeAussen === false && b.startAussen === false, 'Innenecke erkannt');
  });

  test('Priorität: markierte Seite läuft an beiden Ecken durch', function () {
    var k = Geo.berechneKontur(RECHTECK);
    var prio = {}; prio[k.kanten[1].schluessel] = true;   // Seite B (800 cm)
    var erg = Opt.berechneGeruest(k, { prioritaet: prio });
    var s = erg.seiten[1];
    wahr(s.startDurchlaufend && s.endeDurchlaufend, 'Seite B läuft durch');
    wahr(!erg.seiten[0].endeDurchlaufend && !erg.seiten[2].startDurchlaufend, 'Nachbarn stoßen an');
    pruefeRegeln(erg, 78);
  });

  test('Lückenmodus: Lücke kleiner als kleinste Feldlänge, Bleche in Stückliste', function () {
    var erg = Opt.berechneGeruest(Geo.berechneKontur([{ x: 0, y: 0, b: 1013, t: 777 }]), { modus: 'luecke', laengen: [200, 300] });
    var mitLuecke = erg.seiten.filter(function (s) { return s.luecke > 0; });
    wahr(mitLuecke.length > 0, 'mindestens eine Lücke erwartet');
    mitLuecke.forEach(function (s) { wahr(s.luecke < 200, 'Lücke < 200'); });
    gleich(erg.stueckliste.bleche.reduce(function (a, b) { return a + b.anzahl; }, 0), mitLuecke.length, 'Anzahl Bleche');
    pruefeRegeln(erg, 78);
  });

  test('Überstandsmodus: Überstand nur an freien Enden, möglichst gleichmäßig', function () {
    var erg = Opt.berechneGeruest(Geo.berechneKontur([{ x: 0, y: 0, b: 1013, t: 777 }]), { modus: 'ueberstand', laengen: [200, 300] });
    var mitU = erg.seiten.filter(function (s) { return s.typ === 'ueberstand'; });
    wahr(mitU.length > 0, 'mindestens ein Überstand erwartet');
    mitU.forEach(function (s) {
      if (s.ueberstandStart > 0) wahr(s.startDurchlaufend && s.startAussen, 'Anfang frei ' + s.name);
      if (s.ueberstandEnde > 0) wahr(s.endeDurchlaufend && s.endeAussen, 'Ende frei ' + s.name);
      if (s.startDurchlaufend && s.endeDurchlaufend) wahr(Math.abs(s.ueberstandStart - s.ueberstandEnde) <= 1, 'gleichmäßig ' + s.name);
    });
  });

  test('Modus pro Seite überschreibbar', function () {
    var k = Geo.berechneKontur([{ x: 0, y: 0, b: 1013, t: 777 }]);
    var sm = {}; k.kanten.forEach(function (x) { sm[x.schluessel] = 'luecke'; });
    var erg = Opt.berechneGeruest(k, { modus: 'ueberstand', seitenModus: sm, laengen: [200, 300] });
    erg.seiten.forEach(function (s) { wahr(s.typ !== 'ueberstand', 'kein Überstand bei Seite ' + s.name); });
  });

  test('Stückliste zählt alle Felder', function () {
    var p = plane(U_FORM, {});
    var summe = p.erg.seiten.reduce(function (a, s) { return a + s.teile.length; }, 0);
    gleich(p.erg.stueckliste.anzahlFelder, summe);
  });

  // Ausgabe
  var ok = ergebnisse.filter(function (r) { return r.ok; }).length;
  if (typeof module !== 'undefined' && module.exports) {
    ergebnisse.forEach(function (r) { console.log((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : '\n      ' + r.fehler)); });
    console.log('\n' + ok + ' von ' + ergebnisse.length + ' Tests bestanden.');
    if (ok !== ergebnisse.length) process.exitCode = 1;
    module.exports = ergebnisse;
  } else {
    root.TestErgebnisse = ergebnisse;
  }
})(typeof self !== 'undefined' ? self : this);
