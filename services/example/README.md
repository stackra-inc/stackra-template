# @figentra/acme-service-example

An example service: rename it to the product's first service or delete it.

A plain-TypeScript service member (`tier:service`) in the programming model v3 shape (ADR 0294, 0295). Feature
modules go in `src/modules/<key>/` (imported as `#modules/<key>/...`, the rest of `src/` as `#src/...`), files
under `assets/` are `#assets/...` and the `./assets/*` export. `stackra gen` writes the wiring, the server entry
and the Encore app into `.stackra/`. Nobody writes `main.ts`.

## Call it locally

`stackra dev` signs you in. It accepts a dev token for the workspace's seeded dev user, and when this service boots
it gives that user the owner role at the scope root, so the `notes` actions answer instead of 401 or 403. Run
`pnpm dev`, then, in another terminal:

```sh
TOKEN=$(stackra dev token)
curl -X POST http://localhost:4000/app/notes \
  -H "authorization: Bearer $TOKEN" -H "content-type: application/json" \
  -d '{ "text": "first note" }'
curl http://localhost:4000/app/notes -H "authorization: Bearer $TOKEN"
```

This works on your machine only. A deployed service refuses dev tokens and never seeds the role. A token for another
user (`stackra dev token --user usr_…`) or for a tenant (`--scope … --scope-id …`) gets no role, so you can see a 403
too.
