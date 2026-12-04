# `.changeset/`

Pending [Changesets](https://github.com/changesets/changesets): one Markdown file per release note.
Changesets versions and publishes **packages** only (Stackra ADR 0025). Apps and services are not
versioned; they deploy by commit SHA (`privatePackages: { version: false, tag: false }`). A package
publishes, with provenance, once it flips `"private": false`. `access: restricted` is the default
for a package that says nothing: a product's packages are private unless one sets
`"publishConfig": { "access": "public" }` in its own `package.json`.

| File          | Holds                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------- |
| `config.json` | the Changesets config: `@changesets/changelog-git`, base branch `main`, restricted access |
| `<name>.md`   | one pending changeset: the packages it bumps (`patch`, `minor`, `major`) and the note     |

## Rules

- Add one with `pnpm changeset` in the same change as the code it describes; `pnpm changeset:status`
  lists what is pending.
- Versioning and publishing run in CI (`.github/workflows/release.yml`) on `main`, which opens the
  version pull request; a maintainer merges it. Do not run them locally.
- Never hand-edit a generated `CHANGELOG.md`: the version pull request writes it.
- `config.json` stays strict JSON: the Changesets CLI cannot read comments. Its `$schema` version
  follows the `@changesets/config` that `@changesets/cli` (catalog `release`) depends on.
