import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

// Statuszeile: Modell • Kontext • 5-Stunden-Limit • Wochenlimit.
// Nur die Prozentzahlen (und das Modell) sind farbig (Pastell): grün < 70 %, gelb ab 70 %, rot ab 90 %.
// Aus- und wieder einblenden mit /limits (die Statuszeile erlaubt keine Buttons).
// Bei schmalem Fenster wird die Zeile stufenweise kürzer, statt umzubrechen.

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
const WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']

const isHidden = atom({ plugin: 'usage-statusline', key: 'isHidden' } as const, false)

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

// ISO-Zeitstempel -> "14:30" oder (mit Tag) "Do 14:30"
const zeit = (iso: string | undefined, mitTag: boolean) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const uhr = `${zwei(d.getHours())}:${zwei(d.getMinutes())}`
  return mitTag ? `${WOCHENTAGE[d.getDay()]} ${uhr}` : uhr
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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'limits',
      description: 'Statuszeile mit Limits ein- oder ausblenden',
    })

    return next(e)
  })

  on('command.run', { command: 'limits' }, async $ => {
    const war = await read($, isHidden)
    await update($, isHidden, () => !war)

    return {
      text: war
        ? 'Statuszeile eingeblendet.'
        : 'Statuszeile ausgeblendet. Mit /limits wieder einblenden.',
    }
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const { Box, Text } = $.ui.resolve(e)

    // Ausgeblendet: leere Zeile, wieder einblenden mit /limits
    if (await read($, isHidden)) {
      return <Box />
    }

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
          { text: 'Modell: ' },
          { text: modellName(modell), color: modellFarbe },
        ])
      }

      if (typeof kontext === 'number') {
        abschnitte.push([
          { text: 'Kontext: ' },
          { text: `${Math.round(kontext)} %`, color: farbe(kontext) },
        ])
      }

      const fenster = [
        { limit: fuenfStunden, name: stufe.lang ? '5-Stunden-Limit' : '5h', mitTag: false },
        { limit: woche, name: stufe.lang ? 'Wochenlimit' : 'Woche', mitTag: true },
      ]
      for (const f of fenster) {
        if (!f.limit) continue
        const reset = stufe.reset ? zeit(f.limit.resetsAt, f.mitTag) : ''
        abschnitte.push([
          { text: `${f.name}: ` },
          { text: `${Math.round(f.limit.percentUsed)} %`, color: farbe(f.limit.percentUsed) },
          ...(reset ? [{ text: ` (bis ${reset}${stufe.uhr ? ' Uhr' : ''})` }] : []),
        ])
      }

      if (!nutzung.rateLimits.length) {
        abschnitte.push([{ text: 'Limits: noch keine Daten' }])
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
