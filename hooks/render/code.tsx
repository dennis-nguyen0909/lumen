import type { RenderNode } from 'claude-code'
import type { Block, RenderCtx } from '../contracts'
import { isDiagramLang, renderDiagram } from './diagram'
import { styleOf } from '../contracts'
import { codeRows, diffRows, parseDiff } from './codeView'
import { canonicalLang, guessLang } from './highlight'
import { jsonForFence, renderJsonTree } from './json'
import { mutedProps, tint } from './style'

type CodeBlock = Extract<Block, { type: 'code' }>

export const FOLD_OVER = 30
export const FOLD_SHOW = 20
export const CODE_INDENT = 2
export const LINE_NUMBERS_OVER = 10

export const codeKey = (ctx: RenderCtx, path: string): string => `${ctx.messageId}:code:${path}`

export const splitLines = (value: string): string[] => {
  const lines = value.split('\n')
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

export const renderCode = (node: CodeBlock, ctx: RenderCtx, path: string): RenderNode => {
  if (isDiagramLang(node.lang)) return renderDiagram(node, ctx, path)
  const { Box, Text, Code, Button } = ctx.el
  const buttons = styleOf(ctx).copyButtons
  const lines = splitLines(node.value)
  const count = lines.length
  const key = codeKey(ctx, path)
  const guessed = node.lang || node.isOpen ? null : guessLang(node.value)
  const lang = node.lang ?? guessed
  if ((canonicalLang(lang) === 'json' || guessed === 'json') && !node.isOpen) {
    const tree = jsonForFence(node.value, count)
    if (tree) return renderJsonTree(node.value, tree, ctx, key, guessed ? '~json' : 'json')
  }
  const expanded = ctx.folded.has(key)
  const foldable = buttons && !node.isOpen && count > FOLD_OVER
  const folded = foldable && !expanded
  const shown = folded ? lines.slice(0, FOLD_SHOW) : lines
  const source = folded ? shown.join('\n') : node.value
  const own = styleOf(ctx).codeHighlight === 'lumen'
  const body = own
    ? canonicalLang(lang) === 'diff'
      ? diffRows(parseDiff(shown), null, ctx)
      : codeRows(shown, lang, ctx, count > LINE_NUMBERS_OVER ? String(count).length : 0)
    : null
  const codeProps = {
    source,
    ...(lang ? { language: lang } : {}),
    ...(count > LINE_NUMBERS_OVER ? { startLine: 1 } : {}),
  }
  return (
    <Box flexDirection="column">
      <Box flexDirection="row" justifyContent="space-between">
        <Text>
          {guessed ? (
            <Text dimColor {...mutedProps(ctx)}>
              {`~${guessed}`}
            </Text>
          ) : (
            <Text bold {...tint(ctx, ctx.theme.tokens.accent)}>
              {node.lang ?? 'text'}
            </Text>
          )}
          <Text {...mutedProps(ctx)}>
            {' · '}
            {count} {count === 1 ? 'line' : 'lines'}
          </Text>
        </Text>
        {buttons && !node.isOpen ? <Button key={`${key}:copy`} dimColor label="⧉ copy" onPress={() => ctx.onCopy(node.value)} /> : null}
      </Box>
      <Box flexDirection="column" paddingLeft={CODE_INDENT}>
        {body ?? <Code {...codeProps} />}
      </Box>
      {folded ? (
        <Box paddingLeft={CODE_INDENT}>
          <Button key={`${key}:fold`} dimColor label={`+${count - FOLD_SHOW} more lines`} onPress={() => ctx.onToggleFold(key)} />
        </Box>
      ) : null}
      {foldable && expanded ? (
        <Box paddingLeft={CODE_INDENT}>
          <Button key={`${key}:fold`} dimColor label="show less" onPress={() => ctx.onToggleFold(key)} />
        </Box>
      ) : null}
    </Box>
  )
}
