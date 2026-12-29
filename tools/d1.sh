#!/bin/bash
# Used by the workflows. Finds the database of the editor, or creates it with "create", and writes its id into editor/wrangler.jsonc of this copy.
set -euo pipefail
cd "$(dirname "$0")/../editor"
find_id() { npx wrangler d1 list --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const d=JSON.parse(s.slice(s.indexOf("["))).find(x=>x.name==="mountain-ai");console.log(d?d.uuid:"")})'; }
id=$(find_id)
if [ -z "$id" ] && [ "${1:-}" = create ]; then npx wrangler d1 create mountain-ai --jurisdiction eu < /dev/null; id=$(find_id); fi
[[ "$id" =~ ^[0-9a-f-]{36}$ ]] || { echo "::error::The database was not found. Does the Cloudflare token have the permission D1 Edit?"; exit 1; }
sed -i "s/00000000-0000-0000-0000-000000000000/$id/" wrangler.jsonc
