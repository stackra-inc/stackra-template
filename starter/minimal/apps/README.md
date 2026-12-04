<!--
Stackra file contract:
Purpose: what lives under apps/ in an app made by `stackra create` (minimal and internal profiles): its web console, why it is here, and where to read more.
Boundary: orientation only; the console's own files say how it works, and the framework is the Stackra docs.
Runtime: none (documentation)
Governing contract: Stackra ADR 0515 (the starter's minimal and internal profiles)
-->

# apps

The app members of this repository. There is one:

| App       | What it is                                                              |
| --------- | ----------------------------------------------------------------------- |
| `console` | the web console: the panel shell that renders what the services declare |

`apps/console` is this app's web console, shipped as source for now, so `pnpm dev` runs it on this
machine. Stackra plans to serve the console from a published shell instead
(`stackra dev --surface console`); once it does, this folder is no longer needed.

The pinned Stackra CLI adds services and packages to this repository (`pnpm new`), not apps. The
[Stackra docs](https://docs.stackra.figentra.com) say which app kinds there are and how each is
made.
