import clsx from 'clsx'
import { Link } from 'react-router-dom'
import { homePathFor, useAuth } from '@/auth/AuthContext'
import logoMark from '@/assets/brand/logo-mark.png'

/** Original Appliety logo (mark + Poppins wordmark). Goes to the feed when logged in. */
export function Logo({ size = 'md', light = false, className }: { size?: 'sm' | 'md' | 'lg'; light?: boolean; className?: string }) {
  const { user } = useAuth()
  const dims = { sm: { mark: 36, text: 'text-[26px]' }, md: { mark: 48, text: 'text-[32px]' }, lg: { mark: 60, text: 'text-[39px]' } }[size]
  return (
    <Link to={homePathFor(user)} className={clsx('flex items-center gap-3', className)} aria-label="Appliety — página inicial">
      <img src={logoMark} alt="" width={dims.mark} height={dims.mark} className="rounded-[4px]" style={{ width: dims.mark, height: dims.mark * (58 / 60) }} />
      <span className={clsx('wordmark leading-none', dims.text, light ? 'text-white' : 'text-brand')}>appliety</span>
    </Link>
  )
}
