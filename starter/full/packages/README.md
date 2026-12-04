<!--
Stackra file contract:
Purpose: what lives under packages/ in a product repository made by `stackra create --profile full`, and how to add a package.
Boundary: orientation only; the example package's own README shows the pattern, and the framework is the Stackra docs.
Runtime: none (documentation)
Governing contract: Stackra ADR 0515 (the starter's full profile)
-->

# packages

The packages of this repository, one per `packages/<category>/<name>` folder, never one directly
under `packages/`. A package holds logic that services share and contributes a module the way a
service does.

| Package               | What it is                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| `application/example` | the example package, with its console, native and landing entries; rename or delete it when ready |

Add a package with the pinned Stackra CLI (its category folder must exist):

```sh
pnpm new package <name> --category <category> --scope @<scope>
```

It writes the package's `package.json`, `stackra.config.ts`, configs and docs, and nothing under
`src/`. The [Stackra docs](https://docs.stackra.figentra.com) cover the categories and the layout
once code arrives.
