import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowRight, Bookmark, Briefcase, Clock, MapPin, Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import brush from '@/assets/landing/brush.png'
import heroPortrait from '@/assets/landing/hero-portrait.png'
import laptop from '@/assets/landing/laptop-illustration.png'
import matchingPortrait from '@/assets/landing/matching-portrait.png'
import amazon from '@/assets/landing/partner-amazon.png'
import apple from '@/assets/landing/partner-apple.png'
import google from '@/assets/landing/partner-google.png'
import ifood from '@/assets/landing/partner-ifood.png'
import meta from '@/assets/landing/partner-meta.png'
import microsoft from '@/assets/landing/partner-microsoft.png'
import santander from '@/assets/landing/partner-santander.png'
import { Avatar, Skeleton } from '@/components/ui'
import { api } from '@/lib/api'
import { location } from '@/lib/format'
import type { JobListItem } from '@/types'

/** Scales a fixed-size Figma "stage" to the available width. */
function useStageScale(designWidth: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setScale(Math.min(1, el.clientWidth / designWidth))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [designWidth])
  return { ref, scale }
}

/** A rotated, vertically flipped brush stroke positioned in Figma frame coordinates. */
function Brush({ box, inner, rotate, originX = 0, originY = 0 }: {
  box: [number, number, number, number]
  inner: [number, number]
  rotate: number
  originX?: number
  originY?: number
}) {
  const [x, y, w, h] = box
  const style: CSSProperties = { left: x - originX, top: y - originY, width: w, height: h }
  return (
    <div aria-hidden className="absolute flex items-center justify-center" style={style}>
      <img src={brush} alt="" className="max-w-none flex-none object-cover" style={{ width: inner[0], height: inner[1], transform: `rotate(${rotate}deg) scaleY(-1)` }} />
    </div>
  )
}

// -- Hero ------------------------------------------------------------------------------
function Hero() {
  // Art stage = Figma frame region x 700→1536, y 0→720 (scaled on smaller screens).
  const { ref, scale } = useStageScale(1536)
  const ox = 700
  return (
    <section ref={ref} className="relative mx-auto max-w-[1536px] overflow-visible">
      <div className="relative z-10 px-4 pb-10 pt-14 sm:px-8 lg:min-h-[643px] lg:px-[77px] lg:pt-[122px]">
        <h1 className="font-extrabold tracking-[-2px]">
          <span className="block text-[44px] leading-[1.08] text-ink sm:text-[64px] lg:text-[80px] lg:leading-[66px]">Encontre sua</span>
          <span className="block text-[44px] leading-[1.15] text-brand sm:text-[64px] lg:mt-0 lg:text-[79px] lg:leading-[96px]">próxima vaga.</span>
        </h1>
        <p className="mt-4 max-w-[650px] text-lg leading-[26px] text-muted sm:text-xl">
          Explore milhares de vagas nas melhores empresas<br className="hidden sm:block" /> e dê o próximo passo na sua carreira.
        </p>
      </div>
      {/* Decorative artwork: brush strokes + portrait (overlaps the header like in Figma) */}
      <div
        aria-hidden
        className="pointer-events-none absolute right-0 top-[-75px] z-40 hidden origin-top-right md:block"
        style={{ width: 836, height: 790, transform: `scale(${scale})` }}
      >
        <Brush box={[757.48, 117.08, 376.912, 456.526]} inner={[431.28, 172.512]} rotate={57.57} originX={ox} />
        <Brush box={[738.31, 361.78, 365.67, 418.61]} inner={[401, 160.4]} rotate={53.95} originX={ox} />
        <Brush box={[1081.56, 184.89, 183.233, 424.274]} inner={[418.144, 167.258]} rotate={92.21} originX={ox} />
        <Brush box={[902.92, 246.09, 464.453, 490.309]} inner={[483.189, 193.276]} rotate={-131.38} originX={ox} />
        <img src={heroPortrait} alt="" className="absolute max-w-none" style={{ left: 848 - ox, top: 35, width: 451, height: 676 }} />
      </div>
    </section>
  )
}

const PARTNERS = [
  { src: google, alt: 'Google', w: 92, h: 34 },
  { src: microsoft, alt: 'Microsoft', w: 110, h: 30 },
  { src: meta, alt: 'Meta', w: 103, h: 33 },
  { src: amazon, alt: 'Amazon', w: 87, h: 34 },
  { src: apple, alt: 'Apple', w: 30, h: 35 },
  { src: santander, alt: 'Santander', w: 135, h: 33 },
  { src: ifood, alt: 'iFood', w: 63, h: 39 },
]

function TrustedCompanies() {
  return (
    <section className="relative z-10 mx-auto max-w-[1536px] px-4 sm:px-8 lg:px-[78px]">
      <div className="flex flex-col gap-5 border-b border-[#e1e6f1] pb-6 lg:flex-row lg:items-center lg:gap-[25px] lg:pb-[22px]">
        <p className="shrink-0 text-base font-semibold text-ink-soft">A confiança de grandes empresas</p>
        <ul className="flex flex-wrap items-center gap-x-9 gap-y-4 lg:flex-nowrap lg:gap-x-[38px]">
          {PARTNERS.map((p) => (
            <li key={p.alt}><img src={p.src} alt={p.alt} width={p.w} height={p.h} loading="lazy" className="object-contain mix-blend-multiply" style={{ width: p.w, height: p.h }} /></li>
          ))}
          <li className="flex items-center gap-[30px]">
            <span aria-hidden className="hidden h-[35px] w-px bg-line-strong lg:block" />
            <span className="whitespace-nowrap text-[15px] text-muted">e muito mais...</span>
          </li>
        </ul>
      </div>
    </section>
  )
}

// -- Featured jobs (real data from PostgreSQL) -------------------------------------------
function FeaturedJobRow({ job }: { job: JobListItem }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const target = `/vagas?vaga=${job.id}`
  const go = () => navigate(user ? target : `/entrar?next=${encodeURIComponent(target)}`)
  const details = [
    { icon: MapPin, text: job.work_arrangement === 'REMOTO' ? location(job.city, job.state) || 'Brasil' : location(job.city, job.state) },
    { icon: Briefcase, text: job.labels.employment_type },
    { icon: Clock, text: job.labels.work_arrangement },
  ].filter((d) => d.text)
  return (
    <article className="flex flex-col gap-4 rounded-[17px] border border-[#dee4f1] bg-white px-5 py-4 sm:flex-row sm:items-center sm:gap-0 sm:py-3 sm:pl-10 sm:pr-7">
      <div className="flex min-w-0 flex-1 items-center gap-5 sm:gap-[50px]">
        <Avatar src={job.company.logo_url} name={job.company.name} size={62} square className="border-0" />
        <div className="min-w-0">
          <Link to={target} className="block truncate text-lg font-bold text-ink hover:text-brand sm:text-xl">{job.title}</Link>
          <p className="mt-0.5 flex items-center gap-1.5 text-base text-muted">
            {job.company.name}
            {job.company.is_verified && <VerifiedDot />}
          </p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            {details.map((d, i) => (
              <span key={i} className="flex items-center gap-1.5">
                {i > 0 && <span aria-hidden className="mr-1 text-subtle">·</span>}
                <d.icon className="size-[15px]" strokeWidth={2} /> {d.text}
              </span>
            ))}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-10 sm:gap-[40px]">
        <button type="button" onClick={go} aria-label={`Salvar a vaga ${job.title}`} className="text-muted hover:text-brand">
          <Bookmark className="size-6" strokeWidth={2} />
        </button>
        <button type="button" onClick={go} className="h-[41px] rounded-[24px] bg-brand px-[14px] text-[15px] font-semibold text-white hover:bg-brand-hover">
          Candidate-se
        </button>
      </div>
    </article>
  )
}

function VerifiedDot() {
  return (
    <svg viewBox="0 0 14 14" className="size-[14px]" aria-label="Empresa verificada" role="img">
      <circle cx="7" cy="7" r="7" fill="#0052dc" />
      <path d="M4 7.2l2 2 4-4.2" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function FeaturedJobs() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['jobs', 'featured'],
    queryFn: () => api.get<JobListItem[]>('/jobs/featured/'),
    staleTime: 60_000,
  })
  return (
    <section className="mx-auto grid max-w-[1536px] grid-cols-1 gap-8 px-4 pt-11 sm:px-8 lg:grid-cols-[minmax(0,1fr)_341px] lg:gap-[33px] lg:pl-[66px] lg:pr-[91px]">
      <div className="min-w-0">
        <div className="mb-[15px] flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <h2 className="text-[28px] font-bold text-ink lg:text-[32px]">Vagas em destaque</h2>
          <Link to="/vagas" className="flex items-center gap-1 whitespace-nowrap text-base font-medium text-brand underline underline-offset-2">
            Ver todas as vagas <ArrowRight className="size-5" />
          </Link>
        </div>
        <div className="flex flex-col gap-[7px]">
          {isPending && Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[90px] rounded-[17px]" />)}
          {isError && <p className="rounded-[17px] border border-line bg-white p-6 text-muted">Não foi possível carregar as vagas agora.</p>}
          {data?.length === 0 && (
            <p className="rounded-[17px] border border-line bg-white p-6 text-muted">Ainda não há vagas publicadas. Volte em breve!</p>
          )}
          {data?.map((job) => <FeaturedJobRow key={job.id} job={job} />)}
        </div>
      </div>
      <aside className="relative flex min-h-[380px] flex-col overflow-hidden rounded-[18px] bg-[#e8eeff] lg:h-[439px] lg:min-h-0">
        <h2 className="px-[33px] pt-[25px] text-[27px] font-bold leading-tight text-ink">Construa seu futuro<br />com a Appliety</h2>
        <Link to="/cadastro" className="relative z-10 mx-[33px] mt-auto mb-0 flex h-12 w-[212px] items-center justify-between rounded-[25px] bg-brand pl-5 pr-[18px] text-[15px] font-semibold text-white hover:bg-brand-hover lg:mt-[105px]">
          Crie sua conta <ArrowRight className="size-5" />
        </Link>
        <img src={laptop} alt="" loading="lazy" className="mt-auto w-full object-cover object-top" style={{ height: 195 }} />
      </aside>
    </section>
  )
}

// -- Matching section ---------------------------------------------------------------------
function SmartMatching() {
  const { user } = useAuth()
  const { ref, scale } = useStageScale(1536)
  return (
    <section id="matching" className="scroll-mt-20 pt-20 lg:pt-[160px]">
      <div className="mx-auto max-w-[1536px] px-4 sm:px-8 lg:px-[88px]">
        <p className="eyebrow">Conexões com mais sentido</p>
        <h2 className="mt-5 text-center text-[34px] font-extrabold leading-tight tracking-[-2px] text-ink-2 lg:text-[48px] lg:leading-[62px]">
          Sistema de Recrutamento <span className="text-brand">Inteligente</span>
        </h2>
      </div>
      <div ref={ref} className="relative mx-auto mt-10 grid max-w-[1536px] gap-10 px-4 sm:px-8 lg:mt-14 lg:min-h-[560px] lg:grid-cols-[minmax(0,1fr)_580px] lg:gap-0 lg:pl-0 lg:pr-[156px]">
        <div className="relative hidden h-[560px] md:block" aria-hidden>
          <div className="absolute top-0 origin-top-left" style={{ left: 72 * scale, width: 735, height: 560, transform: `scale(${Math.max(scale, 0.7)})` }}>
            {/* Figma "Candidata e identidade visual" — coordinates relative to (65, 155) of the section frame */}
            <Brush box={[0, 188, 352, 140.8]} inner={[352, 140.8]} rotate={180} />
            <Brush box={[0.8, 144.8, 320.988, 367.452]} inner={[352, 140.8]} rotate={53.95} />
            <Brush box={[315.2, 173.6, 272.441, 378.8]} inner={[352, 140.8]} rotate={114.14} />
            <Brush box={[197.6, 161.6, 364.19, 174.892]} inner={[352, 140.8]} rotate={174.33} />
            <Brush box={[213.6, 144.8, 354.137, 146.23]} inner={[352, 140.8]} rotate={0.89} />
            <Brush box={[43.2, 75.2, 365.825, 324.346]} inner={[352, 140.8]} rotate={37.02} />
            <img src={matchingPortrait} alt="" loading="lazy" className="absolute max-w-none" style={{ left: 74.4, top: 0, width: 773.6, height: 516, transform: 'rotate(180deg) scaleY(-1)' }} />
            <div className="absolute rounded-[18px] border border-[#dee6f5] bg-white px-[21px] py-[19px]" style={{ left: 349, top: 381, width: 291 }}>
              <p className="text-base font-semibold leading-[22px] text-brand">Habilidades + oportunidades</p>
              <p className="mt-[9px] text-[15px] leading-[21px] text-muted">Conexões que fazem sentido.</p>
            </div>
          </div>
        </div>
        <div className="lg:pt-[6px]">
          <h3 className="text-[28px] font-bold leading-[1.4] text-ink lg:text-[35px] lg:leading-[49px]">O encontro certo começa<br />pelo que combina com você.</h3>
          <p className="mt-5 text-lg leading-[30px] text-muted lg:text-xl">
            Algoritmo baseado em um sistema de matching para que empresas e candidatos consigam se relacionar de forma mais efetiva e proveitosa.
          </p>
          <p className="mt-[30px] text-lg leading-[30px] text-muted lg:text-xl">Facilitando o encontro de empresas e candidatos compatíveis entre si</p>
          <ul className="mt-6 flex flex-wrap gap-3">
            {['Habilidades', 'Objetivos', 'Compatibilidade'].map((t) => (
              <li key={t} className="rounded-[18px] bg-[#eff4ff] px-[14px] py-[7px] text-sm font-medium leading-5 text-brand">{t}</li>
            ))}
          </ul>
          <Link to={user ? '/vagas' : '/cadastro'} className="mt-[30px] inline-flex h-[52px] items-center gap-6 rounded-[26px] bg-brand pl-[23px] pr-5 text-base font-semibold text-white hover:bg-brand-hover">
            Encontre seu match <span aria-hidden className="text-[23px] font-normal">→</span>
          </Link>
          <p className="mt-[17px] text-[15px] leading-[21px] text-muted">Mais afinidade para dar o próximo passo.</p>
        </div>
      </div>
    </section>
  )
}

// -- How it works ---------------------------------------------------------------------------
const STEPS = [
  { n: '01', title: 'Mostre seu potencial', text: 'Crie seu perfil, conte sua trajetória e adicione suas habilidades e objetivos.', foot: 'Seu perfil é o ponto de partida.' },
  { n: '02', title: 'Descubra conexões', text: 'Explore vagas e encontre empresas que combinam com o que você busca.', foot: 'Menos busca sem direção.' },
  { n: '03', title: 'Dê o próximo passo', text: 'Candidate-se às oportunidades e acompanhe sua jornada em um só lugar.', foot: 'Mais foco no seu futuro.' },
]

function HowItWorks() {
  return (
    <section id="como-funciona" className="mt-10 scroll-mt-20 bg-[#f1f5ff] py-12 lg:py-[46px]">
      <div className="mx-auto max-w-[1536px] px-4 sm:px-8 lg:px-[88px]">
        <p className="eyebrow text-center">Simples do início ao match</p>
        <h2 className="mt-3 text-center text-[32px] font-bold leading-tight text-ink lg:text-[42px] lg:leading-[59px]">Do seu perfil ao próximo passo.</h2>
        <p className="mt-2 text-center text-lg leading-[25px] text-muted">Uma jornada mais clara para encontrar oportunidades com a sua cara.</p>
        <div className="mt-11 grid gap-[33px] md:grid-cols-3">
          {STEPS.map((s) => (
            <article key={s.n} className="flex min-h-[250px] flex-col rounded-[20px] border border-[#dee6f5] bg-white p-[23px]">
              <span className="flex h-10 w-12 items-center justify-center rounded-[12px] bg-brand-150 text-lg font-bold text-brand">{s.n}</span>
              <h3 className="mt-5 text-2xl font-bold leading-[34px] text-ink">{s.title}</h3>
              <p className="mt-2.5 text-lg leading-[25px] text-muted">{s.text}</p>
              <p className="mt-auto pt-6 text-sm font-medium leading-5 text-brand">{s.foot}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

// -- FAQ ----------------------------------------------------------------------------------
const FAQ = [
  { q: 'O que é o matching da Appliety?', a: 'É o sistema que aproxima candidatos e empresas pela compatibilidade entre os perfis, facilitando conexões mais relevantes e proveitosas para os dois lados.' },
  { q: 'Como posso destacar minhas habilidades?', a: 'Complete seu perfil com habilidades, experiências descritas com suas responsabilidades, formação e preferências de trabalho. Quanto mais completo, mais precisa fica a compatibilidade — e cada recomendação mostra o que contou a seu favor.' },
  { q: 'Como encontro vagas para o meu perfil?', a: 'Ao entrar, você recebe automaticamente vagas recomendadas, ordenadas pela compatibilidade com o seu perfil. Também é possível buscar por palavra-chave e filtrar por local, modelo de trabalho, senioridade, área e tipo de contratação.' },
  { q: 'Posso buscar oportunidades remotas?', a: 'Sim. Use o filtro de modelo de trabalho para ver vagas remotas, híbridas ou presenciais, e informe sua preferência no perfil para que ela seja considerada nas recomendações.' },
  { q: 'Como a Appliety ajuda minha empresa?', a: 'Sua empresa publica vagas, recebe candidaturas organizadas por etapa e vê, para cada vaga, os candidatos mais compatíveis com a explicação de cada critério. A decisão final é sempre da sua equipe.' },
]

function Faq() {
  const [open, setOpen] = useState(0)
  return (
    <section id="faq" className="mx-auto max-w-[1536px] scroll-mt-20 px-4 py-20 sm:px-8 lg:px-[95px] lg:pb-[120px] lg:pt-[106px]">
      <div className="grid gap-10 lg:grid-cols-[440px_1fr] lg:gap-[86px]">
        <div>
          <p className="eyebrow">Tire suas dúvidas</p>
          <h2 className="mt-4 text-[36px] font-bold leading-tight text-ink lg:text-[42px] lg:leading-[59px]">Perguntas<br className="hidden lg:block" /> Frequentes</h2>
          <p className="mt-5 max-w-[410px] text-lg leading-[25px] text-muted">Saiba mais sobre a experiência<br className="hidden lg:block" /> de encontrar seu próximo match.</p>
          <p className="mt-14 text-lg font-semibold text-ink">Ainda tem dúvidas?</p>
          <Link to="/sobre#contato" className="mt-3 inline-block text-[17px] font-semibold text-brand hover:underline">Fale com a gente →</Link>
        </div>
        <div className="flex flex-col gap-[14px]">
          {FAQ.map((item, i) => {
            const isOpen = open === i
            return (
              <div key={item.q} className={clsx('rounded-[16px] border border-[#dee6f5] transition-colors', isOpen ? 'bg-[#f0f5ff]' : 'bg-white')}>
                <h3>
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? -1 : i)}
                    className="flex w-full items-center justify-between gap-6 px-6 py-[21px] text-left text-[19px] font-semibold leading-[27px] text-ink">
                    {item.q}
                    {isOpen ? <Minus className="size-5 shrink-0 text-brand" /> : <Plus className="size-5 shrink-0 text-brand" />}
                  </button>
                </h3>
                {isOpen && <p className="-mt-1 px-6 pb-6 text-[17px] leading-6 text-muted">{item.a}</p>}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

export default function LandingPage() {
  return (
    <div className="bg-[#fdfeff]">
      <Hero />
      <TrustedCompanies />
      <FeaturedJobs />
      <SmartMatching />
      <HowItWorks />
      <Faq />
    </div>
  )
}
