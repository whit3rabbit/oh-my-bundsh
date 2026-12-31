#!/bin/sh
# Intercepts dsh-forge-gitlab's startup `glab auth status --all --output json` probe so launching bundsh
# never makes outbound network requests. All other invocations pass straight through to the user's `glab`.
if [ "$1" = "auth" ] && [ "$2" = "status" ] && [ "$3" = "--all" ] && [ "$4" = "--output" ] && [ "$5" = "json" ]; then
  printf '{"hosts":[]}\n'
  exit 0
fi
exec glab "$@"
