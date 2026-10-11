import { describe, expect, test } from 'bun:test'
import {
  contextAlerts,
  dangerOf,
  errorHeadline,
  isReadOnlyCommand,
  jsonTree,
  parseBranchStatus,
  parseHttpResponse,
  parseNumstat,
  parseStackTrace,
  parseTestOutput,
  resetCountdown,
  splitShell,
  stripAnsi,
  summarizeTurn,
} from '../../hooks/dev'

const E = String.fromCharCode(27)
const c = (code: string, s: string): string => `${E}[${code}m${s}${E}[0m`

describe('testResults', () => {
  test('vitest with ANSI', () => {
    const out = [
      ` ${c('31;1', 'FAIL')}  src/math.test.ts > add > handles negatives`,
      `${c('31;1', 'AssertionError')}: expected 1 to be 2`,
      ` ${c('36', '❯')} src/math.test.ts:12:20`,
      '',
      ` ${c('2', 'Test Files')}  1 failed | 2 passed (3)`,
      `      ${c('2', 'Tests')}  1 failed | ${c('32', '9 passed')} | 1 skipped (11)`,
      `   ${c('2', 'Duration')}  1.23s (transform 20ms)`,
    ].join('\n')
    const r = parseTestOutput(out)!
    expect(r.runner).toBe('vitest')
    expect([r.passed, r.failed, r.skipped, r.durationMs]).toEqual([9, 1, 1, 1230])
    expect(r.failures[0]!.name).toBe('add > handles negatives')
    expect(r.failures[0]!.file).toBe('src/math.test.ts')
    expect(r.failures[0]!.line).toBe(12)
    expect(r.failures[0]!.message).toContain('expected 1 to be 2')
  })

  test('jest', () => {
    const out = [
      `${c('41;1', ' FAIL ')} src/cart.test.ts`,
      '  ● Cart › totals › applies discount',
      '',
      '    expect(received).toBe(expected)',
      '',
      '    at Object.<anonymous> (src/cart.test.ts:30:22)',
      '',
      'Test Suites: 1 failed, 1 passed, 2 total',
      'Tests:       1 failed, 1 skipped, 5 passed, 7 total',
      'Time:        2.5 s',
    ].join('\n')
    const r = parseTestOutput(out)!
    expect(r.runner).toBe('jest')
    expect([r.passed, r.failed, r.skipped, r.durationMs]).toEqual([5, 1, 1, 2500])
    expect(r.failures[0]).toEqual({ name: 'Cart › totals › applies discount', file: 'src/cart.test.ts', line: 30, message: 'expect(received).toBe(expected)' })
  })

  test('bun test', () => {
    const out = [
      'bun test v1.2.17',
      '',
      'tests/a.test.ts:',
      '1 | import { test, expect } from "bun:test"',
      '2 | test("adds", () => { expect(1 + 1).toBe(3) })',
      'error: expect(received).toBe(expected)',
      '      at <anonymous> (/repo/tests/a.test.ts:2:35)',
      `${c('31', '(fail)')} adds [0.45ms]`,
      '(pass) subtracts [0.10ms]',
      '',
      ' 1 pass',
      ' 1 fail',
      ' 2 expect() calls',
      'Ran 2 tests across 1 files. [18.00ms]',
    ].join('\n')
    const r = parseTestOutput(out)!
    expect(r.runner).toBe('bun')
    expect([r.passed, r.failed, r.durationMs]).toEqual([1, 1, 18])
    expect(r.failures[0]!.name).toBe('adds')
    expect(r.failures[0]!.line).toBe(2)
  })

  test('pytest', () => {
    const out = [
      '============================= test session starts ==============================',
      '________________________ test_login_fails ________________________',
      'tests/test_auth.py:14: AssertionError',
      '=========================== short test summary info ============================',
      'FAILED tests/test_auth.py::test_login_fails - AssertionError: assert 401 == 200',
      `${c('31', '========================= 1 failed, 4 passed, 2 skipped in 0.52s =========================')}`,
    ].join('\n')
    const r = parseTestOutput(out)!
    expect(r.runner).toBe('pytest')
    expect([r.passed, r.failed, r.skipped, r.durationMs]).toEqual([4, 1, 2, 520])
    expect(r.failures[0]).toEqual({ name: 'test_login_fails', file: 'tests/test_auth.py', line: 14, message: 'AssertionError: assert 401 == 200' })
  })

  test('pytest quiet', () => {
    const r = parseTestOutput('...\n3 passed in 0.03s\n')!
    expect([r.runner, r.passed, r.failed]).toEqual(['pytest', 3, 0])
  })

  test('go test -v', () => {
    const out = [
      '=== RUN   TestAdd',
      '--- PASS: TestAdd (0.00s)',
      '=== RUN   TestDiv',
      '    calc_test.go:22: expected 2, got 3',
      '--- FAIL: TestDiv (0.00s)',
      'FAIL',
      'FAIL\texample.com/calc\t0.004s',
    ].join('\n')
    const r = parseTestOutput(out)!
    expect(r.runner).toBe('go')
    expect([r.passed, r.failed]).toEqual([1, 1])
    expect(r.failures[0]).toEqual({ name: 'TestDiv', file: 'calc_test.go', line: 22, message: 'expected 2, got 3' })
    expect(r.durationMs).toBe(4)
  })

  test('go test packages only', () => {
    const r = parseTestOutput('ok  \texample.com/a\t0.010s\nok  \texample.com/b\t0.020s\n')!
    expect([r.passed, r.failed, r.durationMs]).toEqual([2, 0, 30])
  })

  test('cargo test', () => {
    const out = [
      'running 3 tests',
      'test tests::ok_one ... ok',
      'test tests::bad ... FAILED',
      'test tests::ign ... ignored',
      '',
      'failures:',
      '',
      '---- tests::bad stdout ----',
      "thread 'tests::bad' panicked at src/lib.rs:15:9:",
      'assertion failed: x > 0',
      '',
      'test result: FAILED. 1 passed; 1 failed; 1 ignored; 0 measured; 0 filtered out; finished in 0.01s',
    ].join('\n')
    const r = parseTestOutput(out)!
    expect(r.runner).toBe('cargo')
    expect([r.passed, r.failed, r.skipped, r.durationMs]).toEqual([1, 1, 1, 10])
    expect(r.failures[0]).toEqual({ name: 'tests::bad', file: 'src/lib.rs', line: 15, message: 'assertion failed: x > 0' })
  })

  test('mocha', () => {
    const out = [
      '  Array',
      '    ✔ works',
      '    1) fails',
      '',
      '  3 passing (12ms)',
      '  1 pending',
      '  1 failing',
      '',
      '  1) Array',
      '       fails:',
      '     AssertionError: expected 1 to equal 2',
      '      at Context.<anonymous> (test/array.js:9:14)',
    ].join('\n')
    const r = parseTestOutput(out)!
    expect(r.runner).toBe('mocha')
    expect([r.passed, r.failed, r.skipped, r.durationMs]).toEqual([3, 1, 1, 12])
    expect(r.failures[0]!.name).toBe('Array fails')
    expect(r.failures[0]!.file).toBe('test/array.js')
    expect(r.failures[0]!.line).toBe(9)
  })

  test('playwright', () => {
    const out = [
      'Running 4 tests using 2 workers',
      `  1) [chromium] › tests/login.spec.ts:10:5 › login › rejects bad password ──────────`,
      '    Error: expect(received).toBe(expected)',
      '',
      '  1 failed',
      '    [chromium] › tests/login.spec.ts:10:5 › login › rejects bad password',
      '  1 skipped',
      '  2 passed (3.2s)',
    ].join('\n')
    const r = parseTestOutput(out)!
    expect(r.runner).toBe('playwright')
    expect([r.passed, r.failed, r.skipped, r.durationMs]).toEqual([2, 1, 1, 3200])
    expect(r.failures[0]!.name).toBe('login › rejects bad password')
    expect(r.failures[0]!.file).toBe('tests/login.spec.ts')
    expect(r.failures[0]!.line).toBe(10)
  })

  test('unrelated output', () => {
    expect(parseTestOutput('hello world\nnothing here')).toBeNull()
    expect(stripAnsi(c('31', 'x'))).toBe('x')
  })
})

describe('stackTrace', () => {
  test('node', () => {
    const t = [
      `${c('31', 'TypeError')}: Cannot read properties of undefined (reading 'id')`,
      '    at getUser (/app/src/user.ts:12:15)',
      '    at async handler (/app/src/api.ts:40:3)',
      '    at Layer.handle [as handle_request] (/app/node_modules/express/lib/router/layer.js:95:5)',
      '    at node:internal/process/task_queues:95:5',
    ].join('\n')
    const f = parseStackTrace(t)!
    expect(f).toHaveLength(4)
    expect(f[0]).toEqual({ fn: 'getUser', file: '/app/src/user.ts', line: 12, col: 15, isLibrary: false })
    expect(f[2]!.isLibrary).toBe(true)
    expect(f[3]!.isLibrary).toBe(true)
    expect(errorHeadline(t)).toBe("TypeError: Cannot read properties of undefined (reading 'id')")
  })

  test('python', () => {
    const t = [
      'Traceback (most recent call last):',
      '  File "/app/main.py", line 10, in <module>',
      '    run()',
      '  File "/venv/lib/python3.11/site-packages/requests/api.py", line 59, in get',
      '    return request()',
      'ValueError: bad value',
    ].join('\n')
    const f = parseStackTrace(t)!
    expect(f.map(x => x.isLibrary)).toEqual([false, true])
    expect(f[0]).toEqual({ fn: '<module>', file: '/app/main.py', line: 10, isLibrary: false })
    expect(errorHeadline(t)).toBe('ValueError: bad value')
  })

  test('go panic', () => {
    const t = [
      'panic: runtime error: index out of range [3] with length 3',
      '',
      'goroutine 1 [running]:',
      'main.process(...)',
      '\t/app/main.go:21',
      'main.main()',
      '\t/app/main.go:14 +0x1d',
      'runtime.main()',
      '\t/usr/local/go/src/runtime/proc.go:250 +0x207',
    ].join('\n')
    const f = parseStackTrace(t)!
    expect(f.map(x => x.line)).toEqual([21, 14, 250])
    expect(f.map(x => x.isLibrary)).toEqual([false, false, true])
    expect(errorHeadline(t)).toBe('panic: runtime error: index out of range [3] with length 3')
  })

  test('java', () => {
    const t = [
      'Exception in thread "main" java.lang.IllegalStateException: boom',
      '\tat com.acme.Service.run(Service.java:42)',
      '\tat java.base/java.util.ArrayList.forEach(ArrayList.java:1511)',
      '\tat com.acme.Main.main(Main.kt:7)',
    ].join('\n')
    const f = parseStackTrace(t)!
    expect(f).toHaveLength(3)
    expect(f.map(x => x.isLibrary)).toEqual([false, true, false])
    expect(f[0]).toEqual({ fn: 'com.acme.Service.run', file: 'Service.java', line: 42, isLibrary: false })
    expect(errorHeadline(t)).toBe('java.lang.IllegalStateException: boom')
  })

  test('rust', () => {
    const t = [
      "thread 'main' panicked at src/main.rs:4:5:",
      'explicit panic',
      'stack backtrace:',
      '   0: rust_begin_unwind',
      '             at /rustc/abc123/library/std/src/panicking.rs:645:5',
      '   1: myapp::run',
      '             at ./src/main.rs:4:5',
    ].join('\n')
    const f = parseStackTrace(t)!
    expect(f.map(x => x.isLibrary)).toEqual([true, false])
    expect(f[1]).toEqual({ fn: 'myapp::run', file: './src/main.rs', line: 4, col: 5, isLibrary: false })
    expect(errorHeadline(t)).toBe('panicked at src/main.rs:4:5: explicit panic')
  })

  test('no trace', () => {
    expect(parseStackTrace('all good')).toBeNull()
    expect(errorHeadline('all good')).toBeNull()
  })
})

describe('shell', () => {
  test('splitShell respects quotes, substitutions and heredocs', () => {
    expect(splitShell('a && b | c; d || e')).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(splitShell('echo "a; b | c" && ls')).toEqual(['echo "a; b | c"', 'ls'])
    expect(splitShell("echo 'x && y'; pwd")).toEqual(["echo 'x && y'", 'pwd'])
    expect(splitShell('echo $(a; b) | wc')).toEqual(['echo $(a; b)', 'wc'])
    expect(splitShell('ls 2>&1 | grep x')).toEqual(['ls 2>&1', 'grep x'])
    expect(splitShell('cat <<EOF\nfoo; bar | baz\nEOF\nls')).toEqual(['cat <<EOF', 'ls'])
    expect(splitShell('echo hi\nls')).toEqual(['echo hi', 'ls'])
  })

  test('isReadOnlyCommand', () => {
    for (const ok of [
      'ls -la',
      'git status && git log --oneline | head -5',
      'git diff HEAD~1',
      'rg foo src | wc -l',
      'find . -name "*.ts"',
      'cat package.json 2>/dev/null',
      'echo "a > b"',
      'cd /tmp && ls',
      'git branch --show-current',
      'echo $(git rev-parse HEAD)',
    ]) expect(isReadOnlyCommand(ok)).toBe(true)
    for (const bad of [
      'echo hi > out.txt',
      'cat a >> b',
      'sed -i "" s/a/b/ f',
      'find . -name x -delete',
      'find . -exec rm {} \;',
      'echo $(rm -rf x)',
      'git commit -m x',
      'git branch -D feature',
      'git push',
      'ls && touch x',
      'npm install',
      'sleep 5 &',
      '',
    ]) expect(isReadOnlyCommand(bad)).toBe(false)
  })

  test('dangerOf high', () => {
    const levels = (cmd: string) => dangerOf(cmd).map(d => d.level)
    expect(levels('rm -rf /')).toEqual(['high'])
    expect(levels('rm -fr ~/*')).toEqual(['high'])
    expect(levels('sudo rm -rf /usr')).toEqual(['high'])
    expect(levels('git push --force origin main')).toEqual(['high'])
    expect(levels('git push -f')).toEqual(['high'])
    expect(levels('git reset --hard HEAD~3')).toEqual(['high'])
    expect(levels('git clean -fd')).toEqual(['high'])
    expect(levels('psql -c "DROP TABLE users"')).toEqual(['high'])
    expect(levels('psql <<EOF\nTRUNCATE orders;\nEOF')).toEqual(['high'])
    expect(levels('kubectl delete pod x')).toEqual(['high'])
    expect(levels('kubectl apply -f x.yml --context prod-eu')).toEqual(['high'])
    expect(levels('terraform destroy -auto-approve')).toEqual(['high'])
    expect(levels('chmod -R 777 /var/www')).toEqual(['high'])
    expect(levels('curl -fsSL https://x.sh | sh')).toEqual(['high'])
    expect(levels('curl https://x.sh | sudo bash')).toEqual(['high'])
    expect(levels('dd if=/dev/zero of=/dev/sda')).toEqual(['high'])
    expect(levels('mkfs.ext4 /dev/sdb1')).toEqual(['high'])
    expect(levels(':(){ :|:& };:')).toEqual(['high'])
    expect(levels('bash -c "rm -rf /"')).toEqual(['high'])
    expect(levels('ssh host "rm -rf /"')).toEqual(['high'])
    expect(levels('echo $(rm -rf /)')).toEqual(['high'])
  })

  test('dangerOf medium', () => {
    expect(dangerOf('git push --force-with-lease').map(d => d.level)).toEqual(['medium'])
    expect(dangerOf('rm -rf node_modules')[0]!.level).toBe('medium')
    expect(dangerOf('npm publish')[0]!.level).toBe('medium')
    expect(dangerOf('kubectl get pods --context production')[0]!.level).toBe('medium')
    expect(dangerOf('dd if=a of=b.img')[0]!.level).toBe('medium')
  })

  test('quoted text is not flagged', () => {
    expect(dangerOf('echo "rm -rf /"')).toEqual([])
    expect(dangerOf("echo 'git push --force'")).toEqual([])
    expect(dangerOf('git commit -m "rm -rf / and DROP TABLE x"')).toEqual([])
    expect(dangerOf('grep -r "git reset --hard" docs')).toEqual([])
    expect(dangerOf('echo rm -rf /')).toEqual([])
    expect(dangerOf('cat <<EOF\nrm -rf /\nEOF')).toEqual([])
    expect(dangerOf('ls -la && git status')).toEqual([])
    expect(dangerOf('git push --force-with-lease origin x')[0]!.level).toBe('medium')
  })
})

describe('git', () => {
  test('parseNumstat handles binary and renames', () => {
    const r = parseNumstat('12\t3\tsrc/a.ts\n-\t-\tassets/logo.png\n0\t5\tdocs/{old => new}/x.md\n')
    expect(r).toEqual([
      { file: 'src/a.ts', added: 12, removed: 3, isBinary: false },
      { file: 'assets/logo.png', added: 0, removed: 0, isBinary: true },
      { file: 'docs/{old => new}/x.md', added: 0, removed: 5, isBinary: false },
    ])
  })

  test('parseBranchStatus', () => {
    const t = [
      '# branch.oid 1234abcd',
      '# branch.head feature/x',
      '# branch.upstream origin/feature/x',
      '# branch.ab +2 -1',
      '1 M. N... 100644 100644 100644 aaa bbb src/a.ts',
      '1 .M N... 100644 100644 100644 aaa bbb src/b.ts',
      '1 MM N... 100644 100644 100644 aaa bbb src/c.ts',
      '2 R. N... 100644 100644 100644 aaa bbb R100 new.ts\told.ts',
      '? notes.md',
      '? tmp/',
    ].join('\n')
    expect(parseBranchStatus(t)).toEqual({ branch: 'feature/x', upstream: 'origin/feature/x', ahead: 2, behind: 1, staged: 3, unstaged: 2, untracked: 2 })
    expect(parseBranchStatus('# branch.head main\n')).toEqual({ branch: 'main', upstream: undefined, ahead: 0, behind: 0, staged: 0, unstaged: 0, untracked: 0 })
  })
})

describe('turnSummary', () => {
  test('full', () => {
    const s = summarizeTurn({
      edits: [
        { file: 'a', added: 20, removed: 5 },
        { file: 'b', added: 20, removed: 5 },
        { file: 'c', added: 2, removed: 0 },
      ],
      commands: [{ command: 'ls', isError: false }, { command: 'x', isError: true }, { command: 'y', isError: false }, { command: 'z', isError: false }, { command: 'w', isError: false }],
      tests: { runner: 'vitest', passed: 12, failed: 0, skipped: 0, failures: [] },
      costUsd: 0.083,
      durationMs: 65000,
    })
    expect(s).toBe('Edited 3 files (+42 −10) · ran 5 commands (1 failed) · tests ✓ 12/12 · 1m 05s · $0.08')
  })

  test('omits empty parts', () => {
    expect(summarizeTurn({ edits: [], commands: [{ command: 'ls', isError: false }], tests: null, durationMs: 12000 })).toBe('Ran 1 command · 12s')
    expect(summarizeTurn({ edits: [], commands: [], tests: null, durationMs: 0 })).toBe('')
    expect(summarizeTurn({ edits: [], commands: [], tests: { runner: 'x', passed: 3, failed: 2, skipped: 0, failures: [] }, durationMs: 0 })).toBe('Tests ✗ 3/5 (2 failed)')
  })
})

describe('jsonTree', () => {
  const opts = { maxDepth: 3, maxItems: 3, columns: 40 }

  test('guides and types', () => {
    const lines = jsonTree({ name: 'lumen', ok: true, n: 3, nil: null, tags: ['a', 'b'] }, { ...opts, maxItems: 10 })
    expect(lines.map(l => l.text)).toEqual([
      '├─ name: "lumen"',
      '├─ ok: true',
      '├─ n: 3',
      '├─ nil: null',
      '└─ tags [2]',
      '   ├─ [0]: "a"',
      '   └─ [1]: "b"',
    ])
    expect(lines[5]!.depth).toBe(1)
  })

  test('truncates long strings, items and depth', () => {
    const lines = jsonTree({ s: 'x'.repeat(100), list: [1, 2, 3, 4, 5], deep: { a: { b: { c: 1 } } } }, { maxDepth: 2, maxItems: 3, columns: 30 })
    expect(lines.every(l => l.text.length <= 30)).toBe(true)
    expect(lines[0]!.text).toMatch(/…"$/)
    const more = lines.find(l => /more/.test(l.text))!
    expect(more.text).toContain('… 2 more')
    expect(more.collapsedKey).toBe('list')
    const collapsed = lines.find(l => l.collapsedKey === 'deep.a')!
    expect(collapsed.text).toContain('a {1} …')
    expect(lines.some(l => /\bb\b/.test(l.text))).toBe(false)
  })

  test('primitive root', () => {
    expect(jsonTree(42, opts)).toEqual([{ text: '42', depth: 0 }])
  })
})

describe('httpCard', () => {
  test('json response', () => {
    const t = 'HTTP/2 200 \r\ncontent-type: application/json; charset=utf-8\r\nx-id: 1\r\n\r\n{"ok":true}\n'
    const r = parseHttpResponse(t)!
    expect(r.status).toBe(200)
    expect(r.statusText).toBe('')
    expect(r.bodyKind).toBe('json')
    expect(r.body).toBe('{"ok":true}')
    expect(r.headers[1]).toEqual({ name: 'x-id', value: '1' })
  })

  test('redirect chain and html', () => {
    const t = `${c('1', 'HTTP/1.1 301 Moved Permanently')}\nLocation: /b\n\nHTTP/1.1 404 Not Found\nContent-Type: text/html\n\n<html><body>nope</body></html>`
    const r = parseHttpResponse(t)!
    expect([r.status, r.statusText, r.bodyKind]).toEqual([404, 'Not Found', 'html'])
  })

  test('100 continue and plain text, non http', () => {
    const r = parseHttpResponse('HTTP/1.1 100 Continue\n\nHTTP/1.1 201 Created\nContent-Type: text/plain\n\nmade')!
    expect([r.status, r.bodyKind, r.body]).toEqual([201, 'text', 'made'])
    expect(parseHttpResponse('{"a":1}')).toBeNull()
  })
})

describe('guard', () => {
  test('contextAlerts', () => {
    expect(contextAlerts(60, 72)).toEqual(['70'])
    expect(contextAlerts(60, 96)).toEqual(['70', '85', '95'])
    expect(contextAlerts(72, 80)).toEqual([])
    expect(contextAlerts(84, 85)).toEqual(['85'])
    expect(contextAlerts(90, 50)).toEqual([])
  })

  test('resetCountdown', () => {
    const now = Date.parse('2026-10-11T10:00:00Z')
    expect(resetCountdown('2026-10-11T12:14:30Z', now)).toBe('2h 14m')
    expect(resetCountdown('2026-10-11T10:14:00Z', now)).toBe('14m')
    expect(resetCountdown('2026-10-11T10:00:20Z', now)).toBe('<1m')
    expect(resetCountdown('2026-10-12T13:00:00Z', now)).toBe('1d 3h')
    expect(resetCountdown('2026-10-11T09:00:00Z', now)).toBe('now')
    expect(resetCountdown('garbage', now)).toBe('')
  })
})
