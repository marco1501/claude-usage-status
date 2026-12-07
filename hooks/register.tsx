import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

// Statuszeile über dem Eingabefeld: Modell • Kontext • 5-Stunden-Limit • Wochenlimit.
// Die Prozentzahlen (und das Modell) sind farbig (Pastell): grün < 70 %, gelb ab 70 %, rot ab 90 %.
//
// Bedienung (alles per Klick, die Auswahl wird im Store gemerkt):
//   ▸ ganz vorn  grün = ausgeklappt, grau = minimiert (Modell, 5h, Woche); Klick schaltet um
//   Modell       Klick klappt eine Liste (Fable, Opus, Sonnet, Haiku) nach oben auf
//   ⚙            Klick klappt die Einstellungen nach oben auf:
//                Sprache, Signatur, Kontext, Reset-Anzeige, Warnung, Farben
//   /limits      minimiert oder klappt aus, wie der Klick auf ▸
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
// So viele Spalten ragt die Signatur über den Rand des Blocks hinaus, unter das [-] von Claude Code
// (das sitzt nur auf der Linien-Zeile, die Zeile mit der Signatur ist frei). 5 = Breite des [-],
// minus RAND bleibt 1 Zeichen Luft zum Fensterrand.
const SIGNATUR_UEBERHANG = 4
const SIGNATUR_LINK ='https://forestercraft.com' // nur der Name ist der Link
const TRENNER = ' • '
const RAND = 1 // Zeichen Rand zur Fensterbreite (rechts sitzt ohnehin das [-] von Claude Code)

// Zahnrad: U+2699 mit U+FE0E (flache Textdarstellung). Das Terminal zeichnet es zwei Zellen breit,
// darum steht im Knopf ein Leerzeichen dahinter: so deckt die Hover-Markierung das ganze Zeichen.
const ZAHNRAD = '⚙︎'
const ICONS_LAENGE = 5 // " ⚙ " und 2 Luft vor der Signatur
const PRAEFIX_LAENGE = 3 // "▸" und 2 Abstand ganz vorn

// Modelle im Menü. alias: was an /model geht. Versionen bei neuen Modellen hier anpassen.
const MODELLE = [
  { name: 'Fable', version: '5.2', alias: 'claude-fable-5-2', muster: /fable/i, teuer: true },
  { name: 'Opus', version: '5.5', alias: 'opus', muster: /opus/i, teuer: false },
  { name: 'Sonnet', version: '5.5', alias: 'sonnet', muster: /sonnet/i, teuer: false },
  { name: 'Haiku', version: '5.5', alias: 'haiku', muster: /haiku/i, teuer: false },
] as const

type Sprache = 'de' | 'en'
type SpracheWahl = 'auto' | Sprache
type ResetArt = 'time' | 'countdown'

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
    noch: 'noch',
    keineDaten: 'Limits: noch keine Daten',
    tage: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    befehl: 'Statuszeile minimieren oder wieder ausklappen',
    minimiert: 'Statuszeile minimiert. Mit /limits wieder ausklappen.',
    ausgeklappt: 'Statuszeile ausgeklappt.',
    warnung: (name: string, prozent: number) => `Achtung: ${name} bei ${prozent} %`,
    teuer: 'kostenintensiv',
    an: 'an',
    aus: 'aus',
    labels: {
      sprache: 'Sprache:',
      signatur: 'Signatur:',
      kontext: 'Kontext:',
      reset: 'Reset:',
      warnung: 'Warnung:',
      farben: 'Farben:',
    },
    resetWerte: { time: 'Uhrzeit', countdown: 'Countdown' },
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
    noch: 'in',
    keineDaten: 'Limits: no data yet',
    tage: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    befehl: 'Minimize the usage status line or expand it again',
    minimiert: 'Status line minimized. Expand it again with /limits.',
    ausgeklappt: 'Status line expanded.',
    warnung: (name: string, prozent: number) => `Heads up: ${name} at ${prozent} %`,
    teuer: 'expensive',
    an: 'on',
    aus: 'off',
    labels: {
      sprache: 'Language:',
      signatur: 'Signature:',
      kontext: 'Context:',
      reset: 'Reset:',
      warnung: 'Warning:',
      farben: 'Colors:',
    },
    resetWerte: { time: 'time', countdown: 'countdown' },
  },
} as const

type Texte = (typeof TEXTE)[Sprache]

// Zustand der Sitzung; gemerkt wird er zusätzlich im Store (siehe session.start)
const isMinimized = atom({ plugin: 'usage-status', key: 'isMinimized' } as const, false)
const lang = atom({ plugin: 'usage-status', key: 'lang' } as const, 'auto')
const showSignature = atom({ plugin: 'usage-status', key: 'showSignature' } as const, true)
const showContext = atom({ plugin: 'usage-status', key: 'showContext' } as const, true)
const resetMode = atom({ plugin: 'usage-status', key: 'resetMode' } as const, 'time')
const warnAt = atom({ plugin: 'usage-status', key: 'warnAt' } as const, 80)
const useColors = atom({ plugin: 'usage-status', key: 'useColors' } as const, true)
const isModelOpen = atom({ plugin: 'usage-status', key: 'isModelOpen' } as const, false)
const isSettingsOpen = atom({ plugin: 'usage-status', key: 'isSettingsOpen' } as const, false)

const ampel = (prozent: number) =>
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
const uhrzeit = (iso: string | undefined, mitTag: boolean, tage: readonly string[]) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const uhr = `${zwei(d.getHours())}:${zwei(d.getMinutes())}`
  return mitTag ? `${tage[d.getDay()]} ${uhr}` : uhr
}

// ISO-Zeitstempel -> Restzeit "1h 46m" oder "2d 15h"
const restzeit = (iso: string | undefined) => {
  if (!iso) return ''
  const ms = new Date(iso).getTime() - Date.now()
  if (!(ms > 0)) return ''
  const minuten = Math.round(ms / 60000)
  const tage = Math.floor(minuten / 1440)
  const stunden = Math.floor((minuten % 1440) / 60)
  const rest = minuten % 60
  if (tage > 0) return `${tage}d ${stunden}h`
  if (stunden > 0) return `${stunden}h ${rest}m`
  return `${rest}m`
}

type Stueck = { text: string; color?: string; modell?: true; limit?: true }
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

type Ansicht = {
  wahl: SpracheWahl
  breite: number
  istMini: boolean
  zeigeSignatur: boolean
  zeigeKontext: boolean
  resetArt: ResetArt
  farbenAn: boolean
}

type Zeile = {
  t: Texte
  modellId: string
  stuecke: Stueck[]
  mitSignatur: boolean
  luecke: number
}

// Baut den Inhalt der Zeile und wählt die Stufe, die in die Breite passt.
async function zeileBauen($: EngineInterface, a: Ansicht): Promise<Zeile> {
  const t = TEXTE[await sprache($, a.wahl)]
  const nutzung = await $.session.usage()
  const modellId = (await $.session.model()) ?? ''
  const fuenfStunden = nutzung.rateLimits.find(r => r.kind === 'five_hour')
  const woche = nutzung.rateLimits.find(r => r.kind === 'seven_day')
  const kontext = nutzung.context.percent

  // Farben aus: alles im Grau der Beschriftungen
  const farbe = (prozent: number) => (a.farbenAn ? ampel(prozent) : FARBE_TEXT)
  // Das Modell trägt die Farbe des 5-Stunden-Limits
  const modellFarbe = fuenfStunden
    ? farbe(fuenfStunden.percentUsed)
    : a.farbenAn
      ? FARBE_OK
      : FARBE_TEXT

  const bauen = (stufe: Stufe): Stueck[] => {
    const abschnitte: Stueck[][] = []

    if (modellId) {
      abschnitte.push([
        { text: stufe.kontext ? t.modell : '' },
        { text: modellName(modellId), color: modellFarbe, modell: true },
      ])
    }

    if (stufe.kontext && a.zeigeKontext && typeof kontext === 'number') {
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
      let reset = ''
      if (stufe.reset && a.resetArt === 'countdown') {
        const rest = restzeit(f.limit.resetsAt)
        reset = rest ? ` (${t.noch} ${rest})` : ''
      } else if (stufe.reset) {
        const zeit = uhrzeit(f.limit.resetsAt, f.mitTag, t.tage)
        reset = zeit ? ` (${t.bis} ${zeit}${stufe.uhr ? t.uhr : ''})` : ''
      }
      abschnitte.push([
        { text: `${f.name}: ` },
        { text: `${Math.round(f.limit.percentUsed)} %`, color: farbe(f.limit.percentUsed), limit: true },
        ...(reset ? [{ text: reset }] : []),
      ])
    }

    if (!nutzung.rateLimits.length) {
      abschnitte.push([{ text: t.keineDaten }])
    }

    const stuecke: Stueck[] = []
    abschnitte.forEach((abschnitt, i) => {
      if (i > 0) stuecke.push({ text: TRENNER, color: FARBE_SIGNATUR })
      stuecke.push(...abschnitt)
    })
    return stuecke
  }

  if (a.istMini) {
    return { t, modellId, stuecke: bauen(MINI_STUFE), mitSignatur: false, luecke: 0 }
  }

  const platz = Math.max(20, a.breite - RAND - ICONS_LAENGE - PRAEFIX_LAENGE)
  let stuecke: Stueck[] = []
  let mitSignatur = false
  for (const stufe of STUFEN) {
    if (stufe.signatur && !a.zeigeSignatur) continue
    stuecke = bauen(stufe)
    mitSignatur = stufe.signatur
    const bedarf = laenge(stuecke) + (stufe.signatur ? 2 + SIGNATUR_LAENGE - SIGNATUR_UEBERHANG : 0)
    if (bedarf <= platz) break
  }

  // Lücke aus Leerzeichen bis zum rechten Rand: mit Signatur steht sie ganz rechts,
  // ohne Signatur rückt das Zahnrad an ihre Stelle (die 2 Zeichen Luft davor entfallen dann)
  const luecke = mitSignatur
    ? Math.max(2, platz - laenge(stuecke) - (SIGNATUR_LAENGE - SIGNATUR_UEBERHANG))
    : Math.max(1, a.breite - PRAEFIX_LAENGE - laenge(stuecke))

  return { t, modellId, stuecke, mitSignatur, luecke }
}

// Einmalige Warnung je Limit-Fenster: gemerkt wird der Reset-Zeitpunkt des Fensters.
// Im Speicher (gegen Doppelmeldung im selben Moment) und im Store (überlebt einen Neustart).
// Nach dem Reset gilt ein neuer Zeitpunkt, dann darf wieder gewarnt werden.
const gewarnt = new Set<string>()

async function warnen($: EngineInterface, t: Texte, schwelle: number) {
  if (!schwelle) return
  const nutzung = await $.session.usage()

  for (const limit of nutzung.rateLimits) {
    if (limit.kind !== 'five_hour' && limit.kind !== 'seven_day') continue
    if (limit.percentUsed < schwelle) continue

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

    const wahl = await $.store.get('sprache')
    if (wahl === 'auto' || wahl === 'de' || wahl === 'en') await update($, lang, () => wahl)

    const signatur = await $.store.get('signatur')
    if (typeof signatur === 'boolean') await update($, showSignature, () => signatur)

    const kontext = await $.store.get('kontext')
    if (typeof kontext === 'boolean') await update($, showContext, () => kontext)

    const reset = await $.store.get('reset')
    if (reset === 'time' || reset === 'countdown') await update($, resetMode, () => reset)

    const schwelle = await $.store.get('warnung')
    if (schwelle === 0 || schwelle === 80 || schwelle === 90 || schwelle === 95) {
      await update($, warnAt, () => schwelle)
    }

    const farben = await $.store.get('farben')
    if (typeof farben === 'boolean') await update($, useColors, () => farben)

    const t = TEXTE[await sprache($, await read($, lang))]
    await $.command.register({ name: 'limits', description: t.befehl })

    return next(e)
  })

  // /limits: minimieren oder wieder ausklappen, wie der Klick auf ▸
  on('command.run', { command: 'limits' }, async $ => {
    const t = TEXTE[await sprache($, await read($, lang))]
    const war = await read($, isMinimized)
    await update($, isMinimized, () => !war)
    await $.store.set('minimiert', !war)

    return { text: war ? t.ausgeklappt : t.minimiert }
  })

  // Nach jeder Antwort prüfen, ob ein Limit die Schwelle erreicht hat (die Warnung kommt nur einmal)
  on('turn.complete', async ($, e, next) => {
    await warnen($, TEXTE[await sprache($, await read($, lang))], await read($, warnAt))

    return next(e)
  })

  // Die Zeile über dem Eingabefeld
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Text, Link, Button } = $.ui.resolve(e)
    const istMini = await read($, isMinimized)
    const wahl = await read($, lang)
    const zeigeSignatur = await read($, showSignature)
    const zeigeKontext = await read($, showContext)
    const resetArt = await read($, resetMode)
    const schwelle = await read($, warnAt)
    const farbenAn = await read($, useColors)
    const istModellOffen = await read($, isModelOpen)
    const istEinstellungenOffen = await read($, isSettingsOpen)
    const breite = e.props.bodyColumns

    const { t, modellId, stuecke, mitSignatur, luecke } = await zeileBauen($, {
      wahl,
      breite,
      istMini,
      zeigeSignatur,
      zeigeKontext,
      resetArt,
      farbenAn,
    })
    const gruen = farbenAn ? FARBE_OK : FARBE_TEXT

    // Trennlinie über der Zeile (wie beim Eingabefeld), darunter eine Leerzeile als Schutzraum.
    // Sie ist die oberste Zeile des Blocks; das [-] von Claude Code sitzt an ihrem rechten Ende.
    const trennlinie = (
      <Text key="trennlinie" color={FARBE_TEXT}>
        {'─'.repeat(Math.max(1, breite))}
      </Text>
    )

    // Pfeil ganz vorn: grün = ausgeklappt, grau = minimiert; Klick schaltet um
    const pfeil = (
      <Box key="pfeil" flexShrink={0}>
        <Button
          key="minimieren"
          label="▸"
          plain
          onPress={async () => {
            await update($, isMinimized, () => !istMini)
            await update($, isModelOpen, () => false)
            await update($, isSettingsOpen, () => false)
            await $.store.set('minimiert', !istMini)
          }}
        >
          <Text color={istMini ? FARBE_TEXT : gruen}>▸</Text>
        </Button>
        <Text>{'  '}</Text>
      </Box>
    )

    // Klick auf eine Limit-Prozentzahl öffnet die /usage-Seite
    const stueckAnzeigen = (s: Stueck, key: string) =>
      s.limit ? (
        <Box key={key} flexShrink={0}>
          <Button
            key={`${key}-usage`}
            label={s.text}
            plain
            onPress={() => {
              void $.command.run({ command: 'usage' }).catch(() => {})
            }}
          >
            <Text color={s.color}>{s.text}</Text>
          </Button>
        </Box>
      ) : (
        <Box key={key} flexShrink={0}>
          <Text color={s.color ?? FARBE_TEXT} bold={s.text === TRENNER}>
            {s.text}
          </Text>
        </Box>
      )

    // Minimiert: ▸ Modell • 5h • Woche
    if (istMini) {
      return (
        <Box flexDirection="column">
          {trennlinie}
          <Box flexWrap="nowrap" marginTop={1}>
            {pfeil}
            {stuecke.map((s, i) => stueckAnzeigen(s, `m${i}`))}
          </Box>
        </Box>
      )
    }

    // Einstellungen: je Zeile eine Beschriftung und die Werte zum Anklicken
    type Wert = { schluessel: string; text: string; istAktiv: boolean; setzen: () => Promise<void> }
    const einstellungen: { id: string; label: string; werte: Wert[] }[] = [
      {
        id: 'sprache',
        label: t.labels.sprache,
        werte: (['auto', 'de', 'en'] as const).map(w => ({
          schluessel: w,
          text: w,
          istAktiv: wahl === w,
          setzen: async () => {
            await update($, lang, () => w)
            await $.store.set('sprache', w)
          },
        })),
      },
      {
        id: 'signatur',
        label: t.labels.signatur,
        werte: ([true, false] as const).map(w => ({
          schluessel: w ? 'an' : 'aus',
          text: w ? t.an : t.aus,
          istAktiv: zeigeSignatur === w,
          setzen: async () => {
            await update($, showSignature, () => w)
            await $.store.set('signatur', w)
          },
        })),
      },
      {
        id: 'kontext',
        label: t.labels.kontext,
        werte: ([true, false] as const).map(w => ({
          schluessel: w ? 'an' : 'aus',
          text: w ? t.an : t.aus,
          istAktiv: zeigeKontext === w,
          setzen: async () => {
            await update($, showContext, () => w)
            await $.store.set('kontext', w)
          },
        })),
      },
      {
        id: 'reset',
        label: t.labels.reset,
        werte: (['time', 'countdown'] as const).map(w => ({
          schluessel: w,
          text: t.resetWerte[w],
          istAktiv: resetArt === w,
          setzen: async () => {
            await update($, resetMode, () => w)
            await $.store.set('reset', w)
          },
        })),
      },
      {
        id: 'warnung',
        label: t.labels.warnung,
        werte: ([0, 80, 90, 95] as const).map(w => ({
          schluessel: String(w),
          text: w ? `${w} %` : t.aus,
          istAktiv: schwelle === w,
          setzen: async () => {
            await update($, warnAt, () => w)
            await $.store.set('warnung', w)
          },
        })),
      },
      {
        id: 'farben',
        label: t.labels.farben,
        werte: ([true, false] as const).map(w => ({
          schluessel: w ? 'an' : 'aus',
          text: w ? t.an : t.aus,
          istAktiv: farbenAn === w,
          setzen: async () => {
            await update($, useColors, () => w)
            await $.store.set('farben', w)
          },
        })),
      },
    ]
    const labelBreite = Math.max(...einstellungen.map(z => z.label.length)) + 1
    const listenBreite = Math.max(
      ...einstellungen.map(
        z => labelBreite + z.werte.reduce((n, w) => n + w.text.length + 2, 0) + 2,
      ),
    )

    const zahnrad = (
      <Box key="zahnrad" flexShrink={0}>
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
      </Box>
    )

    // Spalte, in der das ⚙ beginnt; die Einstellungen klappen bündig darüber auf
    const iconSpalte = PRAEFIX_LAENGE + laenge(stuecke) + luecke
    const einstellungenEinzug = Math.max(0, Math.min(iconSpalte, breite - listenBreite - RAND))

    return (
      <Box flexDirection="column">
        {trennlinie}
        <Text key="schutzraum">{' '}</Text>
        {istModellOffen &&
          MODELLE.map(m => {
            const istAktiv = m.muster.test(modellId)
            const text = `${m.name} ${m.version}${m.teuer ? ` (${t.teuer})` : ''}`

            return (
              <Box key={m.name} marginLeft={PRAEFIX_LAENGE + t.modell.length}>
                {/* plain: ohne Klammern; das gewählte Modell im Grün der Zeile, die anderen grau */}
                <Button
                  key={`modell-${m.name}`}
                  label={text}
                  plain
                  onPress={async () => {
                    await update($, isModelOpen, () => false)
                    // Nicht abwarten: /model läuft erst, wenn die Session frei ist.
                    // Mitten in einer Antwort würde der Klick sonst sein Zeitlimit (10 s) reißen.
                    if (!istAktiv) {
                      void $.command.run({ command: 'model', args: m.alias }).catch(() => {})
                    }
                  }}
                >
                  <Text color={istAktiv ? gruen : FARBE_TEXT} bold={istAktiv && !farbenAn}>
                    {istAktiv ? `● ${text}` : text}
                  </Text>
                </Button>
              </Box>
            )
          })}
        {istEinstellungenOffen && (
          <Box key="einstellungen" flexDirection="column" marginLeft={einstellungenEinzug}>
            {einstellungen.map(zeile => (
              <Box key={zeile.id} flexShrink={0}>
                <Text color={FARBE_TEXT}>{zeile.label.padEnd(labelBreite)}</Text>
                {zeile.werte.map(w => (
                  <Box key={w.schluessel} flexShrink={0}>
                    <Button key={`${zeile.id}-${w.schluessel}`} label={w.text} plain onPress={w.setzen}>
                      <Text color={w.istAktiv ? gruen : FARBE_TEXT} bold={w.istAktiv && !farbenAn}>
                        {w.istAktiv ? `● ${w.text}` : w.text}
                      </Text>
                    </Button>
                    <Text>{'  '}</Text>
                  </Box>
                ))}
              </Box>
            ))}
          </Box>
        )}
        {/* Leerzeile zwischen offenem Dropdown und der Zeile */}
        {(istModellOffen || istEinstellungenOffen) && <Text key="dropdown-abstand">{' '}</Text>}
        <Box flexWrap="nowrap">
          {pfeil}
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

            return stueckAnzeigen(s, `s${i}`)
          })}
          {luecke > 0 && (
            <Box key="luecke" flexShrink={0}>
              <Text>{' '.repeat(luecke)}</Text>
            </Box>
          )}
          {/* Ohne Signatur: Platzhalter ohne Breite am Rand, das Zahnrad ragt wie die Signatur
              unter das [-] und endet bündig mit ihm */}
          <Box key="icons" flexShrink={0} {...(mitSignatur ? {} : { width: 0 })}>
            {mitSignatur ? (
              zahnrad
            ) : (
              <Box key="zahnrad-rand" position="absolute" right={-SIGNATUR_UEBERHANG}>
                {zahnrad}
              </Box>
            )}
            {mitSignatur && <Text>{'  '}</Text>}
          </Box>
          {mitSignatur && (
            <Box key="signatur" flexShrink={0} width={SIGNATUR_LAENGE - SIGNATUR_UEBERHANG}>
              <Box position="absolute" right={-SIGNATUR_UEBERHANG}>
                <Text color={FARBE_SIGNATUR}>
                  {SIGNATUR_VOR}
                  <Link href={SIGNATUR_LINK}>{SIGNATUR_NAME}</Link>
                </Text>
              </Box>
            </Box>
          )}
        </Box>
      </Box>
    )
  })

  // Unter dem Eingabefeld: nichts (kompakt, ohne Leerzeilen).
  // Kein next(e): sonst zeichnet dort eine andere Statuszeile (etwa eine ältere Version des Plugins).
  on('ui.render', { component: 'StatusLine' }, async ($, e) => {
    const { Box } = $.ui.resolve(e)

    return <Box />
  })
}
