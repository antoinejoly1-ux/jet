# Univair Management: design language

The portal follows **Mercury's** web app: calm, neutral, precise, like a private
bank. References (Mobbin) are in the « Univair – inspiration » collection:
Mercury home, invoicing, transactions; Monarch and Copilot for figures and
curves; TravelPerk and Mindtrip for trips; Linear for boards; Midday for
invoice lists; Felt for the map.

## Principles

- **Quiet surfaces, one accent.** Neutral greys, white cards with a hairline
  border, one blue accent for the primary action and links. No gradients as
  decoration, no big photographs inside the app (photos stay on sign-in and the
  welcome tour, and as small aircraft thumbnails).
- **Figures first.** A card leads with its number, set large and regular, cents
  smaller (`<Money>`). Labels are short, sentence case, muted.
- **Regular weight, not light.** Titles 28 px regular; card titles 15 px medium;
  body 14 px. Inter everywhere in the app (the logo keeps its own drawing).
- **Density with air.** 24 px gaps between cards, 20–24 px padding inside,
  rows 44–52 px. Content max width 1180 px.
- **Every page works at 390 px and 1440 px, in light and dark.**

## Tokens (src/app/globals.css)

| Token                            | Light                       | Dark     | Use                             |
| -------------------------------- | --------------------------- | -------- | ------------------------------- |
| `background`                     | #ffffff                     | #111113  | page                            |
| `sidebar`                        | #fbfbfc                     | #141416  | sidebar, top of tables          |
| `surface`                        | #ffffff                     | #18181b  | cards                           |
| `surface-muted`                  | #f3f3f6                     | #232327  | pills, active nav, icon buttons |
| `surface-sunken`                 | #f8f8fa                     | #1d1d21  | row hover, wells                |
| `border`                         | #e7e7ec                     | #2a2a30  | hairlines                       |
| `text`                           | #1b1b1f                     | #ededf0  | text                            |
| `muted`                          | #6c6c78                     | #9b9ba6  | secondary text                  |
| `faint`                          | #9e9ea8                     | #6e6e78  | placeholders, axis labels       |
| `accent`                         | #5266eb                     | #8593ff  | primary buttons, links, charts  |
| `success` / `warning` / `danger` | #12804a / #a35a00 / #c93a2c | brighter | status                          |

Radius: cards `rounded-xl` (12 px), inputs 8 px, buttons and pills `rounded-full`.
Shadow: cards `shadow-card` (a 1 px, 4 % shadow); menus `shadow-float`.

## Building blocks (src/components/ui)

- `Button`: `primary` (accent fill), `secondary` (grey pill), `outline`
  (white with border), `ghost`, `danger`, `link`. Sizes `sm` 32 px, `md` 36 px,
  `lg` 44 px, `icon` 36 px round.
- `Card`, `CardHeader` (title + actions), `CardTitle`.
- `PageHeader`: title, description, actions on the right.
- `ActionBar`: the row of pills under a page title (Mercury's Send/Transfer row).
- `StatCard` / `InstrumentStrip` + `Instrument`: label, big figure, caption.
- `Money`: amount with smaller cents.
- `DataTable` classes (`table-*` utilities): header 12.5 px muted, rows with
  hairlines, hover tint, numbers right-aligned and tabular.
- `Badge`: soft tinted rounded-md labels (success, warning, danger, accent, neutral).
- `AreaChart`: a fine accent line over a soft fill, for trends.

## Shell

- Sidebar 248 px: workspace row (Univair mark + « Univair Management »), the
  Client/Admin segmented control for staff (like Mercury's Banking/Books), nav
  rows 36 px with 18 px icons, section labels, help and the team at the bottom.
- Top bar 64 px: search (« Rechercher ou aller à… », ⌘K) on the left, the main
  action as an outlined accent pill (« Demander un vol » / « Planifier un vol »),
  notifications, avatar.
- Phones: compact top bar, bottom tab bar on white with the active tab in accent.

## Writing

Québec French first; sentence case; short labels; amounts as « 1 234,56 $ ».
