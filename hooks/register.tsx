import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

// Statuszeile / status line: Modell • Kontext • 5-Stunden-Limit • Wochenlimit.
// Nur die Prozentzahlen (und das Modell) sind farbig (Pastell): grün < 70 %, gelb ab 70 %, rot ab 90 %.
// Aus- und wieder einblenden mit /limits (die Statuszeile erlaubt keine Buttons).
// Bei schmalem Fenster wird die Zeile stufenweise kürzer, statt umzubrechen.
// Sprache: Einstellung "language" (auto | de | en); auto folgt der Sprache von Claude Code.

const FARBE_OK = '#8fd19e'
const FARBE_WARN = '#ebd08a'
const FARBE_KRITISCH = '#eb9a9a'
const FARBE_SIGNATUR = '#555555'
// Theme-Farbe 'inactive': dasselbe Grau wie Hinweise ("shift+tab to cycle")
const FARBE_TEXT = 'inactive'

const ABSTAND_OBEN_UNTEN = 1 // Leerzeilen über und unter der Statuszeile
const SIGNATUR = 'made by forester.craft'
const TRENNER = ' • '
const RAND = 4 // Zeichen Sicherheitsabstand zur Fensterbreite

type Sprache = 'de' | 'en'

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
    befehl: 'Statuszeile mit Limits ein- oder ausblenden',
    an: 'Statuszeile eingeblendet.',
    aus: 'Statuszeile ausgeblendet. Mit /limits wieder einblenden.',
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
    befehl: 'Show or hide the usage status line',
    an: 'Status line shown.',
    aus: 'Status line hidden. Show it again with /limits.',
  },
} as const

const isHidden = atom({ plugin: 'usage-status', key: 'isHidden' } as const, false)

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

type Stueck = { text: string; color?: string }
type Stufe = { lang: boolean; reset: boolean; uhr: boolean; signatur: boolean }

// Von ausführlich bis knapp; die erste Stufe, die in die Breite passt, gewinnt.
const STUFEN: Stufe[] = [
  { lang: true, reset: true, uhr: true, signatur: true },
  { lang: true, reset: true, uhr: true, signatur: false },
  { lang: false, reset: true, uhr: false, signatur: false },
  { lang: false, reset: false, uhr: false, signatur: false },
]

const laenge = (stuecke: Stueck[]) => stuecke.reduce((n, s) => n + s.text.length, 0)

const istDeutsch = (wert: unknown) =>
  typeof wert === 'string' && /^(de|german|deutsch)/i.test(wert.trim())

// "de" oder "en" fest; "auto": Spracheinstellung von Claude Code, sonst Systemsprache, sonst Englisch
let erkannt: Sprache | undefined

async function sprache($: EngineInterface, eingestellt: unknown): Promise<Sprache> {
  if (eingestellt === 'de' || eingestellt === 'en') return eingestellt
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

export const register: Register = (on, options) => {
  const eingestellt = options.language

  on('session.start', async ($, e, next) => {
    const t = TEXTE[await sprache($, eingestellt)]
    await $.command.register({ name: 'limits', description: t.befehl })

    return next(e)
  })

  on('command.run', { command: 'limits' }, async $ => {
    const t = TEXTE[await sprache($, eingestellt)]
    const war = await read($, isHidden)
    await update($, isHidden, () => !war)

    return { text: war ? t.an : t.aus }
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const { Box, Text } = $.ui.resolve(e)

    // Ausgeblendet: leere Zeile, wieder einblenden mit /limits
    if (await read($, isHidden)) {
      return <Box />
    }

    const t = TEXTE[await sprache($, eingestellt)]
    const nutzung = await $.session.usage()
    const modell = await $.session.model()
    const fuenfStunden = nutzung.rateLimits.find(r => r.kind === 'five_hour')
    const woche = nutzung.rateLimits.find(r => r.kind === 'seven_day')
    const kontext = nutzung.context.percent

    // Das Modell trägt die Farbe des 5-Stunden-Limits
    const modellFarbe = fuenfStunden ? farbe(fuenfStunden.percentUsed) : FARBE_OK

    const bauen = (stufe: Stufe): Stueck[] => {
      const abschnitte: Stueck[][] = []

      if (modell) {
        abschnitte.push([
          { text: t.modell },
          { text: modellName(modell), color: modellFarbe },
        ])
      }

      if (typeof kontext === 'number') {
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

    const platz = Math.max(20, e.props.columns - RAND)
    let stuecke: Stueck[] = []
    let mitSignatur = false
    for (const stufe of STUFEN) {
      stuecke = bauen(stufe)
      mitSignatur = stufe.signatur
      const bedarf = laenge(stuecke) + (stufe.signatur ? 2 + SIGNATUR.length : 0)
      if (bedarf <= platz) break
    }

    // Signatur ganz rechts: Lücke aus Leerzeichen, in derselben Zeile
    const luecke = mitSignatur ? Math.max(2, platz - laenge(stuecke) - SIGNATUR.length) : 0

    return (
      <Box paddingY={ABSTAND_OBEN_UNTEN}>
        <Text wrap="truncate-end">
          {stuecke.map((s, i) => (
            <Text key={`s${i}`} color={s.color ?? FARBE_TEXT} bold={s.text === TRENNER}>
              {s.text}
            </Text>
          ))}
          {mitSignatur && <Text>{' '.repeat(luecke)}</Text>}
          {mitSignatur && <Text color={FARBE_SIGNATUR}>{SIGNATUR}</Text>}
        </Text>
      </Box>
    )
  })
}
