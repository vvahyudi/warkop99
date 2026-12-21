# DESIGN.md - Warkop99 Operations

## Identity & Audience

- **Product:** Warkop99 Operations, an internal web application for outlet managers to schedule crew shifts, track daily freezer and cooked stock, and print weekly shift sheets for WhatsApp.
- **Voice:** Practical, direct Indonesian operational language. No marketing filler, no hype badges, no decorative copy.
- **Dial:** `ENERGY 1 / RHYTHM 1 / MOTION 1`
  - **ENERGY 1 (Calm):** High-density operational workspace where numbers, dates, and shift codes must be scanned quickly without visual noise.
  - **RHYTHM 1 (Uniform):** Consistent card and table structure across pages so daily checks (roster, stock, reports, master data) stay predictable.
  - **MOTION 1 (Hover and focus states only):** No decorative entrance choreography or endless animations; transitions serve state feedback and stop under `prefers-reduced-motion: reduce`.

## Color System (WCAG AA Verified)

### Core UI Palette (2 core colors + 1 accent)
- **Neutral Surface & Ink:** `#FAFBFD` page background, `#FFFFFF` card surface, `#141923` primary ink, `#5A6472` muted ink, `#E2E6EC` borders.
- **Primary Brand Dark:** Slate 900 (`#0F172A`) for active navigation, primary buttons, and strong header emphasis.
- **Deliberate Accent:** Warm Amber (`#F59E0B` / `#D97706`) used sparingly on the Warkop99 mark, PGI shift identity, and key operational highlights.

### Semantic Shift & Status Colors (all >= 4.5:1 normal text contrast)
- **PGI (Pagi, 08:00-17:00):** `#FBBF24` background with `#451A03` text (8.97:1)
- **MDL (Middle, 14:00-22:00):** `#0369A1` (`sky-700`) background with `#FFFFFF` text (5.93:1)
- **MLM (Malam, 17:00-01:00):** `#4338CA` (`indigo-700`) background with `#FFFFFF` text (7.90:1)
- **OFF (Libur):** `#E2E8F0` background with `#334155` text (8.40:1)
- **SKT (Sakit):** `#E11D48` (`rose-600`) background with `#FFFFFF` text (4.70:1)
- **IZN (Izin):** `#C2410C` (`orange-700`) background with `#FFFFFF` text (5.18:1)
- **WhatsApp Action Primary:** `#047857` (`emerald-700`) background with `#FFFFFF` text (5.48:1)

### Weekly Print Export Theme (920px Warm Sheet)
- **Page & Card:** `#F5F1EA` warm paper outer margin (14px), `#FFFFFF` card (`920px` logical, 2x DPR), `#E6E0D6` subtle border, `#D5CEC2` division dividers, `#FBEBD8` / `#FDF7EF` weekend highlight.
- **Print Shift Pills (all >= 4.5:1):** PGI `#F59E0B`/`#1C1408` (8.48:1), MDL `#0369A1`/`#FFFFFF` (5.93:1), MLM `#312E81`/`#FFFFFF` (11.42:1), OFF `#ECEAE5`/`#57534E` dashed `#D1CEC7` (6.35:1), SKT `#DC2626`/`#FFFFFF` (4.83:1), IZN `#C2410C`/`#FFFFFF` (5.18:1).

## Typography

- **App UI Sans:** `Plus Jakarta Sans`, system sans fallback. Chosen for crisp Indonesian diacritics, legible small operational labels, and clean `tabular-nums` alignment in rosters and payroll tables.
- **Weekly Print Heading:** `Roboto Slab` bold/extrabold for the printable weekly poster title so exported WhatsApp sheets read like a purposeful notice rather than an app screenshot.
- **Monospace:** `JetBrains Mono` / system mono strictly for ISO dates, PIN code slots, and sort IDs.

## Elevation, Radius, and Spacing

- **Border Radius:** Small, purposeful steps: `6px` (`rounded-md`) for buttons and inputs, `8px` (`rounded-lg`) for cards and dialogs, `10px-14px` on the print sheet. No universal pill styling.
- **Shadows & Blur:** Flat cards with thin 1px borders carry structural separation; `shadow-lg` is reserved for floating dialogs/popovers. `backdrop-blur` is capped at the modal overlay only (1 element).
- **Mobile Reflow:** Touch targets on mobile meet 44px minimum height for primary navigation and controls; data tables scroll cleanly inside bounded `overflow-x-auto` containers without leaking page-wide horizontal overflow.
