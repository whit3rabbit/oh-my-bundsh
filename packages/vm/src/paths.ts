/** Where a folder of this computer is in the VM: at the same path, so that a path in a tool call means the same file in both. */

/** Folders that the guest's own system needs. A folder mounted over one of them would break it, or be out of reach of its normal user. */
const RESERVED = /^\/(?:$|(?:bin|boot|data|dev|etc|lib|lib64|proc|root|run|sbin|sys|usr|var)(?:\/|$)|(?:home|tmp)\/?$|home\/user(?:\/(?:server|\.[^/]+))?\/?$)/u

export function guestPath(host: string): string {
  const drive = /^([a-z]):[\\/]/iu.exec(host)
  const path = drive ? `/${drive[1]?.toLowerCase()}/${host.slice(3).replaceAll('\\', '/')}` : host
  if (!path.startsWith('/')) throw new Error('its folder is not on a drive of this computer, which the VM does not support')
  if (RESERVED.test(path)) throw new Error(`its folder ${path} is at a place that the Linux system in the VM uses itself`)
  return path
}
