# Conqueror CLI

Run Conqueror from the terminal with an API key. It's built for agents and scripts that can't complete an OAuth MCP sign-in: DeepSeek, nanoclaw, cron jobs, n8n, CI.

```sh
npx @conquerorapp/cli login            # paste a key from Conqueror → Developers → API keys
npx @conquerorapp/cli list_projects
npx @conquerorapp/cli research_keywords --projectId p_123 --seeds "seo tools,rank tracker"
```

Install it globally to get the `conqueror` command:

```sh
npm i -g @conquerorapp/cli
conqueror tools
```

## Authentication

Create a key in Conqueror under **Developers → API keys**. A key acts as you, inside the workspace you created it in, and stops working if you revoke it or leave the workspace.

- `CONQUEROR_API_KEY`: the key. Use this in cron, n8n and CI. It overrides a saved login.
- `CONQUEROR_URL`: your instance, for self-hosted Conqueror. Defaults to `https://winwith.conquerorapp.com`.
- `conqueror login`: verifies a key and saves it to `~/.config/conqueror/config.json` (mode 600).

## Commands

| Command                          | What it does                                |
| -------------------------------- | ------------------------------------------- |
| `conqueror tools`                | List every tool                             |
| `conqueror tools <tool>`         | Show a tool's description and arguments     |
| `conqueror <tool> --arg value …` | Run a tool (also `conqueror call <tool> …`) |
| `conqueror whoami`               | Show the user and workspace the key acts as |
| `conqueror login` / `logout`     | Save or forget a key                        |

The tool list comes from the server, so new Conqueror tools appear without a CLI update.

## Arguments

- Flags use the tool's argument names, in camelCase or kebab-case: `--projectId` or `--project-id`.
- Numbers and booleans are typed from the tool's schema: `--limit 20`, `--includeSerp true`.
- Arrays take commas or a repeated flag: `--seeds "a,b"` or `--seeds a --seeds b`.
- `--input '<json>'` passes every argument as JSON. `--input -` reads it from stdin. Flags override fields from `--input`.
- `--json` prints the structured result as JSON instead of text.

## Exit codes

`0` success · `1` the tool or request failed · `2` usage or authentication error.

## Examples

```sh
# Cron: weekly rank report into a file
0 8 * * 1  CONQUEROR_API_KEY=cq_… npx -y @conquerorapp/cli get_rank_tracker --projectId p_123 > ~/ranks.txt

# Pipe JSON in, JSON out
echo '{"projectId":"p_123","seeds":["seo audit"]}' | conqueror research_keywords --input - --json | jq '.results[0]'
```

n8n works either way: an **Execute Command** node running the CLI, or the **MCP Client Tool** node pointed at `https://winwith.conquerorapp.com/mcp` with header auth `Authorization: Bearer cq_…`.
