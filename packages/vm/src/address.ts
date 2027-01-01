/** Which addresses a program in the VM may reach: public ones, and none of this computer. */
import { BlockList, isIPv4 } from 'node:net'
import { networkInterfaces } from 'node:os'

/** The special-purpose ranges of the IANA registry, multicast and the reserved rest. The VM has no IPv6. */
const SPECIAL = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) SPECIAL.addSubnet(net, bits)

const ownAddresses = (): string[] => Object.values(networkInterfaces()).flatMap(list => (list ?? []).map(({ address }) => address))

/** `host` is what the guest connects to, after the name was looked up. So a name that leads to a private address is refused too. */
export const mayReach = (host: string, own: readonly string[] = ownAddresses()): boolean =>
  isIPv4(host) && !SPECIAL.check(host) && !own.includes(host)
