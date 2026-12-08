# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Alex alone. She cooks from her own phone in her kitchen, often with messy hands, reading from an arm's length off the counter.

## Product Purpose

A personal recipe book for the phone. It reads Alex's recipes from her Google Sheet and shows them exactly as written, so she can cook without opening the sheet or asking Claude. A recipe added to the sheet appears in the book by itself. Success: she finds a recipe fast, keeps her place while cooking, and never sees a recipe altered.

## Positioning

It is her own handwritten-style family notebook, fed live from her sheet: the content is hers, verbatim, and the book never invents or rewrites a line.

## Operating Context

Used mid-cooking: phone propped on the counter, read at arm's length, tapped with wet or floury fingers. Ingredients and steps are checked off as she goes; marks reset 24 hours after the first one. The screen must not sleep while a recipe is open. Works offline from the last saved copy.

## Capabilities and Constraints

- Data: published CSV of the sheet tab "מתכונים" (columns A–L, see CLAUDE.md). Never stored in the repo.
- Chapters in fixed order: סלטים, מנות ראשונות, מנות חמות, ירקות בתנור, מרקים, קינוחים, then שונות.
- Search by name and ingredients; page turning between recipes in TOC order; Hebrew RTL throughout.
- Ordered step marking; link attaching for recipes without steps (written to column L via Apps Script).
- Static HTML/CSS/JS on GitHub Pages, installable to the home screen, offline service worker.

## Brand Commitments

- Name: "ספר המתכונים של אלכס".
- Binding inspiration (Alex's brief): a grandmother's home recipe notebook: old notebook with a cardboard cover, handwriting font, paper ground with light stains and creases that never hurt reading, and page changes that feel like turning notebook pages.
- Must not feel: old-fashioned and sad, basic lines, missing hierarchy, or like features were "thrown onto a page" with no design.

## Evidence on Hand

The 44 real recipes in the sheet. Recipe text is never invented, completed, or reworded; missing data is shown as missing.

## Product Principles

1. Her words, verbatim: the book displays, it never edits.
2. Kitchen first: legible at arm's length, large targets, nothing that needs precision.
3. Hierarchy over decoration: name and oven heat first, important notes loud, secondary info quiet.
4. Warm, alive, designed: a notebook with character, never a sad relic or a feature dump.

## Accessibility & Inclusion

WCAG AA contrast for every text. Respect reduced motion (page turn becomes a fade). Tap targets at least 44×44 px. Screen-reader labels for icon-only controls.
