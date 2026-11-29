import type { ReactNode } from 'react'

export function InfoShell({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <div className="bg-[#fdfeff]">
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-8 sm:py-20">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-3 text-[36px] font-bold leading-tight text-ink sm:text-[42px]">{title}</h1>
        <div className="mt-8 flex flex-col gap-5 text-[17px] leading-7 text-muted [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-ink">
          {children}
        </div>
      </div>
    </div>
  )
}
