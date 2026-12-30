/**
 * A certificate authority of our own, and the certificates it signs for the hosts that clients ask for. It uses only what
 * Bun has, so it starts no program and needs no package.
 *
 * By default its key exists only in memory. Clients still need its public certificate as a file, so each running bundsh
 * has a folder for that. When the user saves the authority, all of them share one, in a single file with its key, so that
 * nobody can read a key that does not belong to the certificate.
 */
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, X509Certificate, type KeyObject } from 'node:crypto'
import { lstatSync, readdirSync, rmSync } from 'node:fs'
import { isIP } from 'node:net'
import { hostname } from 'node:os'
import { join } from 'node:path'
import * as tls from 'node:tls'
import { createFile, ownFolder, readOwnFile, replaceFile } from './files.ts'
import type { CaInfo } from './shared.ts'

export const CA_NAME = 'BunDSH Local Inspection CA'
const MAX_LEAVES = 512
const CA_DAYS = 365
const LEAF_DAYS = 7
const CLOCK_SKEW_MS = 5 * 60_000
const DAY_MS = 86_400_000

const KEY_FILE = 'ca-key.pem'
const CERT_FILE = 'ca-cert.pem'
const BUNDLE_FILE = 'ca-bundle.pem'

/** Not its name, because the path ends up in the environment of programs. */
const COMPUTER = createHash('sha256').update(hostname()).digest('hex').slice(0, 12)

// As much of ASN.1 (DER) as a certificate needs.

function derLength(length: number): Buffer {
  if (length < 0x80) return Buffer.from([length])
  const bytes: number[] = []
  for (let remaining = length; remaining > 0; remaining >>>= 8) bytes.unshift(remaining & 0xff)
  return Buffer.from([0x80 | bytes.length, ...bytes])
}

function tlv(tag: number, ...parts: readonly Buffer[]): Buffer {
  const body = parts.length === 1 ? parts[0]! : Buffer.concat(parts)
  return Buffer.concat([Buffer.from([tag]), derLength(body.length), body])
}

const seq = (...parts: readonly Buffer[]): Buffer => tlv(0x30, ...parts)
const set = (...parts: readonly Buffer[]): Buffer => tlv(0x31, ...parts)
const octStr = (bytes: Buffer): Buffer => tlv(0x04, bytes)
const bitStr = (bytes: Buffer, unusedBits = 0): Buffer => tlv(0x03, Buffer.from([unusedBits]), bytes)
const bool = (value: boolean): Buffer => tlv(0x01, Buffer.from([value ? 0xff : 0x00]))
const utf8 = (text: string): Buffer => tlv(0x0c, Buffer.from(text, 'utf8'))

/** Encodes a positive integer DER buffer, trimming redundant leading zeros and keeping the sign bit clear. */
function int(raw: Buffer): Buffer {
  let start = 0
  while (start < raw.length - 1 && raw[start] === 0) start++
  const trimmed = raw.subarray(start)
  return tlv(0x02, (trimmed[0]! & 0x80) !== 0 ? Buffer.concat([Buffer.from([0]), trimmed]) : trimmed)
}

function smallInt(value: number): Buffer {
  return int(Buffer.from([value]))
}

function oid(dotted: string): Buffer {
  const parts = dotted.split('.').map(Number)
  const out: number[] = [parts[0]! * 40 + parts[1]!]
  for (const part of parts.slice(2)) {
    const encoded: number[] = [part & 0x7f]
    for (let remaining = Math.floor(part / 128); remaining > 0; remaining = Math.floor(remaining / 128)) {
      encoded.unshift((remaining & 0x7f) | 0x80)
    }
    out.push(...encoded)
  }
  return tlv(0x06, Buffer.from(out))
}

/** RFC 5280: UTCTime through 2049, GeneralizedTime from 2050 onward. */
function x509Time(date: Date): Buffer {
  const iso = date.toISOString().replace(/[-:T]/gu, '').slice(0, 14) + 'Z'
  if (date.getUTCFullYear() < 2050) return tlv(0x17, Buffer.from(iso.slice(2), 'ascii'))
  return tlv(0x18, Buffer.from(iso, 'ascii'))
}

function distinguishedName(cn: string, org?: string): Buffer {
  const rdns: Buffer[] = []
  if (org) rdns.push(set(seq(oid('2.5.4.10'), utf8(org))))
  rdns.push(set(seq(oid('2.5.4.3'), utf8(cn.slice(0, 64)))))
  return seq(...rdns)
}

function extension(extOid: string, value: Buffer, critical = false): Buffer {
  return seq(oid(extOid), ...(critical ? [bool(true)] : []), octStr(value))
}

/** RFC 5280 KeyUsage BIT STRING: bit 0 is MSB of first content byte. */
function keyUsageBits(bits: readonly number[]): Buffer {
  const maxBit = Math.max(...bits)
  const byteCount = Math.floor(maxBit / 8) + 1
  const buf = Buffer.alloc(byteCount)
  for (const bit of bits) buf[Math.floor(bit / 8)]! |= 0x80 >>> (bit % 8)
  const unused = 7 - (maxBit % 8)
  return bitStr(buf, unused)
}

const ECDSA_WITH_SHA256 = seq(oid('1.2.840.10045.4.3.2'))

function randomSerial(): Buffer {
  const bytes = randomBytes(16)
  // Keep positive and non-zero with high bit cleared.
  bytes[0] = (bytes[0]! & 0x7f) | 0x01
  return bytes
}

function toPem(label: string, der: Buffer): string {
  const b64 = der.toString('base64')
  const lines: string[] = []
  for (let i = 0; i < b64.length; i += 64) lines.push(b64.slice(i, i + 64))
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`
}

/** Expands an IPv4 or IPv6 literal (including `::` and IPv4-mapped forms) to raw 4 or 16 network-order bytes. */
function ipBytes(address: string): Buffer | undefined {
  const family = isIP(address)
  if (family === 4) return Buffer.from(address.split('.').map(Number))
  if (family !== 6) return undefined
  const [head = '', tail] = address.split('::')
  const expandPart = (part: string): number[] => {
    if (!part) return []
    const out: number[] = []
    for (const token of part.split(':')) {
      if (token.includes('.')) {
        const v4 = token.split('.').map(Number)
        out.push((v4[0]! << 8) | v4[1]!, (v4[2]! << 8) | v4[3]!)
      } else {
        out.push(Number.parseInt(token, 16))
      }
    }
    return out
  }
  const left = expandPart(head)
  const right = tail !== undefined ? expandPart(tail) : []
  const missing = 8 - left.length - right.length
  if (missing < 0) return undefined
  const groups = [...left, ...new Array<number>(missing).fill(0), ...right]
  const buf = Buffer.alloc(16)
  for (let i = 0; i < 8; i++) buf.writeUInt16BE(groups[i]!, i * 2)
  return buf
}

function normalizeHost(raw: string): string {
  return raw.replace(/^\[|\]$/gu, '').replace(/\.$/u, '').toLowerCase()
}

function sanEntry(host: string): Buffer {
  const ip = ipBytes(host)
  if (ip) return tlv(0x87, ip)
  // The name in a handshake is whatever the client sent.
  if (!/^[a-z\d_*-][a-z\d._*-]{0,252}$/u.test(host)) throw new Error('Not a host name')
  return tlv(0x82, Buffer.from(host, 'ascii'))
}

function signCertificate(tbs: Buffer, issuerKey: KeyObject): string {
  const signature = sign('sha256', tbs, issuerKey)
  return toPem('CERTIFICATE', seq(tbs, ECDSA_WITH_SHA256, bitStr(signature)))
}

function spkiOf(publicKey: KeyObject): Buffer {
  return publicKey.export({ type: 'spki', format: 'der' }) as Buffer
}

function keyIdOf(spki: Buffer): Buffer {
  return createHash('sha1').update(spki).digest()
}

function spkiSha256Of(spki: Buffer): string {
  return createHash('sha256').update(spki).digest('base64')
}

interface CaState {
  saved: boolean
  privateKey: KeyObject
  certPem: string
  x509: X509Certificate
  issuerDn: Buffer
  ski: Buffer
  spkiSha256: string
}

function makeCa(saved: boolean): CaState {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const spki = spkiOf(publicKey)
  const ski = keyIdOf(spki)
  const shortId = randomBytes(4).toString('hex')
  const dn = distinguishedName(`${CA_NAME} (${shortId})`, 'Oh My BunDSH')
  const now = Date.now()
  const notBefore = new Date(now - CLOCK_SKEW_MS)
  const notAfter = new Date(now + CA_DAYS * DAY_MS)

  const tbs = seq(
    tlv(0xa0, smallInt(2)), // v3
    int(randomSerial()),
    ECDSA_WITH_SHA256,
    dn,
    seq(x509Time(notBefore), x509Time(notAfter)),
    dn,
    spki,
    tlv(0xa3, seq(
      extension('2.5.29.19', seq(bool(true), smallInt(0)), true), // BasicConstraints CA:TRUE, pathLen:0
      extension('2.5.29.15', keyUsageBits([5, 6]), true), // keyCertSign, cRLSign
      extension('2.5.29.14', octStr(ski)), // SubjectKeyIdentifier
    )),
  )
  const certPem = signCertificate(tbs, privateKey)
  const x509 = new X509Certificate(certPem)
  return { saved, privateKey, certPem, x509, issuerDn: dn, ski, spkiSha256: spkiSha256Of(spki) }
}

/** Extracts the raw Subject DN bytes from an existing DER-encoded X.509 certificate's TBSCertificate. */
function readSubjectDnFromCert(x509: X509Certificate): Buffer {
  // Parse just enough DER to read TBSCertificate child #5 (subject).
  const readTlv = (buf: Buffer, offset: number): { start: number; content: number; end: number } => {
    let len = buf[offset + 1]!
    let content = offset + 2
    if ((len & 0x80) !== 0) {
      const octets = len & 0x7f
      len = 0
      for (let i = 0; i < octets; i++) len = len * 256 + buf[content + i]!
      content += octets
    }
    return { start: offset, content, end: content + len }
  }
  const cert = x509.raw
  const outer = readTlv(cert, 0)
  const tbs = readTlv(cert, outer.content)
  let pos = tbs.content
  // Optional version [0]
  if (cert[pos] === 0xa0) pos = readTlv(cert, pos).end
  // serial, sigAlg, issuer, validity -> next is subject
  for (let i = 0; i < 4; i++) pos = readTlv(cert, pos).end
  const subject = readTlv(cert, pos)
  return Buffer.from(cert.subarray(subject.start, subject.end))
}

function readCa(pem: string): CaState | undefined {
  try {
    const certPem = pem.slice(pem.indexOf('-----BEGIN CERTIFICATE-----'))
    const x509 = new X509Certificate(certPem)
    if (!x509.ca) return undefined
    const privateKey = createPrivateKey(pem)
    const publicKey = createPublicKey(privateKey)
    if (!x509.checkPrivateKey(privateKey)) return undefined
    const spki = spkiOf(publicKey)
    return {
      saved: true,
      privateKey,
      certPem,
      x509,
      issuerDn: readSubjectDnFromCert(x509),
      ski: keyIdOf(spki),
      spkiSha256: spkiSha256Of(spki),
    }
  } catch {
    return undefined
  }
}

/** Everything that this computer trusts already, so that a client that reads only our file can still reach what is not decrypted. */
function trusted(): string[] {
  const found = new Set<string>(tls.rootCertificates)
  for (const kind of ['default', 'system', 'extra'] as const) {
    try {
      for (const pem of tls.getCACertificates(kind)) found.add(pem.trim())
    } catch { /* Then the others must do. */ }
  }
  return [...found]
}

const nameOf = (x509: X509Certificate): string => /CN=([^\n]+)/u.exec(x509.subject)?.[1] ?? x509.subject
const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}

interface Leaf { cert: string; key: string; context: tls.SecureContext; until: number }

export class CertificateAuthority {
  private state: CaState | undefined
  private readonly leafKeys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  private readonly leafSpki = spkiOf(this.leafKeys.publicKey)
  private readonly leafKeyPem = this.leafKeys.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
  private readonly leaves = new Map<string, Leaf>()
  /** Of the saved one. */
  private readonly shared: string
  private readonly runs: string
  /** Of this process. The computer is in its name because containers can share the folder, but not their process numbers. */
  private readonly run: string
  private seen = ''

  /** `retired` gets the name of each saved authority that is not used any more, because the user may have told the system to trust it. */
  constructor(directory: string, private readonly retired: (name: string) => void = () => {}, private readonly now: () => number = Date.now) {
    this.shared = join(directory, 'ca')
    this.runs = join(directory, 'run')
    this.run = join(this.runs, `${COMPUTER}.${process.pid}.${randomBytes(4).toString('hex')}`)
  }

  info(): CaInfo | undefined {
    if (!this.state) return undefined
    const { saved, x509, spkiSha256 } = this.state
    const directory = saved ? this.shared : this.run
    return {
      saved, spkiSha256, name: nameOf(x509), fingerprint256: x509.fingerprint256, notAfter: new Date(x509.validTo).toISOString(),
      certPath: join(directory, CERT_FILE), bundlePath: join(directory, BUNDLE_FILE),
    }
  }

  /** The public certificate, never the key. */
  certPem(): string | undefined {
    return this.state?.certPem
  }

  /** Take the saved one, if there is one that is still good. */
  load(): boolean {
    const text = readOwnFile(join(this.shared, KEY_FILE))
    const found = text === undefined ? undefined : readCa(text)
    if (!found) return false
    if (Date.parse(found.x509.validTo) <= this.now() + DAY_MS) {
      this.retired(nameOf(found.x509))
      return false
    }
    this.use(found)
    this.publish()
    return true
  }

  ensure(saved: boolean): CaInfo {
    if (this.state?.saved === saved && Date.parse(this.state.x509.validTo) > this.now() + DAY_MS) return this.info()!
    if (saved && this.load()) return this.info()!
    return this.renew(saved)
  }

  /** A new authority. The certificates of the old one are worth nothing from then on. */
  renew(saved: boolean): CaInfo {
    const old = this.state
    const next = makeCa(saved)
    if (saved) {
      const text = `${next.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string}${next.certPem}`
      const path = join(this.shared, KEY_FILE)
      // Another bundsh may have made the first one just now. Then that one is for both.
      if (!old && createFile(path, text)) this.use(next)
      else if (!old && this.load()) return this.info()!
      else {
        replaceFile(path, text)
        this.use(next)
      }
    } else {
      this.use(next)
    }
    this.publish()
    if (old?.saved) {
      if (!saved) this.removeShared()
      this.retired(nameOf(old.x509))
    } else if (old && saved) {
      rmSync(this.run, { recursive: true, force: true })
    }
    return this.info()!
  }

  /** A certificate for this host, from the cache while it has a day left. */
  issue(rawHost: string): Leaf {
    this.follow()
    const { state } = this
    if (!state) throw new Error('There is no certificate authority')
    const host = normalizeHost(rawHost)
    const now = this.now()
    let leaf = this.leaves.get(host)
    // Set again below, so that the one that was not used for longest is the first.
    this.leaves.delete(host)
    if (!leaf || leaf.until - DAY_MS <= now) {
      const until = Math.min(now + LEAF_DAYS * DAY_MS, Date.parse(state.x509.validTo))
      const cert = this.sign(state, host, new Date(now - CLOCK_SKEW_MS), new Date(until))
      leaf = { cert, key: this.leafKeyPem, context: tls.createSecureContext({ cert, key: this.leafKeyPem }), until }
    }
    this.leaves.set(host, leaf)
    if (this.leaves.size > MAX_LEAVES) this.leaves.delete(this.leaves.keys().next().value!)
    return leaf
  }

  /** Forget it, and delete its files. */
  remove(): void {
    const old = this.state
    this.state = undefined
    this.leaves.clear()
    this.removeShared()
    rmSync(this.run, { recursive: true, force: true })
    if (old?.saved) this.retired(nameOf(old.x509))
  }

  /** bundsh stops. The saved one stays, and so do the files of others that still run. */
  dispose(): void {
    this.state = undefined
    this.leaves.clear()
    rmSync(this.run, { recursive: true, force: true })
  }

  private sign(state: CaState, host: string, from: Date, until: Date): string {
    return signCertificate(seq(
      tlv(0xa0, smallInt(2)), // v3
      int(randomSerial()),
      ECDSA_WITH_SHA256,
      state.issuerDn,
      seq(x509Time(from), x509Time(until)),
      distinguishedName(host),
      this.leafSpki,
      tlv(0xa3, seq(
        extension('2.5.29.19', seq(), true), // BasicConstraints CA:FALSE
        extension('2.5.29.15', keyUsageBits([0]), true), // digitalSignature
        extension('2.5.29.37', seq(oid('1.3.6.1.5.5.7.3.1'))), // ExtendedKeyUsage: serverAuth
        extension('2.5.29.35', seq(tlv(0x80, state.ski))), // AuthorityKeyIdentifier: keyIdentifier
        extension('2.5.29.17', seq(sanEntry(host))), // SubjectAlternativeName
      )),
    ), state.privateKey)
  }

  private use(state: CaState): void {
    this.state = state
    this.leaves.clear()
    if (state.saved) this.seen = this.stamp()
  }

  /** Another bundsh may have renewed the saved one, and clients read its new certificate. */
  private follow(): void {
    if (!this.state?.saved) return
    const stamp = this.stamp()
    if (stamp !== '' && stamp !== this.seen) this.load()
  }

  private stamp(): string {
    try {
      const { ino, mtimeMs } = lstatSync(join(this.shared, KEY_FILE))
      return `${ino} ${mtimeMs}`
    } catch {
      return ''
    }
  }

  private publish(): void {
    const { certPath, bundlePath, saved } = this.info()!
    if (!saved) {
      ownFolder(this.runs)
      this.sweep()
    }
    replaceFile(certPath, this.state!.certPem)
    replaceFile(bundlePath, `${trusted().join('\n')}\n${this.state!.certPem}`)
  }

  /** What a bundsh that crashed left. */
  private sweep(): void {
    for (const name of readdirSync(this.runs)) {
      const [, host, pid] = /^(.+)\.(\d+)\.[\da-f]{8}$/u.exec(name) ?? []
      if (host === COMPUTER && !alive(Number(pid))) rmSync(join(this.runs, name), { recursive: true, force: true })
    }
  }

  private removeShared(): void {
    for (const name of [KEY_FILE, CERT_FILE, BUNDLE_FILE]) rmSync(join(this.shared, name), { force: true })
  }
}
