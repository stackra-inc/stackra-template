<!--
Stackra file contract:
Purpose: what lives under services/ in a product repository made by `stackra create --profile full`, and how to add a service.
Boundary: orientation only; the example service's own README shows the pattern, and the framework is the Stackra docs.
Runtime: none (documentation)
Governing contract: Stackra ADR 0515 (the starter's full profile)
-->

# services

The services of this repository, one folder each, named `@<scope>/service-<name>`. A service hosts
modules; its actions, queries and models are the behaviour, and `stackra gen` derives the routes,
the wiring and the typed clients from them. Services never import each other: they use each other's
generated clients and events.

| Service   | What it is                                                                                     |
| --------- | ---------------------------------------------------------------------------------------------- |
| `example` | the example service: its `notes` module is the pattern to copy; rename or delete it when ready |

Add a service with the pinned Stackra CLI:

```sh
pnpm new service <name> --scope @<scope> --area <public|app|admin|platform>
```

It writes the service's `package.json`, `stackra.config.ts`, `runway.yaml`, configs and docs, and
nothing under `src/`: modules go in `src/modules/<key>/`. `services/example/README.md` walks through
the example; the [Stackra docs](https://docs.stackra.figentra.com) cover the rest.
