import { useSyncExternalStore } from 'react'

/** Colour theme preference. "system" follows the operating system setting; light is the default. */
export type ThemePreference = 'light' | 'dark' | 'system'

const STORAGE_KEY = 'appliety-theme'
const listeners = new Set<() => void>()
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null

function readPreference(): ThemePreference {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)
    return value === 'dark' || value === 'system' ? value : 'light'
  } catch {
    return 'light' // storage can be unavailable (private mode, blocked site data)
  }
}

let preference: ThemePreference = typeof window !== 'undefined' ? readPreference() : 'light'

export function resolveTheme(pref: ThemePreference = preference): 'light' | 'dark' {
  return pref === 'system' ? (media?.matches ? 'dark' : 'light') : pref
}

function apply() {
  const dark = resolveTheme() === 'dark'
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
  listeners.forEach((l) => l())
}

export function setThemePreference(next: ThemePreference) {
  preference = next
  try {
    if (next === 'light') window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, next)
  } catch { /* the choice still applies to this visit */ }
  apply()
}

/** Call once at start-up: applies the saved theme and follows OS changes while on "system". */
export function initTheme() {
  apply()
  media?.addEventListener?.('change', () => { if (preference === 'system') apply() })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTheme() {
  const pref = useSyncExternalStore(subscribe, () => preference, () => 'light' as ThemePreference)
  const resolved = useSyncExternalStore(subscribe, () => resolveTheme(), () => 'light' as const)
  return { preference: pref, resolved, setPreference: setThemePreference }
}
