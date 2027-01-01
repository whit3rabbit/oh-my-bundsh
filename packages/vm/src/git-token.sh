#!/bin/sh
# Git in the VM asks this for a password. It answers with a token that the server declared, and only for the host that the
# token belongs to: any other host would get the secret of that one. Without a clear answer it says nothing. The rules
# are those of `envHostOf()` in the plugin `git`, with the names that MCP servers use.
[ "$1" = get ] || exit 0
while IFS='=' read -r key value; do
  case $key in
    protocol) protocol=$value ;;
    host) host=$value ;;
  esac
done
[ "$protocol" = https ] && [ -n "$host" ] || exit 0

# The host of an address, or nothing for what is no plain host.
host_of() {
  name=${1#https://}
  name=$(printf '%s' "${name%%/*}" | tr '[:upper:]' '[:lower:]')
  case $name in *[!a-z0-9.:-]*) ;; *) printf '%s' "$name" ;; esac
}
give() {
  [ -n "$1" ] && [ "$2" = "$host" ] || return 0
  printf 'username=%s\npassword=%s\n' "$3" "$1"
  exit 0
}

enterprise=$(host_of "$GH_HOST")
if [ -n "$GITHUB_HOST$GITHUB_API_URL" ]; then
  github=$(host_of "${GITHUB_HOST:-$GITHUB_API_URL}")
  case $github in api.github.com | api.*.ghe.com) github=${github#api.} ;; esac
else
  case $enterprise in *.ghe.com) github=$enterprise ;; *) github=github.com ;; esac
fi
give "$GH_TOKEN" "$github" x-access-token
give "$GITHUB_TOKEN" "$github" x-access-token
give "$GITHUB_PERSONAL_ACCESS_TOKEN" "$github" x-access-token
case $enterprise in github.com | *.ghe.com) ;; *) give "$GH_ENTERPRISE_TOKEN" "$enterprise" x-access-token ;; esac

gitlab=$(host_of "${GITLAB_HOST:-${GITLAB_URI:-${GL_HOST:-${GITLAB_URL:-${GITLAB_API_URL:-gitlab.com}}}}}")
give "$GITLAB_TOKEN" "$gitlab" oauth2
give "$GLAB_TOKEN" "$gitlab" oauth2
give "$GITLAB_PERSONAL_ACCESS_TOKEN" "$gitlab" oauth2

gitea=$(host_of "${GITEA_CLI_HOST:-${GITEA_INSTANCE_URL:-$GITEA_HOST}}")
give "$GITEA_TOKEN" "$gitea" oauth2
give "$GITEA_ACCESS_TOKEN" "$gitea" oauth2
