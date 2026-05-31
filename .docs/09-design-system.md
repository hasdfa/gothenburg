# Design System

The dashboard uses **Radix Themes** as its foundation, with a small set of custom CSS modules layered on top. This document covers the design tokens, component patterns, and conventions you should follow when building new UI.

## Foundation

```tsx
<Theme appearance="dark" accentColor="iris" grayColor="slate" radius="medium" scaling="100%">
```

- **Appearance**: dark only in v1. Light mode is on the roadmap.
- **Accent**: `iris` (the bluish-purple). All primary actions and active states use iris.
- **Gray**: `slate` (neutral cool gray).
- **Radius**: `medium` (most cards `8px`, buttons `6px`, large surfaces `10px`).
- **Scaling**: `100%`.

## Color System

We use Radix's CSS variables exclusively. **Don't hardcode hex values.**

### Surfaces

| Token | Use |
|-------|-----|
| `var(--gray-1)` | App background (sidebar) |
| `var(--gray-2)` | Slightly elevated surface (cards) |
| `var(--gray-3)` | Hover state on lists |
| `var(--gray-4)` | Borders, dividers |
| `var(--gray-5)` | Stronger borders |
| `var(--gray-11)` | Secondary text |
| `var(--gray-12)` | Primary text |

### Accents

| Token | Use |
|-------|-----|
| `var(--iris-9)` | Primary action (button bg) |
| `var(--iris-10)` | Primary action hover |
| `var(--iris-11)` | Stronger accent (rare) |

### Status

| Status | Token | Hex (reference) |
|--------|-------|------|
| Running | `var(--blue-9)` | `#0090ff` (Radix blue 9) |
| Done / Live | `var(--green-9)` | `#30a46c` |
| Paused / Warning | `var(--yellow-9)` | `#ffe629` |
| Error / Critical | `var(--red-9)` | `#e54d2e` |
| Idle / Backlog | `var(--gray-8)` | neutral |

## Typography

We use Radix Themes' built-in `<Text>` and `<Heading>` components. **Don't reach for raw HTML headings.**

| Element | Component | Size |
|---------|-----------|------|
| Page title | `<Heading size="6">` | 24px |
| Section header | `<Heading size="4">` | 18px |
| Card title | `<Text size="3" weight="medium">` | 14px |
| Body | `<Text size="2">` | 13px |
| Small / metadata | `<Text size="1" color="gray">` | 12px |
| Tiny labels | `<Text size="1" weight="medium">` (uppercase, tracked) | 10px |

## Spacing Scale

```
4  -- inline icons-text gaps
8  -- inside-card padding-rows
12 -- between sibling controls
16 -- card padding, between sections inside a card
24 -- between major sections on a page
32 -- between page header and content
```

## Layout

### Sidebar

```css
--sidebar-width: 240px;
```

Fixed left, full height. Contents:

- Company header (`16px` padding, bottom border)
- Nav (scrollable, `flex: 1`)
- User menu (`16px` padding, top border)

### Main Content

```css
margin-left: var(--sidebar-width);
padding: 24px;
```

Page-level max-widths:

- Forms / Goals: `800px`
- Dashboard: full width with grid
- Agent Detail: `1000px`
- Issue Detail: full width with right rail

## Components

### `<StatusBadge>`

Small pill showing a status. Color mapped automatically.

```tsx
<StatusBadge status="in_progress" type="issue" size="1" />
<StatusBadge status="running" type="agent" size="2" />
<StatusBadge status="high" type="priority" />
```

| Type | Status values |
|------|---------------|
| `issue` | `backlog`, `todo`, `in_progress`, `in_review`, `done`, `cancelled` |
| `agent` | `idle`, `running`, `paused`, `error` |
| `priority` | `critical`, `high`, `medium`, `low` |

### `<AgentAvatar>`

Letter avatar with optional status dot.

```tsx
<AgentAvatar letter="AT" name="Atlas" status="running" size="md" />
```

Sizes: `sm` (24px), `md` (32px), `lg` (48px), `xl` (64px).

The status dot is positioned bottom-right and pulses when status is `running`.

### `<LiveIndicator>`

A pulsing green dot + the word "Live." Used inline next to entity names that are currently active.

### `<StatsCard>`

Dashboard / agent dashboard stat card. Layout:

```
┌─────────────────────┐
│ 5                   │  ← number, size 6
│ Agents Enabled      │  ← label, size 1, gray
│ 2 running, 1 paused │  ← detail, size 1, gray
└─────────────────────┘
```

### `<ToolCallTrace>`

Collapsible aggregate of tool calls within an agent message.

Collapsed:
```
⚡ Working for 3s · called 2 tools  ▸
```

Expanded:
```
⚡ Working for 3s · called 2 tools  ▾
   ✓ Read   CLAUDE.md           120ms
   ✓ Skill  DraftHiringPlan    4500ms
```

## Iconography

Use **inline SVG**, not emoji or icon fonts. Why:

- Renders consistently across platforms.
- Can be styled via `currentColor`.
- No font loading delays.
- Easy to inline without runtime overhead.

A typical icon:

```tsx
<svg width={16} height={16} viewBox="0 0 16 16" fill="none" 
     stroke="currentColor" strokeWidth="1.5">
  <rect x="2" y="2" width="5" height="5" rx="1" />
  <rect x="9" y="2" width="5" height="5" rx="1" />
  ...
</svg>
```

Conventions:

- **viewBox**: `0 0 16 16` for sidebar / inline icons. `0 0 24 24` for larger icons.
- **strokeWidth**: `1.5` for inline, `2` for prominent.
- **fill**: usually `none`; let the stroke carry the visual weight.
- **No emojis in production UI.** They show up inconsistently and cheapen the aesthetic.

## Motion

Subtle, not flashy. Default transition timings:

```css
transition: background 0.15s, color 0.15s, transform 0.1s, box-shadow 0.15s;
```

Where motion is used:

- **Nav item hover** — background fade in.
- **Button press** — `translateY(-1px)` lift on hover, return on active.
- **Live status dot** — 2-second pulse animation.
- **Live badge** — same 2s pulse.
- **Modal / drawer** — 200ms slide + fade.

Avoid:

- Bouncy easings.
- Skeleton shimmer that's not load-state.
- Animations longer than 300ms (except deliberate hero moments).

## Forms

Use Radix Themes form primitives:

- `<TextField.Root>` for single-line text.
- `<TextArea>` for multi-line.
- `<Select.Root>` for dropdowns.
- `<Checkbox>` / `<RadioGroup>` for choices.

Form layout convention:

```tsx
<Flex direction="column" gap="3">
  <Box>
    <Text as="label" size="1" weight="medium" mb="1">Name</Text>
    <TextField.Root />
  </Box>
  ...
</Flex>
```

## Empty States

Every list view should handle the empty case **explicitly**. Pattern:

```tsx
{items.length === 0 ? (
  <Flex direction="column" align="center" gap="3" py="8">
    <Text size="2" color="gray">No {entity} yet</Text>
    <Button>Create {entity}</Button>
  </Flex>
) : (
  /* list */
)}
```

Don't render an empty list with no message — that looks like a bug.

## Loading States

Three patterns, picked by context:

1. **Inline spinner** — small operations (button submit, save).
2. **Skeleton rows** — list views, card grids.
3. **Full-page spinner** — initial route load when no data is cached.

Avoid blocking the entire UI on every fetch. Aim for streaming / progressive reveal where the data model permits.

## Accessibility

Non-negotiable basics:

- Every interactive element has a focusable, keyboard-reachable affordance.
- Dropdowns, modals, drawers use Radix primitives — they handle focus trapping, escape, and ARIA out of the box.
- Color is never the **only** signal for status — pair it with text or an icon.
- All icons that convey meaning have an `aria-label` or accompanying text.

## What NOT to do

- Don't introduce a new color outside Radix tokens without a design review.
- Don't write multi-paragraph CSS comments. The class names and Radix tokens should be self-explanatory.
- Don't reach for global CSS — use CSS Modules.
- Don't use `!important`. If you need it, you're fighting the design system; refactor instead.
- Don't use emojis in user-facing UI. They come across as toy.
- Don't put metadata in the title — use a subtitle or sidebar field.
