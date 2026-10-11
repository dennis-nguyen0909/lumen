declare module 'bun:test' {
  type Matchers = any
  export const expect: (value: unknown, ...rest: unknown[]) => Matchers
  export const test: (name: string, fn: () => void | Promise<void>) => void
  export const describe: (name: string, fn: () => void) => void
}
