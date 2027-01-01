/** What the VM is made of. Both the plugin, which downloads these files, and the runner, which opens them, check them. */
const UNKERNEL = 'https://github.com/pithings/unkernel/releases/download/v0.3.0-261211-8c60aa6'

/** Debian's archive of every version that it ever had. Its ordinary servers drop an old one with the next update. */
const DEBIAN = 'https://snapshot.debian.org/archive/debian/20261231T000000Z/pool/main'

export interface Pin { url: string; sha256: string; bytes: number }

/** Opened at each start. */
export const KERNEL = 'unkernel.wasm'
export const DISTRO = 'debian.erofs'
/** Needed only once, to make the disk that every server starts from. */
export const NODE = 'node.tar.gz'
export const UV = 'uv.tar.gz'
/** Git, and the three libraries that the system lacks for it. The hashes are those that Debian signs. */
export const GIT = ['git.deb', 'libcurl3t64-gnutls.deb', 'libngtcp2-16.deb', 'libngtcp2-crypto-gnutls8.deb'] as const

export const PINS: Readonly<Record<string, Pin>> = {
  [KERNEL]: { url: `${UNKERNEL}/unkernel.wasm`, sha256: '462be42ae29e3b0797dbb49fd55bf1a092d8b7f31c4dcd781c42038edd52d61b', bytes: 13_346_400 },
  [DISTRO]: { url: `${UNKERNEL}/debian.erofs`, sha256: '15c80aff5089bf6cbcd82964bcecafa1bea5086aa526170bcbd4974b947cdf78', bytes: 77_791_232 },
  [NODE]: { url: 'https://nodejs.org/dist/v26.15.1/node-v26.15.1-linux-arm64.tar.gz', sha256: '445cbe20f8dd106dabd470c81bcb0f7758684dac81dc2b68dffcb8af6de927b5', bytes: 63_387_939 },
  [UV]: { url: 'https://github.com/astral-sh/uv/releases/download/0.14.0/uv-aarch64-unknown-linux-gnu.tar.gz', sha256: '8c02faed8eca1fba99194a9ee56c4795ff78d894bb28559cc2898257d7a88fef', bytes: 16_372_297 },
  [GIT[0]]: { url: `${DEBIAN}/g/git/git_2.47.3-0%2Bdeb13u1_arm64.deb`, sha256: '8c6b1e96b226211260d7814472215a8a1ed38ee37400c421d454391c1807cb5a', bytes: 8_665_568 },
  [GIT[1]]: { url: `${DEBIAN}/c/curl/libcurl3t64-gnutls_8.14.1-2%2Bdeb13u7_arm64.deb`, sha256: '313b1cc327ea0233b15e601f267c13a4922839fed8758eb0283553d335e4a0aa', bytes: 354_256 },
  [GIT[2]]: { url: `${DEBIAN}/n/ngtcp2/libngtcp2-16_1.11.0-1%2Bdeb13u1_arm64.deb`, sha256: '1ced2874229e4a503060c244730baf75e61b1d5444472b10e5022f1594f4ab88', bytes: 121_080 },
  [GIT[3]]: { url: `${DEBIAN}/n/ngtcp2/libngtcp2-crypto-gnutls8_1.11.0-1%2Bdeb13u1_arm64.deb`, sha256: '4a220245385ec7222f4a20e444532808b90139b70ea9c7eeab179c927a27b37f', bytes: 28_404 },
}

/** The prepared disk. It is there only once the preparation succeeded. */
export const TEMPLATE = 'template.img'
/** One disk for each package that a server comes from. */
export const SERVERS = 'servers'
