# usage-status

Eine Statuszeile für Claude Code, die dir auf einen Blick zeigt, wie viel du schon verbraucht hast:

```
Modell: Sonnet 5.5 • Kontext: 9 % • 5-Stunden-Limit: 9 % (bis 19:10 Uhr) • Wochenlimit: 27 % (bis Do 22:00 Uhr)      made by forester.craft
```

- **Modell**: das aktuell genutzte Modell
- **Kontext**: wie voll das Kontextfenster der Session ist
- **5-Stunden-Limit**: Auslastung des 5-Stunden-Limits, mit Uhrzeit des Resets
- **Wochenlimit**: Auslastung des Wochenlimits, mit Tag und Uhrzeit des Resets

Die Prozentzahlen sind pastellgrün (unter 70 %), -gelb (ab 70 %) und -rot (ab 90 %). Das Modell trägt die Farbe des 5-Stunden-Limits. Alle Beschriftungen haben das Grau deines Themes.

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

## Sprache / Language

Die Zeile gibt es auf Deutsch und Englisch:

```
Modell: Sonnet 5.5 • Kontext: 9 % • 5-Stunden-Limit: 9 % (bis 19:10 Uhr) • Wochenlimit: 27 % (bis Do 22:00 Uhr)
Model: Sonnet 5.5 • Context: 9 % • 5-hour limit: 9 % (until 19:10) • Weekly limit: 27 % (until Thu 22:00)
```

Standard ist `auto`: Das Plugin übernimmt die Sprache aus deiner Claude-Code-Einstellung `language` (steht dort „german" oder „deutsch", ist es Deutsch, sonst Englisch). Fehlt die Einstellung, nimmt es die Systemsprache. Festlegen kannst du es im Menü `/config` bei den Plugin-Einstellungen von `usage-status` (`auto`, `de` oder `en`).

## Bedienung

- `/limits` blendet die Zeile aus und wieder ein.
- Anpassen kannst du Farben, Abstand und Signatur oben in `hooks/register.tsx` (`FARBE_*`, `ABSTAND_OBEN_UNTEN`, `SIGNATUR`).

## Hinweise

- Die Limit-Werte gibt es nur mit einem Claude-Abo (Pro/Max). Mit API-Key steht dort „Limits: noch keine Daten". Sie erscheinen außerdem erst nach der ersten Antwort in einer Session.
- Du brauchst eine aktuelle Claude-Code-Version, weil das Plugin die neue Plugin-API (`ui.render` auf `StatusLine`) nutzt.
- Hast du schon eine eigene `statusLine` in deiner `settings.json`, entferne sie, sonst konkurrieren zwei Zeilen.

## Lizenz

MIT
