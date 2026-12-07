import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

// Statuszeile über dem Eingabefeld: Modell • Kontext • 5-Stunden-Limit • Wochenlimit.
// Nur die Prozentzahlen (und das Modell) sind farbig (Pastell): grün < 70 %, gelb ab 70 %, rot ab 90 %.
//
// Bedienung (alles per Klick, die Auswahl wird gemerkt):
//   Modell      Klick klappt eine Liste (Opus, Sonnet, Haiku) nach oben auf
//   ⚙           Klick klappt Abstand (weit / kompakt) und Sprache (auto / de / en) nach oben auf
//   ▸ (grün/grau) ganz vorn: minimiert die Zeile auf Modell, 5h und Woche und klappt sie wieder aus
//   /limits     minimiert oder klappt aus, wie der Klick
// Bei schmalem Fenster wird die Zeile stufenweise kürzer, statt umzubrechen.

const FARBE_OK = '#8fd19e'
const FARBE_WARN = '#ebd08a'
const FARBE_KRITISCH = '#eb9a9a'
const FARBE_SIGNATUR = '#555555'
// Theme-Farbe 'inactive': dasselbe Grau wie Hinweise ("shift+tab to cycle")
const FARBE_TEXT = 'inactive'

const SIGNATUR_VOR = 'made by '
const SIGNATUR_NAME = 'forester.craft'
const SIGNATUR_LAENGE = SIGNATUR_VOR.length + SIGNATUR_NAME.length
const SIGNATUR_LINK = 'https://forestercraft.com' // nur der Name ist der Link
const WARN_SCHWELLE = 90 // ab diesem Wert kommt einmalig ein Toast
const TRENNER = ' • '
const RAND = 4 // Zeichen Sicherheitsabstand zur Fensterbreite
// Zahnrad: U+2699 mit U+FE0E (flache Textdarstellung). Das Terminal zeichnet es zwei Zellen breit,
// darum steht im Knopf ein Leerzeichen dahinter: so deckt die Hover-Markierung das ganze Zeichen.
const ZAHNRAD = '⚙︎'
const ICONS_LAENGE = 5 // " ⚙ " (Einstellungen) und 2 Luft vor der Signatur
const PRAEFIX_LAENGE = 3 // " ▸ " ganz vorn: grün = ausgeklappt, grau = eingeklappt

// Knöpfe für den Modellwechsel: Anzeigename, Alias für /model, Erkennung in der Modell-ID
const MODELLE = [
  { name: 'Opus', alias: 'opus', muster: /opus/i },
  { name: 'Sonnet', alias: 'sonnet', muster: /sonnet/i },
  { name: 'Haiku', alias: 'haiku', muster: /haiku/i },
] as const

type Sprache = 'de' | 'en'
type SpracheWahl = 'auto' | Sprache
type Abstand = 'spacious' | 'compact'

// Alle sichtbaren Texte an einer Stelle
const TEXTE = {
  de: {
    modell: 'Modell: ',
    kontext: 'Kontext: ',
    fuenfLang: '5-Stunden-Limit',
    fuenfKurz: '5h',
    wocheLang: 'Wochenlimit',
    wocheKurz: 'Woche',
    bis: 'bis',
    uhr: ' Uhr',
    keineDaten: 'Limits: noch keine Daten',
    tage: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    befehl: 'Statuszeile minimieren oder wieder ausklappen',
    minimiert: 'Statuszeile minimiert. Mit /limits wieder ausklappen.',
    ausgeklappt: 'Statuszeile ausgeklappt.',
    warnung: (name: string, prozent: number) => `Achtung: ${name} bei ${prozent} %`,
    abstandLabel: 'Abstand: ',
    abstandWerte: { spacious: 'weit', compact: 'kompakt' },
    spracheLabel: 'Sprache:  ',
  },
  en: {
    modell: 'Model: ',
    kontext: 'Context: ',
    fuenfLang: '5-hour limit',
    fuenfKurz: '5h',
    wocheLang: 'Weekly limit',
    wocheKurz: 'Week',
    bis: 'until',
    uhr: '',
    keineDaten: 'Limits: no data yet',
    tage: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    befehl: 'Minimize the usage status line or expand it again',
    minimiert: 'Status line minimized. Expand it again with /limits.',
    ausgeklappt: 'Status line expanded.',
    warnung: (name: string, prozent: number) => `Heads up: ${name} at ${prozent} %`,
    abstandLabel: 'Spacing: ',
    abstandWerte: { spacious: 'spacious', compact: 'compact' },
    spracheLabel: 'Language: ',
  },
} as const

type Texte = (typeof TEXTE)[Sprache]

// Zustand der Sitzung; gemerkt wird er zusätzlich im Store (siehe session.start)
const isMinimized = atom({ plugin: 'usage-status', key: 'isMinimized' } as const, false)
const spacing = atom({ plugin: 'usage-status', key: 'spacing' } as const, 'spacious')
const lang = atom({ plugin: 'usage-status', key: 'lang' } as const, 'auto')
const isModelOpen = atom({ plugin: 'usage-status', key: 'isModelOpen' } as const, false)
const isSettingsOpen = atom({ plugin: 'usage-status', key: 'isSettingsOpen' } as const, false)

const farbe = (prozent: number) =>
  prozent >= 90 ? FARBE_KRITISCH : prozent >= 70 ? FARBE_WARN : FARBE_OK

const zwei = (n: number) => String(n).padStart(2, '0')

// "claude-sonnet-5-5" -> "Sonnet 5.5"
const modellName = (id: string) => {
  const treffer = id.match(/(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?/i)
  if (!treffer) return id
  const [, name = '', major, minor] = treffer
  const titel = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase()
  return `${titel} ${major}${minor ? '.' + minor : ''}`
}

// ISO-Zeitstempel -> "14:30" oder (mit Tag) "Do 14:30" / "Thu 14:30"
const zeit = (iso: string | undefined, mitTag: boolean, tage: readonly string[]) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const uhr = `${zwei(d.getHours())}:${zwei(d.getMinutes())}`
  return mitTag ? `${tage[d.getDay()]} ${uhr}` : uhr
}

type Stueck = { text: string; color?: string; modell?: true }
type Stufe = { lang: boolean; reset: boolean; uhr: boolean; signatur: boolean; kontext: boolean }

// Von ausführlich bis knapp; die erste Stufe, die in die Breite passt, gewinnt.
const STUFEN: Stufe[] = [
  { lang: true, reset: true, uhr: true, signatur: true, kontext: true },
  { lang: true, reset: true, uhr: true, signatur: false, kontext: true },
  { lang: false, reset: true, uhr: false, signatur: false, kontext: true },
  { lang: false, reset: false, uhr: false, signatur: false, kontext: true },
]
// Minimiert: Modell, 5h und Woche, ohne Kontext und ohne Reset-Zeiten
const MINI_STUFE: Stufe = { lang: false, reset: false, uhr: false, signatur: false, kontext: false }

const laenge = (stuecke: Stueck[]) => stuecke.reduce((n, s) => n + s.text.length, 0)

const istDeutsch = (wert: unknown) =>
  typeof wert === 'string' && /^(de|german|deutsch)/i.test(wert.trim())

// "de" oder "en" fest; "auto": Spracheinstellung von Claude Code, sonst Systemsprache, sonst Englisch
let erkannt: Sprache | undefined

async function sprache($: EngineInterface, wahl: unknown): Promise<Sprache> {
  if (wahl === 'de' || wahl === 'en') return wahl
  if (erkannt) return erkannt

  let gefunden: unknown
  try {
    gefunden = await $.settings.read({ key: 'language' })
  } catch {
    gefunden = undefined
  }
  if (typeof gefunden !== 'string' || !gefunden.trim()) {
    try {
      gefunden = await $.env.get('LANG')
    } catch {
      gefunden = undefined
    }
  }
  if (typeof gefunden !== 'string' || !gefunden.trim()) {
    try {
      gefunden = Intl.DateTimeFormat().resolvedOptions().locale
    } catch {
      gefunden = undefined
    }
  }

  erkannt = istDeutsch(gefunden) ? 'de' : 'en'
  return erkannt
}

type Zeile = {
  t: Texte
  modellId: string
  stuecke: Stueck[]
  mitSignatur: boolean
  luecke: number
}

// Baut den Inhalt der Verbrauchszeile und wählt die Stufe, die in die Breite passt.
// reserviert: Zeichen rechts für die Knöpfe (⚙ und –), die vor der Signatur stehen.
async function zeileBauen(
  $: EngineInterface,
  wahl: unknown,
  breite: number,
  reserviert: number,
  istMini: boolean,
): Promise<Zeile> {
  const t = TEXTE[await sprache($, wahl)]
  const nutzung = await $.session.usage()
  const modellId = (await $.session.model()) ?? ''
  const fuenfStunden = nutzung.rateLimits.find(r => r.kind === 'five_hour')
  const woche = nutzung.rateLimits.find(r => r.kind === 'seven_day')
  const kontext = nutzung.context.percent

  // Das Modell trägt die Farbe des 5-Stunden-Limits
  const modellFarbe = fuenfStunden ? farbe(fuenfStunden.percentUsed) : FARBE_OK

  const bauen = (stufe: Stufe): Stueck[] => {
    const abschnitte: Stueck[][] = []

    if (modellId) {
      abschnitte.push([
        { text: stufe.kontext ? t.modell : '' },
        { text: modellName(modellId), color: modellFarbe, modell: true },
      ])
    }

    if (stufe.kontext && typeof kontext === 'number') {
      abschnitte.push([
        { text: t.kontext },
        { text: `${Math.round(kontext)} %`, color: farbe(kontext) },
      ])
    }

    const fenster = [
      { limit: fuenfStunden, name: stufe.lang ? t.fuenfLang : t.fuenfKurz, mitTag: false },
      { limit: woche, name: stufe.lang ? t.wocheLang : t.wocheKurz, mitTag: true },
    ]
    for (const f of fenster) {
      if (!f.limit) continue
      const reset = stufe.reset ? zeit(f.limit.resetsAt, f.mitTag, t.tage) : ''
      abschnitte.push([
        { text: `${f.name}: ` },
        { text: `${Math.round(f.limit.percentUsed)} %`, color: farbe(f.limit.percentUsed) },
        ...(reset ? [{ text: ` (${t.bis} ${reset}${stufe.uhr ? t.uhr : ''})` }] : []),
      ])
    }

    if (!nutzung.rateLimits.length) {
      abschnitte.push([{ text: t.keineDaten }])
    }

    const stuecke: Stueck[] = []
    abschnitte.forEach((a, i) => {
      if (i > 0) stuecke.push({ text: TRENNER, color: FARBE_SIGNATUR })
      stuecke.push(...a)
    })
    return stuecke
  }

  if (istMini) {
    return { t, modellId, stuecke: bauen(MINI_STUFE), mitSignatur: false, luecke: 0 }
  }

  const platz = Math.max(20, breite - RAND - reserviert)
  let stuecke: Stueck[] = []
  let mitSignatur = false
  for (const stufe of STUFEN) {
    stuecke = bauen(stufe)
    mitSignatur = stufe.signatur
    const bedarf = laenge(stuecke) + (stufe.signatur ? 2 + SIGNATUR_LAENGE : 0)
    if (bedarf <= platz) break
  }

  // Signatur ganz rechts: Lücke aus Leerzeichen, in derselben Zeile
  const luecke = mitSignatur ? Math.max(2, platz - laenge(stuecke) - SIGNATUR_LAENGE) : 0

  return { t, modellId, stuecke, mitSignatur, luecke }
}

// Einmalige Warnung je Limit-Fenster: gemerkt wird der Reset-Zeitpunkt des Fensters.
// Im Speicher (gegen Doppelmeldung im selben Moment) und im Store (überlebt einen Neustart).
// Nach dem Reset gilt ein neuer Zeitpunkt, dann darf wieder gewarnt werden.
const gewarnt = new Set<string>()

async function warnen($: EngineInterface, t: Texte) {
  const nutzung = await $.session.usage()

  for (const limit of nutzung.rateLimits) {
    if (limit.kind !== 'five_hour' && limit.kind !== 'seven_day') continue
    if (limit.percentUsed < WARN_SCHWELLE) continue

    const fenster = limit.resetsAt ?? 'ohne-reset'
    const schluessel = `${limit.kind}@${fenster}`
    if (gewarnt.has(schluessel)) continue
    gewarnt.add(schluessel)

    const speicher = `gewarnt:${limit.kind}`
    if ((await $.store.get(speicher)) === fenster) continue
    await $.store.set(speicher, fenster)

    const name = limit.kind === 'five_hour' ? t.fuenfLang : t.wocheLang
    $.ui.toast(t.warnung(name, Math.round(limit.percentUsed)))
  }
}

export const register: Register = on => {
  // Gemerkte Auswahl aus dem Store in die Sitzung holen
  on('session.start', async ($, e, next) => {
    const mini = await $.store.get('minimiert')
    if (typeof mini === 'boolean') await update($, isMinimized, () => mini)

    const abstand = await $.store.get('abstand')
    if (abstand === 'spacious' || abstand === 'compact') {
      await update($, spacing, () => abstand)
    }

    const wahl = await $.store.get('sprache')
    if (wahl === 'auto' || wahl === 'de' || wahl === 'en') {
      await update($, lang, () => wahl)
    }

    const t = TEXTE[await sprache($, await read($, lang))]
    await $.command.register({ name: 'limits', description: t.befehl })

    return next(e)
  })

  // /limits: minimieren oder wieder ausklappen, wie der Klick auf – und ▸
  on('command.run', { command: 'limits' }, async $ => {
    const t = TEXTE[await sprache($, await read($, lang))]
    const war = await read($, isMinimized)
    await update($, isMinimized, () => !war)
    await $.store.set('minimiert', !war)

    return { text: war ? t.ausgeklappt : t.minimiert }
  })

  // Nach jeder Antwort prüfen, ob ein Limit die Schwelle erreicht hat (die Warnung kommt nur einmal)
  on('turn.complete', async ($, e, next) => {
    await warnen($, TEXTE[await sprache($, await read($, lang))])

    return next(e)
  })

  // Die Zeile über dem Eingabefeld.
  // Mit Leerzeile ganz oben (zwischen Arbeitsanzeige und Zeile) bei Abstand "weit", sonst ohne.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Text, Link, Button } = $.ui.resolve(e)
    const istMini = await read($, isMinimized)
    const abstand = await read($, spacing)
    const wahl = await read($, lang)
    const istModellOffen = await read($, isModelOpen)
    const istEinstellungenOffen = await read($, isSettingsOpen)
    const zeile = await zeileBauen($, wahl, e.props.bodyColumns, ICONS_LAENGE + PRAEFIX_LAENGE, istMini)
    const { t, modellId, stuecke, mitSignatur, luecke } = zeile
    const oben = abstand === 'compact' ? 0 : 1

    // Spalte, in der das ⚙ beginnt: hinter den Stücken (und der Lücke bis zur Signatur)
    const iconSpalte = PRAEFIX_LAENGE + laenge(stuecke) + (mitSignatur ? luecke : 0)
    // Breite der breitesten Einstellungszeile, damit die Liste nicht über den Rand ragt
    const listenBreite = Math.max(
      t.abstandLabel.length +
        (['spacious', 'compact'] as const).reduce((n, w) => n + t.abstandWerte[w].length + 2, 0) +
        2,
      t.spracheLabel.length + (['auto', 'de', 'en'] as const).reduce((n, w) => n + w.length + 2, 0) + 2,
    )
    const einstellungenEinzug = Math.max(
      0,
      Math.min(iconSpalte, e.props.bodyColumns - listenBreite - RAND),
    )

    // Minimiert: ▸ Modell • 5h • Woche; Klick auf ▸ klappt wieder aus
    if (istMini) {
      return (
        <Box flexWrap="nowrap" paddingTop={oben}>
          <Box key="auf" flexShrink={0}>
            <Button
              key="ausklappen"
              label="▸"
              plain
              onPress={async () => {
                await update($, isMinimized, () => false)
                await $.store.set('minimiert', false)
              }}
            >
              <Text color={FARBE_TEXT}>▸</Text>
            </Button>
            <Text>{'  '}</Text>
          </Box>
          {stuecke.map((s, i) => (
            <Box key={`m${i}`} flexShrink={0}>
              <Text color={s.color ?? FARBE_TEXT} bold={s.text === TRENNER}>
                {s.text}
              </Text>
            </Box>
          ))}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" paddingTop={oben}>
        {istModellOffen &&
          MODELLE.map(m => {
            const istAktiv = m.muster.test(modellId)

            return (
              <Box key={m.alias} marginLeft={PRAEFIX_LAENGE + t.modell.length}>
                {/* plain: ohne Klammern; das gewählte Modell im Grün der Zeile, die anderen grau */}
                <Button
                  key={`modell-${m.alias}`}
                  label={m.name}
                  plain
                  onPress={async () => {
                    await update($, isModelOpen, () => false)
                    if (!istAktiv) {
                      await $.command.run({ command: 'model', args: m.alias })
                    }
                  }}
                >
                  <Text color={istAktiv ? FARBE_OK : FARBE_TEXT}>
                    {istAktiv ? `● ${m.name}` : m.name}
                  </Text>
                </Button>
              </Box>
            )
          })}
        {istEinstellungenOffen && (
          <Box key="abstand-zeile" flexDirection="column" marginLeft={einstellungenEinzug}>
            <Box flexShrink={0}>
              <Text color={FARBE_TEXT}>{t.abstandLabel}</Text>
              {(['spacious', 'compact'] as const).map(wert => (
                <Box key={wert} flexShrink={0}>
                  <Button
                    key={`abstand-${wert}`}
                    label={t.abstandWerte[wert]}
                    plain
                    onPress={async () => {
                      await update($, spacing, () => wert)
                      await $.store.set('abstand', wert)
                    }}
                  >
                    <Text color={abstand === wert ? FARBE_OK : FARBE_TEXT}>
                      {abstand === wert ? `● ${t.abstandWerte[wert]}` : t.abstandWerte[wert]}
                    </Text>
                  </Button>
                  <Text>{'  '}</Text>
                </Box>
              ))}
            </Box>
            <Box flexShrink={0}>
              <Text color={FARBE_TEXT}>{t.spracheLabel}</Text>
              {(['auto', 'de', 'en'] as const).map(wert => (
                <Box key={wert} flexShrink={0}>
                  <Button
                    key={`sprache-${wert}`}
                    label={wert}
                    plain
                    onPress={async () => {
                      await update($, lang, () => wert)
                      await $.store.set('sprache', wert)
                    }}
                  >
                    <Text color={wahl === wert ? FARBE_OK : FARBE_TEXT}>
                      {wahl === wert ? `● ${wert}` : wert}
                    </Text>
                  </Button>
                  <Text>{'  '}</Text>
                </Box>
              ))}
            </Box>
          </Box>
        )}
        <Box flexWrap="nowrap">
          <Box key="einklappen" flexShrink={0}>
            <Button
              key="minimieren"
              label="▸"
              plain
              onPress={async () => {
                await update($, isMinimized, () => true)
                await update($, isModelOpen, () => false)
                await update($, isSettingsOpen, () => false)
                await $.store.set('minimiert', true)
              }}
            >
              <Text color={FARBE_OK}>▸</Text>
            </Button>
            <Text>{'  '}</Text>
          </Box>
          {stuecke.map((s, i) => {
            if (s.modell) {
              return (
                <Box key={`s${i}`} flexShrink={0}>
                  <Button
                    key="modell"
                    label={s.text}
                    plain
                    onPress={async () => {
                      await update($, isModelOpen, () => !istModellOffen)
                      await update($, isSettingsOpen, () => false)
                    }}
                  >
                    <Text color={s.color}>{s.text}</Text>
                  </Button>
                </Box>
              )
            }

            return (
              <Box key={`s${i}`} flexShrink={0}>
                <Text color={s.color ?? FARBE_TEXT} bold={s.text === TRENNER}>
                  {s.text}
                </Text>
              </Box>
            )
          })}
          {mitSignatur && (
            <Box key="luecke" flexShrink={0}>
              <Text>{' '.repeat(luecke)}</Text>
            </Box>
          )}
          <Box key="icons" flexShrink={0}>
            <Text>{' '}</Text>
            <Button
              key="einstellungen"
              label="Einstellungen"
              plain
              onPress={async () => {
                await update($, isSettingsOpen, () => !istEinstellungenOffen)
                await update($, isModelOpen, () => false)
              }}
            >
              <Text color={FARBE_TEXT}>{`${ZAHNRAD} `}</Text>
            </Button>
            <Text>{'  '}</Text>
          </Box>
          {mitSignatur && (
            <Box key="signatur" flexShrink={0}>
              <Text color={FARBE_SIGNATUR}>
                {SIGNATUR_VOR}
                <Link href={SIGNATUR_LINK}>{SIGNATUR_NAME}</Link>
              </Text>
            </Box>
          )}
        </Box>
      </Box>
    )
  })

  // Unter dem Eingabefeld: bei "weit" eine einzelne leere Zeile, bei "kompakt" gar nichts.
  // Kein next(e): sonst zeichnet dort eine andere Statuszeile (etwa eine ältere Version des Plugins).
  on('ui.render', { component: 'StatusLine' }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)

    if ((await read($, spacing)) === 'compact') {
      return <Box />
    }

    return (
      <Box>
        <Text> </Text>
      </Box>
    )
  })
}
