// Monthly health report as a PDF. jsPDF is loaded on demand so it stays out of
// the main bundle. Colours are the light-theme values of the CSS tokens.
import type { TFunction } from 'i18next'
import { fmtDate, fmtNum, localDate } from '@shared/format'
import type { Profile } from '@shared/session'
import { dayOf } from './calc'
import type { Goals } from './goals'
import type { Burned } from './hooks'
import type { Entry } from './types'

type RGB = [number, number, number]
const INK: RGB = [11, 27, 43]
const GOAL: RGB = [215, 38, 61]
const BLUELINE: RGB = [29, 78, 137]
const LINE: RGB = [213, 220, 227]
const MUTED: RGB = [74, 90, 106]
const ICE: RGB = [244, 246, 248]
const WHITE: RGB = [255, 255, 255]

const W = 210
const H = 297
const M = 15

/** jsPDF's built-in fonts are Latin-1 only; swap the few characters we produce that aren't. */
const pdfText = (s: string) => s.replace(/[\u2212\u2013\u2014]/g, '-').replace(/[\u00a0\u202f]/g, ' ')

export interface ReportInput {
  month: string // YYYY-MM
  entries: Entry[]
  burned: Burned
  profile: Profile
  goals: Goals
  t: TFunction
}

export async function downloadReport({ month, entries, burned, profile, goals, t }: ReportInput): Promise<void> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF()
  const monthLabel = fmtDate(`${month}-01`, { month: 'long', year: 'numeric' })
  const inMonth = entries.filter((e) => dayOf(e.timestamp).startsWith(month))
  let y = 0

  const text = (s: string, x: number, yy: number, opts?: { align?: 'left' | 'right' }) => doc.text(pdfText(s), x, yy, opts)
  const fill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2])
  const draw = (c: RGB) => doc.setDrawColor(c[0], c[1], c[2])
  const color = (c: RGB) => doc.setTextColor(c[0], c[1], c[2])
  const font = (style: 'normal' | 'bold', size: number) => {
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
  }

  const header = (full: boolean) => {
    const h = full ? 36 : 20
    fill(INK)
    doc.rect(0, 0, W, h, 'F')
    color(WHITE)
    font('bold', full ? 20 : 12)
    text(t('food.report.title'), M, full ? 17 : 13)
    if (full) {
      font('normal', 10)
      text(t('food.report.subtitle'), M, 25)
    }
    font('bold', full ? 12 : 9)
    text(monthLabel, W - M, full ? 21 : 13, { align: 'right' })
    fill(GOAL)
    doc.rect(0, h, W, 1.5, 'F')
    y = h + 14
  }

  const pageBreak = (needed: number) => {
    if (y + needed > H - 18) {
      doc.addPage()
      header(false)
    }
  }

  const sectionTitle = (title: string) => {
    pageBreak(30)
    color(INK)
    font('bold', 13)
    text(title, M, y)
    y += 2.5
    draw(BLUELINE)
    doc.setLineWidth(0.6)
    doc.line(M, y, M + 24, y)
    doc.setLineWidth(0.2)
    y += 7
  }

  /** Two columns of label/value pairs. */
  const facts = (rows: [string, string][]) => {
    font('normal', 10)
    const half = Math.ceil(rows.length / 2)
    rows.forEach(([label, value], i) => {
      const col = i < half ? 0 : 1
      const row = i < half ? i : i - half
      const x = M + col * 95
      const yy = y + row * 7
      color(MUTED)
      text(label, x, yy)
      color(INK)
      font('bold', 10)
      text(value, x + 55, yy)
      font('normal', 10)
    })
    y += half * 7 + 6
  }

  const table = (cols: { label: string; x: number; align?: 'right' }[], rows: string[][], empty: string) => {
    pageBreak(20)
    fill(INK)
    doc.rect(M, y, W - 2 * M, 8, 'F')
    color(WHITE)
    font('bold', 8)
    for (const c of cols) text(c.label, c.x, y + 5.5, { align: c.align })
    y += 8
    font('normal', 9)
    color(INK)
    draw(LINE)
    if (rows.length === 0) {
      color(MUTED)
      text(empty, M + 4, y + 6)
      y += 10
      return
    }
    rows.forEach((r, i) => {
      pageBreak(9)
      if (i % 2 === 1) {
        fill(ICE)
        doc.rect(M, y, W - 2 * M, 8, 'F')
      }
      doc.line(M, y + 8, W - M, y + 8)
      color(INK)
      r.forEach((cell, j) => text(cell, cols[j].x, y + 5.5, { align: cols[j].align }))
      y += 8
    })
    y += 8
  }

  const kcal = (n: number) => `${fmtNum(Math.round(n))} ${t('unit.kcal')}`
  const g = (n: number) => `${fmtNum(Math.round(n))} ${t('unit.g')}`

  header(true)

  // Profile and targets.
  sectionTitle(t('food.report.profile'))
  facts([
    [t('food.report.name'), profile.name || profile.username || '-'],
    [t('food.report.position'), profile.hockey_position || '-'],
    [t('food.report.water'), `${fmtNum(goals.water)} ${t('unit.ml')}`],
    [t('macro.calories'), kcal(goals.calories)],
    [t('macro.protein'), g(goals.protein)],
    [t('macro.carbs'), g(goals.carbs)],
    [t('macro.fat'), g(goals.fat)],
  ])

  // Nutrition summary (this month only).
  const days = new Set(inMonth.map((e) => dayOf(e.timestamp))).size
  const per = (k: 'calories' | 'protein' | 'carbs' | 'fat') =>
    days ? inMonth.reduce((s, e) => s + (e[k] || 0), 0) / days : 0
  const totalKcal = inMonth.reduce((s, e) => s + e.calories, 0)
  sectionTitle(t('food.report.nutrition'))
  facts([
    [t('food.report.daysLogged'), fmtNum(days)],
    [t('food.report.totalKcal'), kcal(totalKcal)],
    [t('food.report.avgKcal'), kcal(per('calories'))],
    [t('food.report.avgProtein'), g(per('protein'))],
    [t('food.report.avgCarbs'), g(per('carbs'))],
    [t('food.report.avgFat'), g(per('fat'))],
  ])

  // Activity.
  sectionTitle(t('food.report.activity'))
  const workouts = burned.workouts.filter((w) => String(w.date).slice(0, 7) === month)
  const activities = burned.activities.filter((a) => dayOf(a.start).startsWith(month))
  if (!burned.available) {
    font('normal', 10)
    color(MUTED)
    text(t('food.report.activityOff'), M, y)
    y += 12
  } else {
    const totalBurned =
      workouts.reduce((s, w) => s + (w.calories_burned || 0), 0) +
      activities.reduce((s, a) => s + (a.active_energy_kcal || 0), 0)
    facts([
      [t('food.report.workouts'), fmtNum(workouts.length)],
      [t('food.report.activities'), fmtNum(activities.length)],
      [t('food.report.burned'), kcal(totalBurned)],
    ])

    const rows = [
      ...workouts.map((w) => ({
        day: String(w.date).slice(0, 10),
        name: w.notes ? t('food.report.workoutNamed', { notes: w.notes }) : t('food.report.workout'),
        kcal: w.calories_burned || 0,
        detail: t('food.report.exercises', { count: w.logs?.length ?? 0 }),
      })),
      ...activities.map((a) => ({
        day: dayOf(a.start),
        name: a.name || t('food.report.activity'),
        kcal: a.active_energy_kcal || 0,
        detail: a.duration_sec ? `${Math.round(a.duration_sec / 60)} ${t('unit.min')}` : '-',
      })),
    ]
      .sort((a, b) => b.day.localeCompare(a.day))
      .slice(0, 10)

    sectionTitle(t('food.report.recentActivity'))
    table(
      [
        { label: t('food.report.colDate'), x: M + 4 },
        { label: t('food.report.colActivity'), x: M + 32 },
        { label: t('food.report.colKcal'), x: 150, align: 'right' },
        { label: t('food.report.colDetails'), x: 158 },
      ],
      rows.map((r) => [
        fmtDate(r.day, { day: 'numeric', month: 'short' }),
        r.name.slice(0, 48),
        fmtNum(Math.round(r.kcal)),
        r.detail.slice(0, 22),
      ]),
      t('food.report.noActivity'),
    )
  }

  // Top foods by calories.
  sectionTitle(t('food.report.topFoods'))
  const top = [...inMonth].sort((a, b) => b.calories - a.calories).slice(0, 15)
  table(
    [
      { label: t('food.report.colDate'), x: M + 4 },
      { label: t('food.report.colMeal'), x: M + 26 },
      { label: t('food.report.colFood'), x: M + 52 },
      { label: t('food.report.colKcal'), x: 152, align: 'right' },
      { label: t('food.report.colPcf'), x: W - M - 4, align: 'right' },
    ],
    top.map((e) => [
      fmtDate(e.timestamp, { day: 'numeric', month: 'short' }),
      t(`food.meal.${e.meal}`),
      e.name.slice(0, 38),
      fmtNum(e.calories),
      `${Math.round(e.protein)} / ${Math.round(e.carbs)} / ${Math.round(e.fat)}`,
    ]),
    t('food.report.noFood'),
  )

  // Footer on every page.
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    font('normal', 8)
    color(MUTED)
    text(t('food.report.generated', { date: fmtDate(localDate(), { day: 'numeric', month: 'long', year: 'numeric' }) }), M, H - 9)
    text(t('food.report.page', { page: i, pages }), W - M, H - 9, { align: 'right' })
  }

  doc.save(`Health_Report_${month.replace('-', '_')}.pdf`)
}
