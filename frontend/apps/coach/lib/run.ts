import type { TFunction } from 'i18next'
import type { RunSpec } from './types'

const time = (sec: number) => (sec % 60 === 0 ? `${sec / 60} min` : `${sec} s`)

/** "15 min + 6 × 800 m (120 s) + 10 min"; empty for an easy or long run, whose distance says it all. */
export function runSteps(r: RunSpec | undefined, t: TFunction): string {
  if (!r || r.kind === 'easy' || r.kind === 'long') return ''
  const core =
    r.kind === 'tempo'
      ? t('run.tempo', { min: r.tempo_minutes })
      : t(r.rep_pace === 'tempo' ? 'run.repsTempo' : 'run.reps', {
          reps: r.reps,
          size: r.rep_seconds ? time(r.rep_seconds) : `${r.rep_meters} m`,
          rest: time(r.recovery_seconds),
        })
  return [
    r.warmup_minutes > 0 ? t('run.warmup', { min: r.warmup_minutes }) : '',
    core,
    r.cooldown_minutes > 0 ? t('run.cooldown', { min: r.cooldown_minutes }) : '',
  ]
    .filter(Boolean)
    .join(' + ')
}
