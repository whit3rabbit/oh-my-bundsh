/** What the disk that every server starts from gets, besides the system itself. */
import GIT_TOKEN from './git-token.sh' with { type: 'text' }

/**
 * Runs once, as root, with the downloaded files in /setup: Node.js, uv, then the packages of Git. These are unpacked and
 * not installed, because Git's own wishes for Perl only for commands such as `git send-email`.
 */
export const PREPARE = `set -e
tar -xzf "/setup/$1" -C /usr/local --strip-components=1 --no-same-owner
tar -xzf "/setup/$2" -C /usr/local/bin --strip-components=1 --no-same-owner
rm -f /usr/local/CHANGELOG.md /usr/local/README.md
shift 2
for package; do dpkg-deb -x "/setup/$package" /; done
ldconfig
mkdir -p /usr/local/lib/bundsh
printf '%s' "$GIT_TOKEN" > /usr/local/lib/bundsh/git-token
chmod 755 /usr/local/lib/bundsh/git-token
printf '%s' "$GIT_CONFIG_TEXT" > /etc/gitconfig`

/** There is no SSH in the VM, and no key for it. An address for SSH means the same repository over HTTPS. */
const overHttps = (host: string): string => `[url "https://${host}/"]
	insteadOf = git@${host}:
	insteadOf = ssh://git@${host}/
`

export const PREPARE_ENV = {
  GIT_TOKEN,
  GIT_CONFIG_TEXT: `[credential]
	helper = /usr/local/lib/bundsh/git-token
${['github.com', 'gitlab.com'].map(overHttps).join('')}`,
}

/** As the normal user, which the servers run as. */
export const CHECK = `set -e
[ "$(command -v node)" = /usr/local/bin/node ]
node --version; npm --version; uv --version; git --version
! ldd /usr/lib/git-core/git-remote-https | grep 'not found'`
