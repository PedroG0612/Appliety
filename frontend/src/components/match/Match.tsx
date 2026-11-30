import clsx from 'clsx'
import { Info } from 'lucide-react'
import { percent } from '@/lib/format'
import type { MatchDimension, MatchInfo } from '@/types'

export function scoreTone(score: number) {
  return score >= 0.75 ? 'text-success' : score >= 0.5 ? 'text-brand' : 'text-warning'
}

/** Circular compatibility indicator. */
export function MatchScore({ score, size = 52, label = true }: { score: number; size?: number; label?: boolean }) {
  const r = size / 2 - 4
  const c = 2 * Math.PI * r
  const color = score >= 0.75 ? '#0f8a4f' : score >= 0.5 ? '#0052dc' : '#b26a00'
  return (
    <div className="flex shrink-0 flex-col items-center" title="Compatibilidade calculada pelo sistema de matching">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Compatibilidade de ${percent(score)}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e8eeff" strokeWidth="4" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - score)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size * 0.27} fontWeight={700} fill={color}>
          {Math.round(score * 100)}%
        </text>
      </svg>
      {label && <span className="mt-0.5 text-[11px] font-medium text-muted">compatível</span>}
    </div>
  )
}

const STATUS_TEXT: Record<MatchDimension['status'], string> = {
  evaluated: '',
  insufficient: 'Informação insuficiente',
  not_applicable: 'Não se aplica a esta vaga',
}

function SkillDetails({ details }: { details: Record<string, unknown> }) {
  const matched = (details.matched as string[]) ?? []
  const partial = (details.partial as { skill: string; via: string }[]) ?? []
  const missingReq = (details.missing_required as string[]) ?? []
  const missingDes = (details.missing_desired as string[]) ?? []
  const row = (title: string, items: string[], cls: string) =>
    items.length > 0 && (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-muted">{title}:</span>
        {items.map((s) => <span key={s} className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', cls)}>{s}</span>)}
      </div>
    )
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      {row('Atende', matched, 'bg-success-50 text-success')}
      {row('Relacionadas', partial.map((p) => `${p.skill} (via ${p.via})`), 'bg-brand-50 text-brand')}
      {row('Faltam (essenciais)', missingReq, 'bg-warning-50 text-warning')}
      {row('Faltam (desejáveis)', missingDes, 'bg-canvas text-ink-soft')}
    </div>
  )
}

/** Per-dimension explanation of a compatibility score. */
export function MatchBreakdown({ match, audience = 'candidate' }: { match: MatchInfo; audience?: 'candidate' | 'company' }) {
  const dims = match.breakdown?.dimensions ?? []
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <MatchScore score={match.score} label={false} />
        <div className="text-sm">
          <p className="font-semibold text-ink">Compatibilidade de {percent(match.score)}</p>
          <p className="text-muted">
            Calculada com {percent(match.coverage)} dos critérios aplicáveis
            {match.coverage < 1 && (audience === 'candidate' ? ' — complete seu perfil para uma análise mais precisa.' : ' — o perfil não tem todas as informações.')}
          </p>
        </div>
      </div>
      <ul className="flex flex-col gap-2.5">
        {dims.map((d) => (
          <li key={d.key} className="rounded-[12px] border border-line bg-surface px-3.5 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-ink">
                {d.label} <span className="font-normal text-muted">· peso {Math.round(d.weight * 100)}%</span>
              </p>
              {d.status === 'evaluated' && d.score !== null ? (
                <span className={clsx('text-sm font-bold', scoreTone(d.score))}>{percent(d.score)}</span>
              ) : (
                <span className="text-xs font-medium text-subtle">{STATUS_TEXT[d.status]}</span>
              )}
            </div>
            {d.status === 'evaluated' && d.score !== null && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-brand-100">
                <div className={clsx('h-full rounded-full', d.score >= 0.75 ? 'bg-success' : d.score >= 0.4 ? 'bg-brand' : 'bg-warning')} style={{ width: `${d.score * 100}%` }} />
              </div>
            )}
            {d.explanation && <p className="mt-1.5 text-[13px] text-muted">{d.explanation}</p>}
            {d.key === 'skills' && d.status === 'evaluated' && <SkillDetails details={d.details} />}
          </li>
        ))}
      </ul>
      <p className="flex items-start gap-1.5 text-xs text-muted">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        Recomendação automática e explicável: não é uma avaliação da capacidade profissional nem uma decisão de contratação.
        Critérios sem informação não contam como incompatibilidade.
      </p>
    </div>
  )
}
