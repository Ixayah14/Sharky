# DESIGN.md · DEEP

Visual ground truth for DEEP, taken from the reference storyboard (12 frames: Surface to The End).

## Read

Experience-mode cinematic scrollytelling. Psychological deep-sea horror with a nature-documentary look. Text is minimal. The water carries the hierarchy, and every UI element reads as part of a deep-sea exploration system.

Dials: DESIGN_VARIANCE 8 · MOTION_INTENSITY 9 · VISUAL_DENSITY 2

## Color tokens

| Token | Value | Use |
|---|---|---|
| `--canvas` | `#03080d` | Abyss base, tinted toward blue. Never `#000` |
| `--surface` | `rgba(6, 18, 28, 0.62)` | Rare instrument backplates |
| `--ink` | `#d8e6ee` | Primary type |
| `--muted` | `#7f97a6` | Telemetry labels (6.4:1 on canvas) |
| `--accent` | `#7fd3e6` | Sonar, depth marker, focus rings |
| `--bio` | `#6cf0d6` | Bioluminescence only. Used sparingly |
| `--border` | `rgba(160, 200, 220, 0.18)` | Hairlines, meter track |
| `--fiction` | `#c9a27a` | "FICTION" tag. Separates invented creatures from real data |

Water ramp by depth (3D only): `#9fdcf2 → #2a7fb0 → #0d3f66 → #031426 → #010509`.

## Typography

- Display: **Cormorant Garamond** 300, uppercase, tracking `0.18em` to `0.32em`. Cinematic phrases only.
- Telemetry: **IBM Plex Mono** 300/400, uppercase, tracking `0.14em`, `tabular-nums` everywhere.
- Scale: phrase `clamp(1.6rem, 4.2vw, 3.6rem)`, finale `clamp(2rem, 6vw, 5.2rem)`, telemetry `0.6875rem` to `0.8125rem`.
- At most 2 lines per phrase and about 10 words. No paragraphs.

## Geometry

- No cards, no bento, no navigation bar. Hairline rules, 1px.
- Buttons: 2px radius, 1px `--border` outline, mono label, 44px minimum target.
- Depth meter: vertical 1px track on the left edge with a sqrt depth scale so the shallow zones stay readable.

## Motion

- Scroll is the timeline (GSAP ScrollTrigger scrub 1.4 over Lenis). Camera is critically damped so it feels heavy.
- Phrases fade with opacity plus a 12px drift only. No bounce.
- Silence and darkness are timeline elements. Before every reveal, sound ducks and light drops.
- `prefers-reduced-motion`: no camera shake, no smooth-scroll inertia, reduced particle drift. Content stays identical.

## Fact vs fiction

Real ocean data (zones, depths, pressure, temperature, light, species) carries a `REAL` tag in `--accent`. Invented creatures carry a `FICTION` tag in `--fiction`. The finale footnote restates the split.

