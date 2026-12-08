---
title: MCP fallbacks
always: true
description: When an MCP server's tools fail to load, use the CLI or API fallback named here and keep going; never stop the work or invent a workaround
---

# MCP fallbacks

An MCP server is a convenience, never the only way to do a job. At a member app's launch the Better Stack MCP tools failed to
load and the uptime monitors waited on them. Every capability an agent reaches through MCP has a command that does the
same thing with the same definition:

| MCP server                     | Fallback when its tools do not load                                                     |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| Better Stack (uptime monitors) | `stackra-uptime plan`, then `stackra-uptime apply --dry-run`, `apply` or `list`          |
| Linear                         | the commands the Linear rule names                                                       |
| GitHub                         | `gh`                                                                                     |
| Cloudflare                     | `wrangler`                                                                               |

`stackra-uptime` is the binary of `@stackra/infra-observability`. Where the app does not depend on it, run it at the
`catalog:stackra` version without installing it:

```bash
pnpm --package=@stackra/infra-observability@<catalog:stackra version> dlx stackra-uptime plan
infisical run --path=/ops -- pnpm --package=@stackra/infra-observability@<version> dlx stackra-uptime apply
```

- Say in one line that the MCP tools did not load and which fallback you used, then carry on.
- The fallback applies the same definition: `stackra-uptime` builds each monitor from `observability.uptime` in
  `runway.yaml`, exactly as the infrastructure stack and the MCP path do, so nothing drifts.
- Tokens come from the vault into the command's environment (`infisical run`), never from a file in the repository,
  never as an argument, never printed.

## See Also

- The `@stackra/infra-observability` README, "Uptime monitors without the MCP tools"
