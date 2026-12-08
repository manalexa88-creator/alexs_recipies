---
name: ספר המתכונים של אלכס
description: Alex's recipes from her sheet, verbatim, in a grandmother's handwritten notebook that fits one phone page.
colors:
  paper: "#F1E6CC"
  ink: "#25344F"
  pencil: "#5E594F"
  red-pen: "#B4473A"
  red-pen-text: "#A23E32"
  ruled-line: "#C8D5DD"
  sticky-yellow: "#E9C46A"
  cardboard-blue: "#4B6B7B"
  cover-cream: "#F3EAD3"
  label-cream: "#F3EAD3"
  desk: "#2B3138"
  tab-salad: "#5E7A4F"
  tab-first: "#8A6430"
  tab-hot: "#4E6B78"
  tab-oven: "#8E6020"
  tab-soup: "#A9524A"
  tab-dessert: "#7A5889"
  tab-other: "#5E594F"
typography:
  cover:
    fontFamily: "Hand, Ink, system-ui, sans-serif"
    fontSize: "52px"
    fontWeight: 700
    lineHeight: "57px"
  display:
    fontFamily: "Hand, Ink, system-ui, sans-serif"
    fontSize: "46px"
    fontWeight: 700
    lineHeight: "51px"
    letterSpacing: "0.5px"
  headline:
    fontFamily: "Hand, Ink, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 700
    lineHeight: "51px"
  heat:
    fontFamily: "Ink, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: "51px"
  body:
    fontFamily: "Ink, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: "34px"
  note:
    fontFamily: "Ink, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: "26px"
  label:
    fontFamily: "Ink, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "34px"
rounded:
  paper: "0px"
  label: "2px"
  tab: "6px 0 0 6px"
  ring: "50%"
  pen-button: "18px 14px 20px 12px / 14px 20px 12px 18px"
spacing:
  line: "34px"
  half-line: "17px"
  line-and-half: "51px"
  page-start: "22px"
  page-end: "64px"
  margin-line: "48px"
  footer: "68px"
components:
  cover-label:
    backgroundColor: "{colors.label-cream}"
    textColor: "{colors.ink}"
    typography: "{typography.cover}"
    rounded: "{rounded.label}"
    padding: "22px 20px 20px"
    width: "72%"
  chapter-tab:
    textColor: "#FFFFFF"
    rounded: "{rounded.tab}"
    width: "22px"
    height: "58px"
  toc-entry:
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    height: "{spacing.line}"
  recipe-title:
    textColor: "{colors.ink}"
    typography: "{typography.display}"
  oven-heat:
    textColor: "{colors.ink}"
    typography: "{typography.heat}"
    padding: "0 10px"
  sticky-note:
    backgroundColor: "{colors.sticky-yellow}"
    textColor: "{colors.ink}"
    typography: "{typography.note}"
    rounded: "{rounded.paper}"
    padding: "16px 16px 14px"
  list-row:
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    height: "{spacing.line}"
  list-row-done:
    textColor: "{colors.pencil}"
  step-number:
    textColor: "{colors.red-pen}"
    rounded: "{rounded.ring}"
    size: "28px"
  pen-button:
    textColor: "{colors.ink}"
    rounded: "{rounded.pen-button}"
    padding: "0 16px"
    height: "44px"
  pen-button-quiet:
    textColor: "{colors.pencil}"
  ruled-field:
    textColor: "{colors.ink}"
    rounded: "{rounded.paper}"
    height: "44px"
  footer-arrow:
    textColor: "{colors.ink}"
    rounded: "{rounded.ring}"
    size: "48px"
  form-message:
    textColor: "{colors.red-pen-text}"
---

# Design System: ספר המתכונים של אלכס

## Overview

**Creative North Star: "Grandma's Recipe Notebook"**

The book is one paper notebook, one phone page wide, lying open on a dark desk. A blue cardboard cover with a pasted, ruled cream label opens onto cream paper ruled in pale blue with a red margin line down the right edge (the Hebrew start side). Titles are written by hand in Amatic ("Hand"); the recipe text is in a rounded handwriting-like print, Playpen Sans Hebrew ("Ink"). Everything that marks the page is a pen or a pencil: red-pen rings around the oven heat and step numbers, a red underline under the recipe name, a red strike-through when a line is done, pencil-grey for anything secondary, a yellow sticky note taped on for the loud remark, and coloured chapter tabs sticking out of the page edge.

The world is warm and alive but never a relic. Paper grain, a faint stain and a crease sit under the text and never reduce contrast. Every text passes WCAG AA; the mockup's colours were darkened where they did not. The page is read at arm's length with wet fingers, so hierarchy beats decoration: the recipe name and the circled oven heat are what the eye reads first, notes are loud, sources and page numbers are quiet. Recipe text is always shown verbatim from Alex's sheet.

Confirmed rejection: "simplistic boxes" (Alex's words when she chose this world over a card-based alternative). Nothing on the paper is a bordered card, a filled chip or a system form control.

**Key Characteristics:**
- Hebrew RTL throughout; the book is one page, max 430px, centred on a dark desk on wide screens.
- Everything sits on a 34px ruled-line rhythm; headings take one and a half lines.
- Marks are pen strokes (rings, underlines, strike-throughs), never boxes or fills.
- Two faces only: Hand for names and headings, Ink for everything read.
- Motion is physical and small: pages slide under the finger, buttons give slightly on press.

## Colors

A cream-paper, blue-ink, red-pen palette with pencil grey for quiet text and seven muted chapter-tab tones.

### Primary
- **Notebook Blue Ink** (#25344F): all reading text, titles and headings, icons, the oven heat. 10.1:1 on paper.

### Secondary
- **Red Pen** (#B4473A): strokes only: the margin line (at 55% alpha), the title underline, rings around the heat and step numbers, the done strike-through, the large Hand step numerals, focus outlines, the focused field's underline.
- **Red Pen for Small Text** (#A23E32): any red text under large-text size, such as the link form's message. 5.2:1 on paper.

### Tertiary
- **Sticky-Note Yellow** (#E9C46A): the taped note's ground, the highlighter stroke under the current step (75% alpha), the one-time blink on the step to mark (55% alpha), text selection.
- **Chapter Tab Tones**: salad #5E7A4F, first courses #8A6430, hot dishes #4E6B78, oven vegetables #8E6020, soups #A9524A, desserts #7A5889, other #5E594F. Used for the tabs on the page edge (white 12px text) and the small swatch before each chapter heading in the index. Darkened from the mockup for AA.

### Neutral
- **Aged Cream Paper** (#F1E6CC): every notebook page.
- **Pencil Grey** (#5E594F): secondary text: page numbers, source line, "ahead" hints, placeholders, field underlines, missing-recipe names, done lines. 5.6:1 on paper, 5.8:1 on the label.
- **Ruled-Line Blue** (#C8D5DD): the paper's ruled lines, the index dot leaders, the underline of the back-to-index link.
- **Cardboard Blue** (#4B6B7B): the cover board.
- **Cover Cream** (#F3EAD3): opaque text on the cover (4.8:1) and the pasted label's ground.
- **Dark Desk** (#2B3138): the surface the book lies on, visible only beside the page on wide screens.

### Named Rules
**The Pen Not Paint Rule.** Red is a pen stroke, never a filled surface. Red text below large size uses Red Pen for Small Text (#A23E32), never #B4473A.

**The Legible Notebook Rule.** No ageing effect, stain, crease or tint may take any text below WCAG AA. When the mockup and AA disagree, the colour is darkened.

## Typography

**Display Font:** Hand (Amatic SC Bold, self-hosted, SIL OFL), falling back to Ink, then system-ui
**Body Font:** Ink (Playpen Sans Hebrew variable, 300 to 800, self-hosted, SIL OFL), falling back to system-ui

**Character:** a tall, narrow handwritten capital face for what Alex would write on the page herself, paired with a round, friendly print hand for everything she reads while cooking.

### Hierarchy
- **Cover** (Hand 700, 52px, 57px): the book's name on the pasted label.
- **Display** (Hand 700, 46px, 51px = 1.5 lines, 0.5px tracking): the index title and the recipe name, with a red hand-drawn underline under the recipe name.
- **Headline** (Hand 700, 32px, 51px): chapter headings in the index; "ingredients" and "method" on a recipe. The missing-recipe line uses Hand 34px in pencil, tilted -2deg.
- **Heat** (Ink 700, 30px, 51px): the oven temperature, ringed in red pen.
- **Body** (Ink 400, 18px, 34px): index entries, ingredients, steps. One text line per ruled line.
- **Note** (Ink 400, 17px, 26px): sticky-note text, under a Hand 24px heading.
- **Label** (Ink 400, 15px, 34px): page numbers, source line, footer link. 14px is the floor (index freshness line, the clear-marks link).

### Named Rules
**The Two Hands Rule.** Hand is for names and headings only, at 24px and above; Ink carries every line that is read. No third face.

## Layout

One notebook page, full height, 100% wide up to 430px, centred on the desk. On screens at least 700x600 the page gets 24px of desk above and below and the book shadow. The scroll area pads 22px on the outer (left) side, 64px on the margin side (right, past the red margin line at 48px and the tabs), and 92px at the bottom to clear the footer; safe-area insets are added top and bottom.

All vertical rhythm is the 34px ruled line, drawn by a local-attached background so the lines scroll with the text. Gaps are multiples of the line: half a line before headings and the search line, a full line before the source line and link form, one and a half lines for headings and the missing-recipe block.

The recipe page order: title row (name, link icon at the row's end), facts (circled heat first, then quantity on its own line), the sticky note, the "ahead" hint, ingredients, ordered steps, source. Index entries are name, dotted leader, page number. Recipes are alphabetical inside each chapter; chapters keep Alex's fixed order.

The footer is fixed to the page bottom, 68px plus safe area, on a paper gradient: a next arrow, the page number, a link back to the index, the previous arrow. Navigation is arrows only.

## Elevation & Depth

Depth is physical and sparse: only things that are really lying on or attached to the page cast a shadow. The paper itself is flat, textured by a noise multiply layer, a faint stain and a crease.

### Shadow Vocabulary
- **Pasted label** (`box-shadow: 0 2px 0 rgba(0,0,0,.08), 0 12px 22px -12px rgba(0,0,0,.6)`): the cover label.
- **Sticky note** (`box-shadow: 0 1px 1px rgba(60,40,10,.15), 0 10px 14px -10px rgba(60,40,10,.45)`): the taped note, with a translucent white tape strip.
- **Tab** (`box-shadow: -2px 2px 4px rgba(0,0,0,.15)`): chapter tabs.
- **Turning page** (`box-shadow: 8px 0 18px -6px rgba(0,0,0,.35)`): the page on top during a turn, over an ink-tinted shade (rgba(37,52,79,.28)) on the page beneath.
- **Book on desk** (`box-shadow: 0 30px 60px -20px rgba(0,0,0,.6), 0 2px 6px rgba(0,0,0,.25)`): wide screens only.

### Named Rules
**The Real Objects Rule.** A shadow means an object: a label, a note, a tab, a lifted page. Text, lists and controls on the paper never get one.

## Shapes

Paper is square-cornered. Pasted and taped things sit slightly crooked (label -1.2deg, note -1.4deg, tape 3deg, missing-recipe line -2deg). Pen marks are drawn: the heat ring and title underline are inline SVG paths with round caps, the step-number ring is an uneven ellipse (52% 48% 55% 45% / 50% 55% 45% 50%), the pen button has an irregular hand-drawn radius. Tabs are rounded only on their outer edge. Fields are a single pencil underline, no box.

## Components

### Cover
A tappable cardboard board with noise grain, worn corners and a spine shadow on the right. The pasted label is ruled every 38px and framed by a thin red-pen inset line at 50%. Pressing the label shrinks it to 0.97. The cover opening (rotateY -100deg around the right edge plus fade, 420ms ease-out) is the only animation that runs by itself; reduced motion makes it a 220ms fade.

### Navigation: chapter tabs and footer
- **Tabs:** 22x58px vertical-text tabs on the page's right edge, Ink 600 12px white on the chapter tone, shifted 4px out, sliding in on press; each has a 44px-wide invisible touch area.
- **Footer arrows:** 48px circular hit areas, 28px stroked icons, no fill or border; press scales to 0.92; disabled at 30% opacity.
- **Back to index:** an Ink 15px link underlined in ruled-line blue; the page number in pencil beside it.

### Index entry
Name, dotted ruled-blue leader, page number in pencil with tabular figures. Missing recipes show the name in pencil. Press scales to 0.985. Chapter headings carry a 12x22px swatch in the chapter tone.

### Recipe title and oven heat
The name in Display with a red-pen underline stroke, and a 44px link icon at the end of the title row. The heat sits right under it at 30px bold, circled in red pen; with the name it is what the eye reads first.

### Sticky note
Yellow, square, rotated -1.4deg, with a translucent tape strip on top; Hand 24px heading, Ink 17/26 text, line breaks preserved.

### Ingredient and step rows
- **Marking:** no visible tick box. Tapping the line marks it: the text turns pencil grey and gets a 2px red-pen strike-through (200ms). A visually hidden checkbox stays for screen readers and keyboard focus, which shows a dashed red outline around the row. Press scales to 0.99.
- **Section lines** inside a list: Ink 600 with a red-pen underline.
- **Steps:** a Hand 24px red numeral in a hand-drawn red ring. Steps are marked in order: only the first unmarked step can be marked; it carries a yellow highlighter stroke. Tapping a later step makes the right step blink yellow once (650ms), with no message. Unmarking a step unmarks every step after it.
- **Clear marks:** a pencil link with a wavy underline beside the section heading.

### Inputs / Fields
- **Style:** transparent, single 1.5px pencil underline, square, Ink 16 to 17px; placeholders in pencil, RTL even in LTR fields.
- **Focus:** the underline turns red pen; no outline box.
- **Message:** Ink 600 15px in Red Pen for Small Text.

### Pen button
Ink 600 17px ink text on translucent paper, a 1.8px ink outline with an irregular hand-drawn radius, at least 44x76px. Quiet variant: pencil outline and text, weight 400. Press scales to 0.95; disabled at 55% opacity.

### Missing recipe
A pencil Hand 34px line tilted -2deg, a search link ringed in a pencil hand-drawn loop, and the attach-a-link form (ruled fields plus pen buttons).

### Page turn
Translate and opacity only, following the finger. The next page lies beneath on the left: dragging right turns forward, dragging left turns back. A turn commits past one third of the page width or on a fast flick (over 0.55px/ms); otherwise it springs back. Settling takes 360ms on cubic-bezier(.23, 1, .32, 1), never above 420ms. With nowhere to go the page moves at 12% of the drag. Reduced motion replaces the slide with a 200ms cross-fade.

## Do's and Don'ts

### Do:
- **Do** place every text line on the 34px ruled line; headings take 51px (one and a half lines).
- **Do** mark state with pen strokes: red rings, red underline, red strike-through, yellow highlighter.
- **Do** keep the recipe name and the red-ringed oven heat as the first things on a recipe page.
- **Do** use Pencil Grey (#5E594F) for anything secondary, and Red Pen for Small Text (#A23E32) for red text under large size.
- **Do** give every control a 44px touch target and a slight press response (scale 0.92 to 0.99, or a tab sliding in).
- **Do** keep page turns to translate and opacity, under 420ms, with a cross-fade under reduced motion.
- **Do** show recipe text verbatim from the sheet; missing data appears as missing, in pencil.

### Don't:
- **Don't** draw visible tick boxes; the line itself is the target.
- **Don't** put content in bordered cards, filled chips or boxed form fields ("simplistic boxes").
- **Don't** fill surfaces with red pen.
- **Don't** add a third typeface, or set Hand below 24px.
- **Don't** let any texture, stain or tint take text below WCAG AA.
- **Don't** add animations that run by themselves; the cover opening is the only one.
- **Don't** add text buttons to the footer; it is arrows, page number and the link to the index.
