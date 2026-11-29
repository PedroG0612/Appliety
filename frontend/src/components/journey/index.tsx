import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { Skeleton } from '@/components/ui'
import { focusApplication, lastNote, STATUS_PILL } from '@/lib/applications'
import { useMyCandidateProfile } from '@/lib/hooks'
import { CARD, CONTAINER, EYEBROW, PILL_LINK, PRIMARY_BTN } from '@/lib/ui-tokens'
import type { CandidateApplication } from '@/types'

/** Page title block used under the header: eyebrow, title, subtitle and an optional action. */
export function PageHero({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: ReactNode }) {
  return (
    <div className={`${CONTAINER} pt-[30px]`}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase leading-[17px] text-brand">{eyebrow}</p>
          <h1 className="mt-[8px] text-[28px] font-extrabold leading-[1.3] text-ink sm:text-[36px] sm:leading-[48px]">{title}</h1>
          <p className="mt-[4px] text-[15px] leading-[22px] text-muted">{subtitle}</p>
        </div>
        {action}
      </div>
    </div>
  )
}

/** Profile completeness card ("Seu perfil, seu potencial." / "Um perfil que abre portas."). */
export function ProfileProgressCard({ title = 'Seu perfil, seu potencial.', compact = false }: { title?: string; compact?: boolean }) {
  const { user } = useAuth()
  const profile = useMyCandidateProfile()
  if (!profile.data) return <Skeleton className="h-[200px] rounded-[18px]" />
  const { percent, missing } = profile.data.completeness
  const next = missing[0]?.toLowerCase()
  if (compact) {
    return (
      <section className={`${CARD} p-[22px]`}>
        <h2 className="text-[16px] font-bold leading-[24px] text-ink">{title}</h2>
        <p className="mt-[8px] text-[13px] leading-[19px] text-muted">
          Seu perfil está {percent}% completo.{next ? ` Adicione ${next} e mostre ainda mais do seu potencial.` : ' Mantenha-o sempre atualizado.'}
        </p>
        <Link to={`/perfil/${user?.profile_id}`} className="mt-[12px] inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
          {next ? 'Completar meu perfil →' : 'Ver meu perfil →'}
        </Link>
      </section>
    )
  }
  return (
    <section className={`${CARD} p-[22px]`}>
      <h2 className="text-[18px] font-bold leading-[26px] text-ink">{title}</h2>
      <p className="mt-[8px] text-[14px] leading-[20px] text-muted">Um perfil completo ajuda você a chegar mais longe nos processos seletivos.</p>
      <div className="mt-[18px] flex items-center justify-between">
        <span className="text-[13px] font-medium text-ink">Perfil preenchido</span>
        <span className="text-[15px] font-bold text-brand">{percent}%</span>
      </div>
      <div className="mt-[8px] h-[6px] overflow-hidden rounded-full bg-[#e8eeff]" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Perfil preenchido">
        <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-[12px] text-[13px] text-brand">{next ? `Próximo passo: adicione ${next}.` : 'Seu perfil está completo. Mantenha-o atualizado!'}</p>
      <Link to={`/perfil/${user?.profile_id}`} className={`${PILL_LINK} mt-[14px] w-full`}>{next ? 'Completar meu perfil' : 'Ver meu perfil'}</Link>
    </section>
  )
}

/**
 * "Seu próximo passo" card: highlights an interview if there is one, otherwise the most advanced
 * active application. Shows the company's latest note instead of an invented date.
 */
export function NextStepCard({ apps, onOpen, compactTitle }: { apps: CandidateApplication[]; onOpen?: (id: number) => void; compactTitle?: boolean }) {
  const focus = focusApplication(apps)
  const interview = focus?.status === 'ENTREVISTA'
  const note = focus ? lastNote(focus) : ''
  const title = !focus ? 'Sua próxima oportunidade te espera.' : interview ? (compactTitle ? 'Vamos conversar?' : 'Uma nova conversa te espera.') : 'Seu processo está em andamento.'
  const cta = interview ? 'Ver detalhes da entrevista' : 'Ver detalhes da candidatura'
  return (
    <section className={`${CARD} p-[22px]`}>
      <p className={EYEBROW}>Seu próximo passo</p>
      <h2 className="mt-[8px] text-[20px] font-bold leading-[27px] text-ink">{title}</h2>
      {focus ? (
        <>
          {(interview || note) && (
            <div className="mt-[14px] rounded-[12px] bg-[#eff4ff] px-[14px] py-[12px]">
              <p className={EYEBROW}>{interview ? 'Entrevista' : 'Recado da empresa'}</p>
              <p className="mt-[4px] text-[14px] font-semibold leading-[20px] text-ink">{note || 'A empresa vai combinar data e horário com você pelas mensagens.'}</p>
            </div>
          )}
          <p className="mt-[14px] text-[15px] font-semibold text-ink">{focus.job.title}</p>
          <p className="text-[13px] text-muted">{focus.job.company.name} · {STATUS_PILL[focus.status].label}</p>
          {onOpen ? (
            <button type="button" onClick={() => onOpen(focus.id)} className={`${PRIMARY_BTN} mt-[16px] w-full`}>{cta}</button>
          ) : (
            <Link to={`/candidaturas?id=${focus.id}`} className={`${PRIMARY_BTN} mt-[16px] w-full`}>{cta}</Link>
          )}
        </>
      ) : (
        <>
          <p className="mt-[10px] text-[14px] leading-[20px] text-muted">Candidate-se a vagas compatíveis com você e acompanhe cada etapa por aqui.</p>
          <Link to="/vagas" className={`${PRIMARY_BTN} mt-[16px] w-full`}>Explorar vagas</Link>
        </>
      )}
    </section>
  )
}

/** Soft blue tip card ("Sua história faz a diferença.", "Converse com segurança." …). */
export function TipCard({ eyebrow, title, children, action }: { eyebrow?: string; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-[18px] bg-[#eff4ff] p-[22px]">
      {eyebrow && <p className={EYEBROW}>{eyebrow}</p>}
      <h2 className={`${eyebrow ? 'mt-[8px] ' : ''}text-[17px] font-bold leading-[25px] text-ink`}>{title}</h2>
      <div className="mt-[8px] text-[13px] leading-[19px] text-muted">{children}</div>
      {action && <div className="mt-[12px]">{action}</div>}
    </section>
  )
}
