# Gerüstplaner

Web-App zum Planen eines Fassadengerüsts um ein Haus. Läuft komplett im Browser (HTML, CSS, JavaScript), ohne Backend und ohne Installation.

**Starten:** `index.html` im Browser öffnen (oder über GitHub Pages).
**Tests:** `node tests/algorithmus-tests.js` oder `tests/tests.html` im Browser öffnen.

## Funktionen

- **Grundriss-Editor (Draufsicht):** Haus aus Rechtecken zusammensetzen (Vorlagen für Rechteck, L-, T- und U-Form). Rechtecke per Maus oder Finger verschieben und an den Griffen in der Größe ändern, exakte Maße in cm eingeben. Rechtecke rasten an den Kanten anderer Rechtecke und am Raster ein. Die Außenkontur wird automatisch als Vereinigung berechnet und mit allen Außenkanten bemaßt. Zoom (Mausrad, Zwei-Finger-Geste, Buttons), Raster, Maßstab, Rückgängig/Wiederholen.
- **Gerüstteile:** Breite (Standard 78 cm) und Feldlängen (Standard 73, 109, 157, 207, 257, 307 cm) frei änderbar.
- **Berechnung:** Wandabstand 20 bis 28 cm (ideal 25 cm) pro Seite, lückenloser Eckumlauf an Außen- und Innenecken, möglichst wenige und große Felder.
- **Modi, wenn es nicht exakt aufgeht:** *Überstand an den Ecken* oder *Lücke in der Mitte (Blech)*, global umschaltbar und pro Seite überschreibbar.
- **Priorität am Eckstoß:** Werkzeug „Priorität“ wählen und eine Hauskante antippen (oder Häkchen in der Seitentabelle). Priorisierte Seiten laufen an ihren Ecken durch und werden gelb hervorgehoben.
- **Ausgabe:** farbige, beschriftete Felder in der Draufsicht, Tabelle pro Seite (Wandabstand, Gerüstlänge, Felder, Überstand/Lücke, Eckausbildung), Stückliste mit Blechen, CSV-Export (Semikolon, für Excel) und Druckansicht.

## Aufbau

| Datei | Inhalt |
|---|---|
| `js/geometrie.js` | Vereinigung der Rechtecke, Außenkontur, Kanten mit Außennormale, Außen-/Innenecken |
| `js/optimierung.js` | Algorithmus: Zerlegung in Feldlängen, Wandabstände, Eckstöße, Modi, Stückliste |
| `js/oberflaeche.js` | Editor, Zeichnung (SVG), Einstellungen, Ergebnis, Export |
| `css/stil.css` | Gestaltung, responsiv, Druck |
| `tests/algorithmus-tests.js` | Unit-Tests (Rechteck 10 × 8 m, L-, T-, U-Form, Modi, Priorität, Zerlegung) |

Geometrie und Optimierung kennen die Oberfläche nicht und laufen auch unter Node.js.

## Wie der Algorithmus die Längen auswählt

1. **Benötigte Länge je Seite.** An jeder Ecke läuft genau eine Seite durch, die andere stößt stumpf an. An einer Außenecke verlängert sich die durchlaufende Seite um *Wandabstand der Nachbarseite + Gerüstbreite*, die anstoßende nur um den *Wandabstand der Nachbarseite*. An einer Innenecke verkürzt sich die durchlaufende Seite um den Wandabstand der Nachbarseite, die anstoßende zusätzlich um die Gerüstbreite. So schließen die Gerüste an jeder Ecke ohne Lücke und ohne Überlappung.
2. **Zerlegungstabelle.** Für jede Länge in cm wird vorab (dynamische Programmierung, wie beim Wechselgeld-Problem) berechnet, mit wie wenigen Feldern sie sich exakt zusammensetzen lässt. Bei gleicher Anzahl gewinnt die Kombination mit den größeren Feldern.
3. **Gemeinsame Optimierung rund ums Haus.** Die Länge einer Seite hängt von den Wandabständen ihrer Nachbarn und von der Eckausbildung ab. Deshalb werden alle Seiten zusammen optimiert: Für jede Seite werden alle Wandabstände von 20 bis 28 cm und an jeder Ecke beide Varianten (welche Seite durchläuft) durchprobiert. Eine dynamische Programmierung über den geschlossenen Ring findet die beste Kombination, ohne alle Möglichkeiten einzeln aufzählen zu müssen. Vom Nutzer priorisierte Seiten laufen fest durch.
4. **Bewertung in dieser Reihenfolge:**
   1. exakt aufgehen (keine Abweichung), sonst kleinste Abweichung;
   2. möglichst wenige Felder (Einstellung „Möglichst wenige Felder“, Standard) bzw. Wandabstand möglichst nah an 25 cm (Einstellung „Wandabstand 25 cm halten“);
   3. danach das jeweils andere Kriterium;
   4. größere Felder vor kleineren; bei freier Wahl läuft die längere Seite durch.
5. **Wenn es nicht exakt aufgeht:**
   - *Überstand:* nächstgrößere erreichbare Länge. Der Überstand wird nur an freien Enden angesetzt (Außenecke, durchlaufende Seite), bei zwei freien Enden halbiert. Enden, die gegen ein anderes Gerüst stoßen, werden vermieden.
   - *Lücke:* nächstkleinere erreichbare Länge. Die Lücke ist immer kleiner als die kleinste Feldlänge und liegt ungefähr in der Mitte, die Ecken bleiben exakt. Sie erscheint als Belagblech in der Stückliste.
   - In beiden Fällen erscheint eine Warnung mit der kleinsten Abweichung.
6. **Anordnung der Felder auf der Seite:** große Felder an die Enden, kleinere zur Mitte hin.

Hinweis zur Standard-Einstellung: Mit den Standardlängen geht fast jede Länge mit 25 cm Abstand exakt auf, aber oft nur mit vielen kleinen Feldern. Darum ist „Möglichst wenige Felder“ voreingestellt. Wer den Abstand von 25 cm strikt bevorzugen will, stellt unter *Berechnung → Vorrang* „Wandabstand 25 cm halten“ ein.
