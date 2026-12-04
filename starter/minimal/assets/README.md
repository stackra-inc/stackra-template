<!--
Stackra file contract:
Purpose: what lives under assets/ in an app made by `stackra create` (minimal and internal profiles): its brand and language sources.
Boundary: orientation only; sources only, generated outputs are never committed. The framework is the Stackra docs.
Runtime: none (documentation)
Governing contract: Stackra ADR 0515 (the starter's minimal and internal profiles); ADR 0441 (the assets tree)
-->

# assets

This app's brand and language sources:

| Folder   | Holds                                                         |
| -------- | ------------------------------------------------------------- |
| `brand/` | your product's own marks and brand kit settings, sources only |
| `lang/`  | permission prompts and store strings, in every locale         |

Generated outputs (icons at every size, favicons, the web manifest) are never committed. A folder
for mobile icons, store listings or landing content is added when the app gets a mobile app or a
surface that reads it; the [Stackra docs](https://docs.stackra.figentra.com) cover each.

The Stackra mark in this app's README is not here: it is in `.github/assets/brand/`, beside its
notice.
