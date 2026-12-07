# usage-status

Eine Statuszeile für Claude Code, direkt über dem Eingabefeld. Sie zeigt dir auf einen Blick, wie viel du schon verbraucht hast, und du kannst per Klick das Modell wechseln:

```
──────────────────────────────────────────────────────────────────────────────────────────────── [-]

▸ Modell: Sonnet 5.5 • Kontext: 9 % • 5-Stunden-Limit: 9 % (bis 19:10 Uhr) • Wochenlimit: 27 % (bis Do 22:00 Uhr)   ⚙   made by forester.craft
```

Über der Zeile steht eine dezente Trennlinie wie beim Eingabefeld, darunter eine Leerzeile als Schutzraum nach oben. Öffnet sich eine Liste (Modell oder ⚙), steht zwischen ihr und der Zeile ebenfalls eine Leerzeile. Das `[-]` zum Ausblenden zeichnet Claude Code selbst, es sitzt am rechten Ende der Linie. Die Signatur (oder, wenn sie aus ist, das ⚙) schließt bündig mit dem `[-]` ab.

- **Modell**: das aktuell genutzte Modell
- **Kontext**: wie voll das Kontextfenster der Session ist
- **5-Stunden-Limit**: Auslastung des 5-Stunden-Limits, mit Uhrzeit des Resets
- **Wochenlimit**: Auslastung des Wochenlimits, mit Tag und Uhrzeit des Resets

Die Prozentzahlen sind pastellgrün (unter 70 %), -gelb (ab 70 %) und -rot (ab 90 %). Das Modell trägt die Farbe des 5-Stunden-Limits. Erreicht ein Limit die Warnschwelle (Standard 80 %), kommt einmalig eine kurze Meldung (pro Limit-Fenster, nicht bei jeder Antwort).

Ist das Fenster schmal, wird die Zeile stufenweise kürzer (erst ohne Signatur, dann mit `5h` und `Woche`, zuletzt ohne Reset-Zeiten), statt umzubrechen.

## Installation

Im Terminal in Claude Code:

```
/plugin install usage-status --marketplace marco1501/claude-usage-status
```

Claude Code fragt dann `Add marketplace?`. Antworte mit `y` und wähle danach den Bereich (Scope) „user" mit Enter. Danach ist das Plugin aktiv, in neuen Sessions automatisch.

Aus einer normalen Shell geht es auch:

```
claude plugin install usage-status --marketplace marco1501/claude-usage-status
```

In der Desktop-App: Klick auf das **+** neben dem Eingabefeld, dann **Plugins**, **Add marketplace** mit `marco1501/claude-usage-status`, dann **Add plugin**.

## Bedienung

Alles geht per Mausklick, deine Auswahl wird gemerkt (auch nach einem Neustart):

| Klick auf | Was passiert |
|---|---|
| **▸** ganz vorn | Zeile minimieren auf `▸ Sonnet 5.5 • 5h: 9 % • Woche: 27 %` und wieder ausklappen (grün = ausgeklappt, grau = minimiert) |
| **5h- oder Wochen-Prozentzahl** | öffnet direkt die `/usage`-Seite mit allen Limits |
| **das Modell** | Liste nach oben: Fable 5.2 (kostenintensiv), Opus 5.5, Sonnet 5.5, Haiku 5.5. Ein Klick wechselt das Modell, ein Klick auf das aktuelle schließt die Liste nur. |
| **⚙** | Einstellungen nach oben: **Sprache** (`auto`, `de`, `en`), **Signatur** (an/aus), **Kontext** (an/aus), **Reset** (Uhrzeit oder Countdown), **Warnung** (aus, 80, 90 oder 95 %) und **Farben** (an = Pastell, aus = alles grau) |
| **forester.craft** | öffnet forestercraft.com |

Der Befehl `/limits` minimiert die Zeile oder klappt sie wieder aus, wie der Klick auf ▸.

**Wichtig beim Modellwechsel:** Jeder Klick auf ein anderes Modell nutzt den eingebauten Befehl `/model`. Der ändert nicht nur die laufende Session, sondern speichert das Modell auch als **Standard für neue Sessions**.

## Sprache / Language

Die Zeile gibt es auf Deutsch und Englisch:

```
Modell: Sonnet 5.5 • Kontext: 9 % • 5-Stunden-Limit: 9 % (bis 19:10 Uhr) • Wochenlimit: 27 % (bis Do 22:00 Uhr)
Model: Sonnet 5.5 • Context: 9 % • 5-hour limit: 9 % (until 19:10) • Weekly limit: 27 % (until Thu 22:00)
```

Bei `auto` übernimmt das Plugin die Sprache aus deiner Claude-Code-Einstellung `language` (steht dort „german" oder „deutsch", ist es Deutsch, sonst Englisch). Fehlt die Einstellung, nimmt es die Systemsprache. Umstellen kannst du es über das ⚙.

## Hinweise

- Die Limit-Werte gibt es nur mit einem Claude-Abo (Pro/Max). Mit API-Key steht dort „Limits: noch keine Daten". Sie erscheinen außerdem erst nach der ersten Antwort in einer Session.
- Du brauchst eine aktuelle Claude-Code-Version, weil das Plugin die neue Plugin-API (`ui.render`) nutzt.
- Unter dem Eingabefeld zeichnet das Plugin nur eine leere Zeile. Eine eigene `statusLine` aus deiner `settings.json` wird dadurch ausgeblendet. Die Trennlinie und die Leerzeile über der Zeile gehören zum Block des Plugins; das `[-]` von Claude Code sitzt immer auf der obersten Zeile des Blocks, also auf der Trennlinie. Signatur und ⚙ ragen dafür etwas über den Rand des Blocks hinaus (`SIGNATUR_UEBERHANG` in `hooks/register.tsx`).
- Der Countdown beim Reset zählt nicht live herunter, sondern aktualisiert sich, wenn die Zeile neu gezeichnet wird (z. B. nach einer Antwort).
- Wie Symbole wie ⚙ und ▸ aussehen, hängt von der Schrift deines Terminals ab. In manchen Terminals sitzt die Markierung beim Darüberfahren leicht versetzt.
- Farben, Signatur und die Modellliste (`MODELLE`) stehen oben in `hooks/register.tsx` (`FARBE_*`, `SIGNATUR_*`).

## Lizenz

MIT · forester.craft (Marco Förster)
