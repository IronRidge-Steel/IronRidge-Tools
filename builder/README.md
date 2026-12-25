# IronRidge 3D Builder + Quote page

Static site (GitHub Pages, `IronRidge-Tools` repo, under `/builder/`). No backend, no prices in the code.

- `index.html`: 3D builder (Three.js 0.170 from jsDelivr), controls for every option
- `quote.html`: formal quote from the same URL params, no builder controls
- `js/config.js`: switches: `PRICE_MODE` (`stub` | `live`), `PRICE_ENDPOINT`, `ACCEPT_WEBHOOK`, certification text
- `js/price-stub.js`: **TEMPORARY** fake fixture (12,345.00 etc.). Delete it when the engine's `POST /price` is live
- `js/finance.js`: the quote page's financing calculator. It's the one deliberate exception to "no money math":
  loan estimates at HFS's published "as low as" rates (`CONFIG.FINANCE`, which Hermes keeps current). If /price
  sends `financing.hfs.estimates [{term_years, apr_pct, monthly}]`, those are shown instead and nothing is computed
- `js/constraints.js`: CCI physical rules (vertical at 35 ft+, lift note, roof = frame + 1 ft, door fit)

Local preview: `python -m http.server 8765 --directory Builder3D`, then open http://localhost:8765/

## URL format (for Sam)

Builder: `.../builder/?<params>`. Quote: `.../builder/quote.html?<same params>`.

| Param | Values | Default |
|---|---|---|
| `w` | width ft, 12–100 | 24 |
| `l` | building / frame length ft, 20–100, rounds to 5. Roof is 1 ft longer | 30 |
| `h` | side height ft, 6–20 | 10 |
| `roof` | `reg` \| `boxed` \| `vert` (35 ft+ wide is forced to `vert`) | `vert` |
| `enc` | shortcut for all four walls: `open` \| `partial` \| `closed` | |
| `wf` `wb` `wl` `wr` | front end / back end / left side / right side: `o` \| `p` \| `c` | `c` |
| `op` | openings, comma-separated `TYPE:WALL:SIZE[:POS]` | none if `w` is given |
| `rc` `wc` `tc` | roof / wall / trim color (CCI chart slug, below) | pewter-gray / white / pewter-gray |
| `wn` | wainscot color (two-tone, bottom 3 ft). Empty = none | |
| `ga` | `14` \| `12` | 14 |
| `region` | `NC` \| `PA` | NC |
| `slab` | `1` = concrete slab | 0 |
| `ori` | `side` = side faces the road (default: gable end) | |
| `zip`, `promo` | passed to the price engine | |
| `mfr` | manufacturer slug, e.g. `cci`. Empty = engine's default for the ZIP | |
| `cert` | certification tier id from the engine's `cert_options`. Empty = tier included for the ZIP | |

Openings, `TYPE:WALL:SIZE[:POS]`:
- TYPE: `R` roll-up, `W` walk-in, `N` window, `F` frameout
- WALL: `F` front end, `B` back end, `L` left side, `R` right side
- SIZE: roll-ups and frameouts in **feet** (`10x10`); walk-ins and windows in **inches** (`36x80`, `30x30`)
- POS: optional center position in ft from the wall's left edge (seen from outside). Leave it off and doors space themselves evenly.

Example: `?w=30&l=50&h=12&roof=vert&op=R:F:10x10,R:F:10x10,W:R:36x80,N:R:30x30&rc=black&wc=white&tc=black&wn=black&region=NC`

Color slugs: vintage-burgundy, king-blue, cardinal-red, true-burgundy, white, clay, black, brown, tan,
pewter-gray, sandstone, barn-red, beige, slate-blue, evergreen, quaker-gray.

## POST /price payload

The URL keys above, plus `openings` (parsed array: `type, wall, width_ft, height_ft, pos_ft`), `region`, `zip`,
`promo_code`. The page reads (confirmed with Hermes 2026-12-07):

- `total`, `deposit`, `balance_due`, `line_items[]`, `concrete_option`, `valid_until`, `render_urls[]`
- `deposit_pct`: the manufacturer's deposit % (CCI 17%; other lines differ, and Sam picks the manufacturer by
  state). It's shown in the deposit label. The engine computes the deposit, not the page
- The payment schedule is just deposit now + balance at install. A scheduling-time payment is left for the rep
  to cover at order (Shane, 2026-12-07), so the page does not show one
- `financing`: `{ <key>: { label, monthly?, term_months?, note? } }`. `monthly` is optional, and the page never
  invents one
- `mfr`: echoed back. The page never shows a manufacturer name (no `mfr_label`, a policy call)
- `cert_options: [{ id, label, wind_mph, snow_psf, included, price_delta, price_note? }]` + `cert_selected`.
  `price_delta` is in dollars from the engine; `null` + `price_note` = selectable, no live price. An upgrade comes
  back as its own `line_items` entry. An invalid `cert` falls back to the included tier with a message, and the
  page rewrites the link. Without `cert_options`, the page shows the static region chip from `config.js`
- `messages: [{ level: info|warn|error, text }]`: shown in the page's notes list

Openings that would overlap are slid into free space (with a note), or left off when there's no room, so the
page never draws or quotes an impossible building.
