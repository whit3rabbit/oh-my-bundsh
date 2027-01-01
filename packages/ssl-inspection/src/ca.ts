/**
 * A certificate authority of our own, and certificates for the hosts that programs connect to. It uses only `node:crypto`
 * and `node:tls`, and runs no program.
 *
 * `memory` keeps the key in memory. Programs need the public certificate as a file, so that goes into a folder of this
 * process, `run-<pid>-<random>`, which goes with it. `saved` keeps the key in `ca/`, which all processes share, so every
 * look at it has to expect that another one replaced or deleted it.
 */
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, X509Certificate, type KeyObject } from 'node:crypto'
import { lstatSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { isIP } from 'node:net'
import { join } from 'node:path'
import { createSecureContext, rootCertificates, type SecureContext } from 'node:tls'
import { isPrivate, privateFolder, writePrivate } from './files.ts'
import type { CaInfo, KeyMode } from './shared.ts'
import { bare } from './view.ts'

const DAY_MS = 86_400_000
const CA_DAYS = 365
const LEAF_DAYS = 7
/** A clock that is a little behind must not refuse a new certificate. */
const CLOCK_SKEW_MS = 5 * 60_000
const MAX_LEAVES = 512
const CERTIFICATE = 'ca-cert.pem'
const BUNDLE = 'ca-bundle.pem'
/** Holds the certificate too, so that the two always belong together. */
const KEY = 'ca-key.pem'

// The few parts of ASN.1 DER that a certificate needs.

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

/** A positive number: without zeros in front, except one that keeps the sign bit clear. */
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

/** RFC 5280 wants the short form up to 2049 and the long one after. */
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

/** Bit 0 is the highest of the first byte. */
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
  // Positive and not zero.
  bytes[0] = (bytes[0]! & 0x7f) | 0x01
  return bytes
}

function toPem(label: string, der: Buffer): string {
  const b64 = der.toString('base64')
  const lines: string[] = []
  for (let i = 0; i < b64.length; i += 64) lines.push(b64.slice(i, i + 64))
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`
}

/** The 4 or 16 bytes of an address. */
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

function sanEntry(host: string): Buffer {
  const ip = ipBytes(host)
  if (ip) return tlv(0x87, ip)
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

/** The subject of a certificate as its bytes are, because what it signs has to name it in exactly this way. */
function readSubject(x509: X509Certificate): Buffer {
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
  // The version may be missing.
  if (cert[pos] === 0xa0) pos = readTlv(cert, pos).end
  // Serial number, algorithm, issuer and validity come before it.
  for (let i = 0; i < 4; i++) pos = readTlv(cert, pos).end
  const subject = readTlv(cert, pos)
  return Buffer.from(cert.subarray(subject.start, subject.end))
}

interface Authority {
  privateKey: KeyObject
  pem: string
  x509: X509Certificate
  subject: Buffer
  keyId: Buffer
  leafKey: string
  leafSpki: Buffer
}

function authority(privateKey: KeyObject, pem: string): Authority {
  const x509 = new X509Certificate(pem)
  const leaf = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  return {
    privateKey, pem, x509, subject: readSubject(x509), keyId: keyIdOf(spkiOf(createPublicKey(privateKey))),
    // One key for all hosts: whoever has the memory of this process has the other one as well.
    leafKey: leaf.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, leafSpki: spkiOf(leaf.publicKey),
  }
}

function create(): Authority {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const spki = spkiOf(publicKey)
  const name = distinguishedName(`BunDSH SSL inspection (${randomBytes(4).toString('hex')})`, 'Oh My BunDSH')
  const now = Date.now()
  return authority(privateKey, signCertificate(seq(
    tlv(0xa0, smallInt(2)), // Version 3
    int(randomSerial()),
    ECDSA_WITH_SHA256,
    name,
    seq(x509Time(new Date(now - CLOCK_SKEW_MS)), x509Time(new Date(now + CA_DAYS * DAY_MS))),
    name,
    spki,
    tlv(0xa3, seq(
      extension('2.5.29.19', seq(bool(true), smallInt(0)), true), // Basic constraints: an authority, with none below it
      extension('2.5.29.15', keyUsageBits([5, 6]), true), // Key usage: signs certificates and revocation lists
      extension('2.5.29.14', octStr(keyIdOf(spki))), // Subject key identifier
    )),
  ), privateKey))
}

const pemOf = ({ privateKey, pem }: Authority): string => `${String(privateKey.export({ type: 'pkcs8', format: 'pem' }))}${pem}`

/** Undefined when it is damaged or about to expire. */
function parse(text: string): Authority | undefined {
  try {
    const pem = text.slice(text.indexOf('-----BEGIN CERTIFICATE-----'))
    const x509 = new X509Certificate(pem)
    const privateKey = createPrivateKey(text)
    if (!x509.ca || !x509.checkPrivateKey(privateKey) || Date.parse(x509.validTo) <= Date.now() + DAY_MS) return undefined
    return authority(privateKey, pem)
  } catch {
    return undefined
  }
}

function runs(pid: number): boolean {
  try { return process.kill(pid, 0) } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM' }
}

interface Leaf { cert: string; key: string; context: SecureContext; expires: number }

export class CertificateAuthority {
  private own: Authority | undefined
  private mode: KeyMode = 'memory'
  private readonly leaves = new Map<string, Leaf>()
  /** Which file `own` was read from, to notice when another process replaces it. */
  private seen = ''
  private readonly runFolder: string
  private readonly savedFolder: string
  private readonly keyPath: string
  private leafHash: string | undefined
  private lastFollowAt = 0
  private readonly FOLLOW_MS = 2_000
  private onExternalChange: (() => void) | undefined

  setChangeListener(listener: (() => void) | undefined): void {
    this.onExternalChange = listener
  }

  constructor(private readonly directory: string) {
    this.runFolder = join(directory, `run-${process.pid}-${randomBytes(4).toString('hex')}`)
    this.savedFolder = join(directory, 'ca')
    this.keyPath = join(this.savedFolder, KEY)
  }

  private get folder(): string { return this.mode === 'saved' ? this.savedFolder : this.runFolder }

  info(): CaInfo | undefined {
    this.follow(true)
    if (!this.own) return undefined
    const { x509 } = this.own
    return {
      mode: this.mode, subject: x509.subject, fingerprint: x509.fingerprint256, notAfter: new Date(x509.validTo).toISOString(),
      certificatePath: join(this.folder, CERTIFICATE), bundlePath: join(this.folder, BUNDLE),
    }
  }

  /** Only the public half. */
  certificate(): string | undefined {
    this.follow(true)
    return this.own?.pem
  }

  /** The hash by which a Chromium browser accepts our certificates. The certificates of all hosts have the same key. */
  leafKeyHash(): string | undefined {
    if (!this.own) return undefined
    this.leafHash ??= createHash('sha256').update(this.own.leafSpki).digest('base64')
    return this.leafHash
  }

  /** Takes the one that is there, or makes one. A key never changes from one mode to the other: one that was in a file is no secret of the memory any more. */
  open(mode: KeyMode): void {
    this.follow(true)
    if (this.own && this.mode === mode) {
      // Somebody may have cleared away the files that programs need.
      this.use(this.own)
      return
    }
    this.close()
    this.mode = mode
    privateFolder(this.directory)
    this.clean()
    if (mode === 'memory') this.use(create())
    else {
      privateFolder(this.savedFolder)
      const saved = this.read()
      if (saved) this.use(saved)
      else {
        const made = create()
        const useless = lstatSync(this.keyPath, { throwIfNoEntry: false }) !== undefined
        // Another process may make one at the same moment. Then both use the first.
        const first = writePrivate(this.keyPath, pemOf(made), !useless)
        this.use(first ? made : this.read() ?? made)
      }
    }
  }

  /** Finds a saved one and writes nothing, so that the user can see and delete it without starting the proxy. */
  load(): void {
    if (this.own) return
    const saved = this.read()
    if (!saved) return
    this.mode = 'saved'
    this.own = saved
    this.seen = this.stamp()
  }

  /** Replaces the key, so that nothing accepts what the old one signed. */
  rotate(): void {
    const made = create()
    privateFolder(this.directory)
    if (this.mode === 'saved') {
      privateFolder(this.savedFolder)
      writePrivate(this.keyPath, pemOf(made))
    }
    this.use(made)
  }

  /** Forgets the key, and deletes its files. */
  remove(): void {
    this.close()
    rmSync(this.savedFolder, { recursive: true, force: true })
  }

  /** Forgets the key. A saved one stays in its file. */
  close(): void {
    this.own = undefined
    this.leafHash = undefined
    this.seen = ''
    this.lastFollowAt = 0
    this.leaves.clear()
    rmSync(this.runFolder, { recursive: true, force: true })
  }

  /** A certificate for one host, which is made again before it expires. */
  issue(name: string): Leaf {
    this.follow(false)
    if (!this.own) throw Object.assign(new Error('The certificate was deleted.'), { code: 'CA_DELETED' })
    const host = bare(name)
    const known = this.leaves.get(host)
    this.leaves.delete(host)
    if (known && known.expires > Date.now() + DAY_MS) {
      // The one that was used last goes last.
      this.leaves.set(host, known)
      return known
    }
    const { privateKey, pem, x509, subject, keyId, leafKey: key, leafSpki } = this.own
    const now = Date.now()
    const expires = Math.min(now + LEAF_DAYS * DAY_MS, Date.parse(x509.validTo))
    const cert = signCertificate(seq(
      tlv(0xa0, smallInt(2)), // Version 3
      int(randomSerial()),
      ECDSA_WITH_SHA256,
      subject,
      seq(x509Time(new Date(now - CLOCK_SKEW_MS)), x509Time(new Date(expires))),
      distinguishedName(host),
      leafSpki,
      tlv(0xa3, seq(
        extension('2.5.29.19', seq(), true), // Basic constraints: no authority
        extension('2.5.29.15', keyUsageBits([0]), true), // Key usage: digital signature
        extension('2.5.29.37', seq(oid('1.3.6.1.5.5.7.3.1'))), // Extended key usage: a server
        extension('2.5.29.35', seq(tlv(0x80, keyId))), // Authority key identifier
        extension('2.5.29.17', seq(sanEntry(host))), // Subject alternative name
      )),
    ), privateKey)
    const leaf = { cert, key, context: createSecureContext({ cert: cert + pem, key }), expires }
    this.leaves.set(host, leaf)
    if (this.leaves.size > MAX_LEAVES) this.leaves.delete(this.leaves.keys().next().value!)
    return leaf
  }

  private use(own: Authority): void {
    this.leaves.clear()
    this.leafHash = undefined
    this.own = own
    privateFolder(this.folder)
    writePrivate(join(this.folder, CERTIFICATE), own.pem)
    // Some programs take one file in the place of all others, so it also has those that everybody trusts.
    writePrivate(join(this.folder, BUNDLE), `${rootCertificates.join('\n')}\n${own.pem}`)
    this.seen = this.stamp()
    this.lastFollowAt = Date.now()
  }

  /** The saved key, unless others could have read it, which makes it worthless. */
  private read(): Authority | undefined {
    if (!lstatSync(this.keyPath, { throwIfNoEntry: false }) || !isPrivate(this.keyPath)) return undefined
    return parse(readFileSync(this.keyPath, 'utf8'))
  }

  private stamp(): string {
    if (this.mode !== 'saved') return ''
    const info = statSync(this.keyPath, { throwIfNoEntry: false })
    return info ? `${info.ino} ${info.mtimeMs}` : 'gone'
  }

  /** Another process may have replaced or deleted the saved key. Then this one must not go on with the old one. */
  private follow(force = true): void {
    if (!this.own || this.mode !== 'saved') return
    const nowTime = Date.now()
    if (!force && nowTime - this.lastFollowAt < this.FOLLOW_MS) return
    this.lastFollowAt = nowTime
    const now = this.stamp()
    if (now === this.seen) return
    this.seen = now
    this.leafHash = undefined
    this.leaves.clear()
    this.own = now === 'gone' ? undefined : this.read()
    this.onExternalChange?.()
  }

  /** What processes left that were killed. A container can share this folder and not our process numbers, so only old ones go. */
  private clean(): void {
    for (const name of readdirSync(this.directory)) {
      const pid = /^run-(\d+)-[\da-f]{8}$/u.exec(name)?.[1]
      if (pid === undefined || runs(Number(pid))) continue
      const path = join(this.directory, name)
      const info = lstatSync(path, { throwIfNoEntry: false })
      if (info?.isDirectory() && info.mtimeMs < Date.now() - DAY_MS) rmSync(path, { recursive: true, force: true })
    }
  }
}
