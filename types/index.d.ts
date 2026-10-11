export type LumenMarkdownInput = { surface: string; text: string; columns: number }

export type Lumen = {
  markdown: (input: LumenMarkdownInput) => Promise<unknown>
}

declare module 'claude-code' {
  interface EngineInterface {
    lumen: Lumen
  }
  interface PluginState {
    lumen: {
      bandHidden: boolean
      outlineOpen: boolean
    }
  }
}
