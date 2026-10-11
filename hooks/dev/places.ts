export type Places = { root: string; home: string }

export type PlacesLike = { root?: string; cwd?: string; home?: string }

export const placesOf = (p: PlacesLike): Places => ({ root: p.root ?? p.cwd ?? '', home: p.home ?? '' })

export const homeFrom = (env: { HOME?: string; USERPROFILE?: string }): string => env.HOME || env.USERPROFILE || ''

const slashes = (path: string): string => {
  const flat = path.replace(/\\/g, '/').replace(/\/{2,}/g, '/')
  return flat.length > 1 ? flat.replace(/\/+$/, '') : flat
}

const isDrive = (path: string): boolean => /^[a-z]:(\/|$)/i.test(path)

const fold = (path: string): string => (isDrive(path) ? path.toLowerCase() : path)

const below = (path: string, base: string): string | null => {
  if (base === '') return null
  const p = fold(path)
  const b = fold(base)
  if (p === b) return ''
  const prefix = b.endsWith('/') ? b : `${b}/`
  return p.startsWith(prefix) ? path.slice(prefix.length) : null
}

const SEGMENT_LIMIT = 6

export const compactPath = (path: string): string => {
  if (!(path.startsWith('/') || path.startsWith('~/') || isDrive(path))) return path
  const parts = path.split('/')
  if (parts.length <= SEGMENT_LIMIT) return path
  return [...parts.slice(0, 3), '…', ...parts.slice(-2)].join('/')
}

export const shortPath = (path: string, places: Places): string => {
  const flat = slashes(path)
  const rel = below(flat, slashes(places.root))
  if (rel !== null) return rel === '' ? '.' : compactPath(rel)
  const home = below(flat, slashes(places.home))
  if (home !== null) return compactPath(home === '' ? '~' : `~/${home}`)
  return compactPath(flat)
}

const ABS_IN_TEXT = /(^|[\s'"=(])((?:\/|[A-Za-z]:[\\/])[^\s'"`;|&<>()]+)/g

export const shortenPaths = (text: string, places: Places): string =>
  text.replace(ABS_IN_TEXT, (_m, lead: string, path: string) => `${lead}${shortPath(path, places)}`)
