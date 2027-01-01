/** What the VM is made of. Both the plugin, which downloads these files, and the runner, which opens them, check them. */
const UNKERNEL = 'https://github.com/pithings/unkernel/releases/download/v0.3.0-261211-8c60aa6'

export interface Pin { url: string; sha256: string; bytes: number }

/** Opened at each start. */
export const KERNEL = 'unkernel.wasm'
export const DISTRO = 'debian.erofs'
/** Needed only once, to make the disk that every server starts from. */
export const NODE = 'node.tar.gz'
export const UV = 'uv.tar.gz'

export const PINS: Readonly<Record<string, Pin>> = {
  [KERNEL]: { url: `${UNKERNEL}/unkernel.wasm`, sha256: '462be42ae29e3b0797dbb49fd55bf1a092d8b7f31c4dcd781c42038edd52d61b', bytes: 13_346_400 },
  [DISTRO]: { url: `${UNKERNEL}/debian.erofs`, sha256: '15c80aff5089bf6cbcd82964bcecafa1bea5086aa526170bcbd4974b947cdf78', bytes: 77_791_232 },
  [NODE]: { url: 'https://nodejs.org/dist/v26.15.1/node-v26.15.1-linux-arm64.tar.gz', sha256: '445cbe20f8dd106dabd470c81bcb0f7758684dac81dc2b68dffcb8af6de927b5', bytes: 63_387_939 },
  [UV]: { url: 'https://github.com/astral-sh/uv/releases/download/0.14.0/uv-aarch64-unknown-linux-gnu.tar.gz', sha256: '8c02faed8eca1fba99194a9ee56c4795ff78d894bb28559cc2898257d7a88fef', bytes: 16_372_297 },
}

/** The prepared disk. It is there only once the preparation succeeded. */
export const TEMPLATE = 'template.img'
/** One disk for each package that a server comes from. */
export const SERVERS = 'servers'
