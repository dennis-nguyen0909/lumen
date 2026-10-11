import { expect, test } from 'bun:test'
import { dangerOf, isReadOnlyCommand as ro } from '../../hooks/dev/shell'
test('hardening', () => {
  for (const c of ["git -c core.pager=x log", "git log --ext-diff", "git diff --textconv", "rg --pre ./x foo", "sed 's/a/b/e' f", "sed -n '1e touch x' f", "sed 's/a/b/w out' f", "less f", "man ls", "sort --compress-program=x f", "xxd -r a", "tree -o out", "git --exec-path=/x status", "GIT_PAGER=evil git log", "LD_PRELOAD=x.so ls", "env FOO=1 cat f", "git grep -Ovim foo", "sed -e '1e id' f", "sed --expression='s/a/b/e' f", "sed -f script.sed f", "awk -f prog.awk f", "xxd in out"]) expect([c, ro(c)]).toEqual([c, false])
  for (const c of ["git log --oneline", "rg foo src", "sed -n '1,5p' f", "sort f", "xxd f", "tree src", "git status", "cat f | grep x"]) expect([c, ro(c)]).toEqual([c, true])
})

test('process substitution is scanned like $(...)', () => {
  expect(ro('cat <(rm -rf ~)')).toBe(false)
  expect(ro('diff <(ls a) <(ls b)')).toBe(true)
  expect(dangerOf('cat <(rm -rf ~)').some(d => d.level === 'high')).toBe(true)
})
