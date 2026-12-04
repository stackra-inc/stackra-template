<!--
Stackra file contract:
Purpose: what lives under assets/ in a product repository made by `stackra create --profile full`: its brand, mobile, store, landing and language sources.
Boundary: orientation only; sources only, generated outputs are never committed. The framework is the Stackra docs.
Runtime: none (documentation)
Governing contract: Stackra ADR 0515 (the starter's full profile); ADR 0441 (the assets tree)
-->

# assets

This repository's brand, mobile, store, landing and language sources, by surface:

| Folder     | Holds                                                         |
| ---------- | ------------------------------------------------------------- |
| `brand/`   | your product's own marks and brand kit settings, sources only |
| `mobile/`  | icon, splash and notification icon sources for the mobile app |
| `store/`   | store listing text and privacy answers, per locale            |
| `landing/` | the landing surface's seed content                            |
| `lang/`    | permission prompts and store strings, in every locale         |

Generated outputs (icons at every size, splash screens, favicons, the web manifest, framed
screenshots) are never committed. The root `runway.yaml` names what reads each folder; the
[Stackra docs](https://docs.stackra.figentra.com) cover each.

The Stackra mark in this repository's README is not here: it is in `.github/assets/brand/`, beside
its notice.
