import { describe, expect, test } from 'bun:test'
import { parseRemote, refHref, tokenizePlain } from '../../hooks/render'

const gitlab = parseRemote('git@gitlab.com:optisigns/kaze/app.git')!
const github = parseRemote('https://github.com/dennis-nguyen0909/lumen.git')!

const links = (text: string, refs = gitlab) => tokenizePlain(text, refs).filter(p => p.href).map(p => [p.t, p.href])

describe('parseRemote', () => {
  test('scp, ssh and https forms', () => {
    expect(gitlab).toEqual({ origin: 'https://gitlab.com', base: 'https://gitlab.com/optisigns/kaze/app', kind: 'gitlab' })
    expect(parseRemote('ssh://git@gitlab.example.com:2222/team/proj.git')?.base).toBe('https://gitlab.example.com/team/proj')
    expect(parseRemote('https://gitlab.example.com:8443/team/proj')?.base).toBe('https://gitlab.example.com:8443/team/proj')
    expect(github).toEqual({ origin: 'https://github.com', base: 'https://github.com/dennis-nguyen0909/lumen', kind: 'github' })
  })

  test('drops credentials', () => {
    const r = parseRemote('https://oauth2:glpat-SECRET@gitlab.com/team/proj.git\n')
    expect(r?.base).toBe('https://gitlab.com/team/proj')
    expect(JSON.stringify(r)).not.toContain('SECRET')
  })

  test('rejects what is not a repo remote', () => {
    for (const bad of ['', '/local/path/repo', 'gitlab.com', 'https://gitlab.com/onlyone', 'git@host:../x/y']) expect(parseRemote(bad)).toBeNull()
  })
})

describe('refHref', () => {
  test('gitlab merge requests and issues', () => {
    expect(refHref('!159', gitlab)).toBe('https://gitlab.com/optisigns/kaze/app/-/merge_requests/159')
    expect(refHref('#11', gitlab)).toBe('https://gitlab.com/optisigns/kaze/app/-/issues/11')
    expect(refHref('other/proj!3', gitlab)).toBe('https://gitlab.com/other/proj/-/merge_requests/3')
  })

  test('github issues, no bang refs', () => {
    expect(refHref('#11', github)).toBe('https://github.com/dennis-nguyen0909/lumen/issues/11')
    expect(refHref('!159', github)).toBeNull()
  })
})

describe('tokenizePlain with refs', () => {
  test('links bare and qualified refs', () => {
    expect(links('merge !159 into develop, ticket #11.')).toEqual([
      ['!159', 'https://gitlab.com/optisigns/kaze/app/-/merge_requests/159'],
      ['#11', 'https://gitlab.com/optisigns/kaze/app/-/issues/11'],
    ])
    expect(links('see team/proj#12 (x)')).toEqual([['team/proj#12', 'https://gitlab.com/team/proj/-/issues/12']])
  })

  test('leaves look-alikes alone', () => {
    for (const text of ['abc#12', 'foo!3', '#12abc', 'src/a.ts#12', 'x/#12', 'wow!!', '#', 'note 4173302624']) expect(links(text)).toEqual([])
  })

  test('text is preserved and digits fall back to numbers', () => {
    const pieces = tokenizePlain('abc#12 and !7', gitlab)
    expect(pieces.map(p => p.t).join('')).toBe('abc#12 and !7')
    expect(pieces.find(p => p.t === '12')?.kind).toBe('number')
  })

  test('without refs nothing changes', () => {
    expect(tokenizePlain('merge !159, ticket #11')).toEqual(tokenizePlain('merge !159, ticket #11', undefined))
    expect(tokenizePlain('merge !159').some(p => p.href)).toBe(false)
  })
})
