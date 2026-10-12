# Kitchen sink

Intro paragraph with **bold**, *italic*, ~~deleted~~, `inline code`, a link to [the docs](https://example.com/docs), an unsafe [link](javascript:alert(1)), a bare https://example.org/path, numbers like 250ms and 99.9%, a path src/app/main.ts:12 and a footnote[^1].

Inline math: $E = mc^2$ and $\alpha + \beta \leq \sqrt{x}$.

## Lists

- Top level item
  - Nested item with code:

    ```bash
    echo "nested fence"
    ls -la
    ```

  - Another nested item
    1. Ordered child one
    2. Ordered child two
- Second top item

1. First
2. Second
   - mixed child

## Tasks

- [x] Done task
- [ ] Open task
- [x] Another done task

## Alerts

> [!NOTE]
> A note.

> [!TIP]
> A tip.

> [!IMPORTANT]
> Something important.

> [!WARNING]
> A warning.

> [!CAUTION]
> A caution.

> A plain quote
> over two lines.

## Details

<details><summary>Open me</summary>

Hidden content with `code` and a list:

- one
- two

</details>

## Tables

| Name | Qty | Note |
| :--- | ---: | :---: |
| apple | 3 | fresh |
| banana | 12 | ripe |

| 名前 | 説明 | 状態 |
| --- | --- | --- |
| 東京タワー | 東京の有名な電波塔です | 営業中 |
| 大阪城 | 大阪にある歴史的なお城 | 改装中 |
| 漢字テスト | 日本語と中文和한국어の混在 | 完了 |

| C1 | C2 | C3 | C4 | C5 | C6 | C7 | C8 | C9 | C10 | C11 | C12 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| v11-data | v12-data | v13-data | v14-data | v15-data | v16-data | v17-data | v18-data | v19-data | v110-data | v111-data | v112-data |
| v21-data | v22-data | v23-data | v24-data | v25-data | v26-data | v27-data | v28-data | v29-data | v210-data | v211-data | v212-data |
| v31-data | v32-data | v33-data | v34-data | v35-data | v36-data | v37-data | v38-data | v39-data | v310-data | v311-data | v312-data |

## Code

```ts
export const answer = (n: number): number => n * 42
```

```ts
function long() {
  const value1 = compute(1) + offset // line 1
  const value2 = compute(2) + offset // line 2
  const value3 = compute(3) + offset // line 3
  const value4 = compute(4) + offset // line 4
  const value5 = compute(5) + offset // line 5
  const value6 = compute(6) + offset // line 6
  const value7 = compute(7) + offset // line 7
  const value8 = compute(8) + offset // line 8
  const value9 = compute(9) + offset // line 9
  const value10 = compute(10) + offset // line 10
  const value11 = compute(11) + offset // line 11
  const value12 = compute(12) + offset // line 12
  const value13 = compute(13) + offset // line 13
  const value14 = compute(14) + offset // line 14
  const value15 = compute(15) + offset // line 15
  const value16 = compute(16) + offset // line 16
  const value17 = compute(17) + offset // line 17
  const value18 = compute(18) + offset // line 18
  const value19 = compute(19) + offset // line 19
  const value20 = compute(20) + offset // line 20
  const value21 = compute(21) + offset // line 21
  const value22 = compute(22) + offset // line 22
  const value23 = compute(23) + offset // line 23
  const value24 = compute(24) + offset // line 24
  const value25 = compute(25) + offset // line 25
  const value26 = compute(26) + offset // line 26
  const value27 = compute(27) + offset // line 27
  const value28 = compute(28) + offset // line 28
  const value29 = compute(29) + offset // line 29
  const value30 = compute(30) + offset // line 30
  const value31 = compute(31) + offset // line 31
  const value32 = compute(32) + offset // line 32
  const value33 = compute(33) + offset // line 33
  const value34 = compute(34) + offset // line 34
  const value35 = compute(35) + offset // line 35
  const value36 = compute(36) + offset // line 36
  const value37 = compute(37) + offset // line 37
  const value38 = compute(38) + offset // line 38
  const value39 = compute(39) + offset // line 39
  const value40 = compute(40) + offset // line 40
}
```

```json
{"name": "lumen", "tags": ["a", "b"], "nested": {"ok": true}}
```

## Diagrams

```mermaid
graph TD
  A[Start] --> B{Check}
  B -->|pass| C[Deploy]
  B -->|fail| D[Fix]
  D --> B
```

```mermaid
sequenceDiagram
  participant U as User
  participant S as Server
  U->>S: request
  S-->>U: response
  U->>S: ack
```

```mermaid
pie title Share
  "A" : 40
  "B" : 35
  "C" : 25
```

```mermaid
gantt
  title Plan
  dateFormat YYYY-MM-DD
  section Build
  Core :done, a1, 2026-10-12, 5d
  Polish :a2, after a1, 3d
```

```mermaid
xychart-beta
  title "Weekly"
  x-axis [W1, W2, W3, W4]
  bar [3, 5, 2, 8]
  line [2, 4, 3, 6]
```

```mermaid
mindmap
  root((lumen))
    render
      tables
      code
    diagrams
      mermaid
```

[^1]: The footnote text.
