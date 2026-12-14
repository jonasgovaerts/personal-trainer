import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { Equipment } from './types'

// The library's anatomy vocabulary (English in the dataset) and equipment keys,
// with Dutch translations. i18n.ts turns these into `bodyPart.*`, `target.*`,
// `muscle.*` and `gear.*` keys; unknown values fall back to the raw text.

type Pair = [en: string, nl: string]

export const BODY_PARTS: Record<string, Pair> = {
  back: ['Back', 'Rug'],
  cardio: ['Cardio', 'Cardio'],
  chest: ['Chest', 'Borst'],
  'lower arms': ['Forearms', 'Onderarmen'],
  'lower legs': ['Lower legs', 'Onderbenen'],
  neck: ['Neck', 'Nek'],
  shoulders: ['Shoulders', 'Schouders'],
  'upper arms': ['Upper arms', 'Bovenarmen'],
  'upper legs': ['Upper legs', 'Bovenbenen'],
  waist: ['Core', 'Romp'],
}

export const TARGETS: Record<string, Pair> = {
  abductors: ['Abductors', 'Abductoren'],
  abs: ['Abs', 'Buikspieren'],
  adductors: ['Adductors', 'Adductoren'],
  biceps: ['Biceps', 'Biceps'],
  calves: ['Calves', 'Kuiten'],
  'cardiovascular system': ['Heart and lungs', 'Hart en longen'],
  delts: ['Delts', 'Deltaspieren'],
  forearms: ['Forearms', 'Onderarmen'],
  glutes: ['Glutes', 'Bilspieren'],
  hamstrings: ['Hamstrings', 'Hamstrings'],
  lats: ['Lats', 'Brede rugspier'],
  'levator scapulae': ['Levator scapulae', 'Schouderbladheffer'],
  pectorals: ['Pecs', 'Borstspieren'],
  quads: ['Quads', 'Quadriceps'],
  'serratus anterior': ['Serratus', 'Zaagspier'],
  spine: ['Lower back', 'Rugstrekkers'],
  traps: ['Traps', 'Trapezius'],
  triceps: ['Triceps', 'Triceps'],
  'upper back': ['Upper back', 'Bovenrug'],
}

export const MUSCLES: Record<string, Pair> = {
  shoulders: ['Shoulders', 'Schouders'],
  hamstrings: ['Hamstrings', 'Hamstrings'],
  forearms: ['Forearms', 'Onderarmen'],
  triceps: ['Triceps', 'Triceps'],
  biceps: ['Biceps', 'Biceps'],
  quadriceps: ['Quadriceps', 'Quadriceps'],
  calves: ['Calves', 'Kuiten'],
  glutes: ['Glutes', 'Bilspieren'],
  core: ['Core', 'Core'],
  chest: ['Chest', 'Borst'],
  'hip flexors': ['Hip flexors', 'Heupbuigers'],
  obliques: ['Obliques', 'Schuine buikspieren'],
  'lower back': ['Lower back', 'Onderrug'],
  rhomboids: ['Rhomboids', 'Ruitvormige spieren'],
  trapezius: ['Trapezius', 'Trapezius'],
  'upper back': ['Upper back', 'Bovenrug'],
  traps: ['Traps', 'Trapezius'],
  deltoids: ['Deltoids', 'Deltaspieren'],
  'rear deltoids': ['Rear delts', 'Achterste deltaspieren'],
  brachialis: ['Brachialis', 'Brachialis'],
  back: ['Back', 'Rug'],
  ankles: ['Ankles', 'Enkels'],
  feet: ['Feet', 'Voeten'],
  'rotator cuff': ['Rotator cuff', 'Rotatorenmanchet'],
  'latissimus dorsi': ['Lats', 'Brede rugspier'],
  soleus: ['Soleus', 'Soleus'],
  'ankle stabilizers': ['Ankle stabilisers', 'Enkelstabilisatoren'],
  wrists: ['Wrists', 'Polsen'],
  'upper chest': ['Upper chest', 'Bovenste borstspieren'],
  'wrist extensors': ['Wrist extensors', 'Polsstrekkers'],
  'wrist flexors': ['Wrist flexors', 'Polsbuigers'],
  sternocleidomastoid: ['Neck flexors', 'Halsspieren'],
  hands: ['Hands', 'Handen'],
  abdominals: ['Abs', 'Buikspieren'],
  'grip muscles': ['Grip', 'Grijpkracht'],
  'lower abs': ['Lower abs', 'Onderbuik'],
  'inner thighs': ['Inner thighs', 'Binnenkant dijen'],
  shins: ['Shins', 'Schenen'],
  groin: ['Groin', 'Liezen'],
  lats: ['Lats', 'Brede rugspier'],
}

export const GEAR: Record<string, Pair> = {
  bodyweight: ['Bodyweight', 'Lichaamsgewicht'],
  dumbbell: ['Dumbbells', 'Dumbbells'],
  barbell: ['Barbell', 'Halterstang'],
  band: ['Resistance bands', 'Weerstandsbanden'],
  kettlebell: ['Kettlebells', 'Kettlebells'],
  pullup_bar: ['Pull-up bar', 'Optrekstang'],
  stability_ball: ['Stability ball', 'Fitnessbal'],
  medicine_ball: ['Medicine ball', 'Medicijnbal'],
  ez_bar: ['EZ bar', 'EZ-stang'],
  trap_bar: ['Trap bar', 'Trap bar'],
  cable: ['Cable station', 'Kabelstation'],
  smith: ['Smith machine', 'Smith machine'],
  machine: ['Gym machines', 'Fitnesstoestellen'],
  weighted: ['Weight vest or plates', 'Gewichtsvest of schijven'],
  assisted: ['Partner or assist machine', 'Partner of assistentie'],
  roller: ['Roller', 'Roller'],
  rope: ['Rope', 'Touw'],
  bosu: ['Bosu ball', 'Bosu-bal'],
  cardio_machine: ['Cardio machine', 'Cardiotoestel'],
  strongman: ['Sledgehammer and tyre', 'Sledgehammer en band'],
}

/** Gear groups for the Gear page, in display order. */
export const GEAR_GROUPS: { key: string; members: string[] }[] = [
  { key: 'free', members: ['dumbbell', 'kettlebell', 'barbell', 'ez_bar', 'trap_bar', 'weighted'] },
  { key: 'small', members: ['pullup_bar', 'band', 'medicine_ball', 'stability_ball', 'roller', 'rope', 'bosu', 'assisted'] },
  { key: 'gym', members: ['cable', 'smith', 'machine', 'cardio_machine', 'strongman'] },
]

export function vocabResources(): { en: Record<string, string>; nl: Record<string, string> } {
  const en: Record<string, string> = {}
  const nl: Record<string, string> = {}
  const add = (prefix: string, table: Record<string, Pair>) => {
    for (const [k, [e, n]] of Object.entries(table)) {
      en[`${prefix}.${k}`] = e
      nl[`${prefix}.${k}`] = n
    }
  }
  add('bodyPart', BODY_PARTS)
  add('target', TARGETS)
  add('muscle', MUSCLES)
  add('gear', GEAR)
  return { en, nl }
}

function capitalise(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

/** Translators for anatomy and gear, falling back to the raw value. */
export function useVocab() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  return useMemo(() => {
    const look = (prefix: string, value: string | undefined | null) =>
      value ? t(`${prefix}.${value}`, { defaultValue: capitalise(value) }) : ''
    return {
      lang,
      bodyPart: (v?: string | null) => look('bodyPart', v),
      target: (v?: string | null) => look('target', v),
      muscle: (v?: string | null) => look('muscle', v),
      gear: (e: Pick<Equipment, 'key' | 'name'>) => (e.key ? t(`gear.${e.key}`, { defaultValue: e.name }) : e.name),
    }
  }, [t, lang])
}
