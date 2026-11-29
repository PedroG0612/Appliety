let afterAuthTarget: string | null = null

/** Where a page that just created a session (e.g. sign-up) wants the user to land. */
export function setAfterAuth(path: string | null) {
  afterAuthTarget = path
}

export function getAfterAuth(): string | null {
  return afterAuthTarget
}
