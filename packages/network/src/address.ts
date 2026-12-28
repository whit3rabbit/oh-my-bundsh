/** Addresses as the system keeps them, as text. */

/** An address of 4 or 16 bytes. One of IPv4 inside IPv6 becomes IPv4. */
export function toAddress(bytes: Uint8Array): string {
  if (bytes.length === 4) return bytes.join('.')
  if (bytes.subarray(0, 10).every(byte => byte === 0) && bytes[10] === 0xff && bytes[11] === 0xff) return bytes.subarray(12).join('.')
  const groups = Array.from({ length: 8 }, (_, index) => (bytes[index * 2]! << 8 | bytes[index * 2 + 1]!).toString(16))
  // `URL` writes the short form.
  return new URL(`http://[${groups.join(':')}]`).hostname.slice(1, -1)
}
