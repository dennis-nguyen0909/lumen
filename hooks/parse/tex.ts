const COMMANDS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', propto: '∝',
  infty: '∞', to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', mapsto: '↦',
  sum: 'Σ', prod: '∏', int: '∫', partial: '∂', nabla: '∇', sqrt: '√', in: '∈', notin: '∉', subset: '⊂', supset: '⊃', cup: '∪', cap: '∩',
  forall: '∀', exists: '∃', ldots: '…', cdots: '⋯', lceil: '⌈', rceil: '⌉', lfloor: '⌊', rfloor: '⌋', circ: '∘', degree: '°',
}

const SUP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ',
}

const SUB: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', x: 'ₓ',
}

const script = (map: Record<string, string>, mark: string) => (all: string, group: string): string => {
  const body = group.startsWith('{') ? group.slice(1, -1) : group
  let out = ''
  for (const ch of body) {
    const m = map[ch]
    if (m === undefined) return body.length > 1 ? `${mark}(${body})` : `${mark}${body}`
    out += m
  }
  return out === '' ? all : out
}

export const isTex = (tex: string): boolean => /[\\^_={}]/.test(tex) || /^[A-Za-z]$/.test(tex)

export const texToUnicode = (tex: string): string =>
  tex
    .replace(/\\(?:text|mathrm|mathit|mathbf|operatorname)\{([^{}]*)\}/g, '$1')
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, (_all, a: string, b: string) => `${a.length > 1 ? `(${a})` : a}/${b.length > 1 ? `(${b})` : b}`)
    .replace(/\\sqrt\{([^{}]*)\}/g, (_all, a: string) => (a.length > 1 ? `√(${a})` : `√${a}`))
    .replace(/\\([A-Za-z]+)/g, (all, name: string) => COMMANDS[name] ?? all)
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/\^(\{[^{}]*\}|[A-Za-z0-9+-])/g, script(SUP, '^'))
    .replace(/_(\{[^{}]*\}|[A-Za-z0-9+-])/g, script(SUB, '_'))
    .replace(/[{}]/g, '')
