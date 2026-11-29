const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })
const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
const monthFmt = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return ''
  const diff = (new Date(iso).getTime() - Date.now()) / 1000
  const abs = Math.abs(diff)
  if (abs < 60) return 'agora mesmo'
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour')
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day')
  return dateFmt.format(new Date(iso))
}

export const formatDate = (iso: string | null | undefined) => (iso ? dateFmt.format(new Date(iso)) : '')
export const formatMonth = (iso: string | null | undefined) =>
  iso ? monthFmt.format(new Date(`${iso.slice(0, 10)}T12:00:00`)) : ''
export const formatTime = (iso: string) => timeFmt.format(new Date(iso))

export function formatChatTime(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const today = new Date()
  return d.toDateString() === today.toDateString() ? timeFmt.format(d) : dateFmt.format(d)
}

export function formatSalary(min: number | null, max: number | null): string {
  if (min && max) return `${money.format(min)} – ${money.format(max)}`
  if (max) return `até ${money.format(max)}`
  if (min) return `a partir de ${money.format(min)}`
  return ''
}

export const location = (city?: string, state?: string) => [city, state].filter(Boolean).join(', ')

export const percent = (score: number | null | undefined) => `${Math.round((score ?? 0) * 100)}%`

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
}

export function maskCnpj(value: string): string {
  const d = value.replace(/\D/g, '').slice(0, 14)
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
}

export function isValidCnpj(value: string): boolean {
  const c = value.replace(/\D/g, '')
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false
  const calc = (base: string, weights: number[]) => {
    const sum = base.split('').reduce((acc, n, i) => acc + Number(n) * weights[i], 0)
    const rest = sum % 11
    return rest < 2 ? 0 : 11 - rest
  }
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const d1 = calc(c.slice(0, 12), w1)
  const d2 = calc(c.slice(0, 12) + d1, [6, ...w1])
  return c.endsWith(`${d1}${d2}`)
}

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
