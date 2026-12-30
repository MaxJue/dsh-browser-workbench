import { BlockList, isIP } from 'node:net'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import type { BrowserProxyConfig, Config, ResolvedConfig } from './types.ts'
import { fail } from './errors.ts'

const DEFAULT_UPLOAD_BYTES = 25 * 1024 * 1024
const DEFAULT_DOWNLOAD_BYTES = 100 * 1024 * 1024
const DEFAULT_ARTIFACT_BYTES = 256 * 1024 * 1024

function resolveBrowserProxy(config?: BrowserProxyConfig): ResolvedConfig['proxy'] {
  const mode = config?.mode ?? 'system'
  const server = config?.server?.trim()
  const bypass = config?.bypass?.trim()
  const username = config?.username?.trim()
  const password = config?.password

  if (mode !== 'custom') {
    // system 交由 Chromium 读取操作系统代理，direct 由启动参数明确禁用代理；
    // 两种模式都不能悄悄忽略自定义字段，否则排障时会误判实际出口。
    if (server || bypass || username || password) fail('POLICY_DENIED', `proxy ${mode} mode does not accept custom proxy fields`)
    return { mode }
  }

  if (!server) fail('POLICY_DENIED', 'custom proxy mode requires proxy.server')
  let url: URL
  try {
    url = new URL(server)
  } catch (error) {
    fail('POLICY_DENIED', 'custom proxy server is invalid', error)
  }
  if (!['http:', 'https:', 'socks4:', 'socks5:'].includes(url.protocol)) fail('POLICY_DENIED', `custom proxy protocol ${url.protocol} is not supported`)
  if (url.username !== '' || url.password !== '') fail('POLICY_DENIED', 'proxy credentials must use separate username and password fields')
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') fail('POLICY_DENIED', 'custom proxy server must not include a path, query, or fragment')

  return {
    mode,
    server: url.href.replace(/\/$/, ''),
    ...(bypass ? { bypass } : {}),
    ...(username ? { username } : {}),
    ...(password ? { password } : {}),
  }
}

export function resolveConfig(config: Config): ResolvedConfig {
  // 长期浏览器 Profile 必须锚定稳定的 DSH Home；启动工作目录可能随 Workspace 改变，不能作为持久化缓存根目录。
  const dshHome = resolve(process.env.DSH_HOME ?? join(homedir(), '.dsh'))
  const artifactRoot = resolve(config.artifactRoot ?? join(dshHome, 'browser-tools'))
  return {
    ...(config.executablePath === undefined ? {} : { executablePath: resolve(config.executablePath) }),
    headless: config.headless ?? true,
    proxy: resolveBrowserProxy(config.proxy),
    allowedOrigins: new Set((config.allowedOrigins ?? []).map(value => new URL(value).origin)),
    // 完整 V2 按用户决策允许公网、本机与局域网导航；配置项仍可显式关闭对应范围。
    allowLoopback: config.allowLoopback ?? true,
    allowPrivateNetwork: config.allowPrivateNetwork ?? true,
    uploadRoots: (config.uploadRoots ?? [process.cwd()]).map(value => resolve(value)),
    artifactRoot,
    maxUploadBytes: config.maxUploadBytes ?? DEFAULT_UPLOAD_BYTES,
    maxDownloadBytes: config.maxDownloadBytes ?? DEFAULT_DOWNLOAD_BYTES,
    maxArtifactBytes: config.maxArtifactBytes ?? DEFAULT_ARTIFACT_BYTES,
    maxOutputChars: config.maxOutputChars ?? 12000,
    interceptionTimeoutMs: config.interceptionTimeoutMs ?? 15000,
    externalCdpTimeoutMs: config.externalCdpTimeoutMs ?? 15000,
    chromiumDownloadSource: config.chromiumDownloadSource ?? 'auto',
    chromiumDownloadTimeoutMs: config.chromiumDownloadTimeoutMs ?? 300000,
    subagentInteractive: config.subagentInteractive ?? false,
    providerMode: config.providerMode ?? 'auto',
    ...(config.externalCdpEndpoint === undefined || config.externalCdpEndpoint.trim() === ''
      ? {}
      : { externalCdpEndpoint: config.externalCdpEndpoint.trim() }),
    // 默认一次注册长期可用：工具面在 Profile 层全局可见，浏览器实例仍按 Session 隔离。
    toolRegistrationMode: config.toolRegistrationMode ?? 'global',
    sessionController: {
      conflictingToolPatterns: config.sessionController?.conflictingToolPatterns ?? [
        '^browser_',
        '^chrome_',
        '^pilot_',
        '^mcp__playwright__',
        '^mcp__chrome_devtools__',
      ],
      excludeTools: [...(config.sessionController?.excludeTools ?? [])],
      includeTools: [...(config.sessionController?.includeTools ?? [])],
    },
    controllerStorageRoot: join(dshHome, 'browser-tools', 'controller', 'sessions'),
    ...(config.sharedProfileSeedSessionId?.trim()
      ? { sharedProfileSeedSessionId: config.sharedProfileSeedSessionId.trim() }
      : {}),
  }
}

export function assertCdpEndpoint(value: string): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch (error) {
    fail('POLICY_DENIED', 'external CDP endpoint is invalid', error)
  }
  if (!/^(https?|wss?):$/.test(url.protocol)) fail('POLICY_DENIED', `external CDP protocol ${url.protocol} is not allowed`)
  if (url.username !== '' || url.password !== '') fail('POLICY_DENIED', 'credentials in external CDP endpoints are not allowed')
  return url
}

const LOOPBACK_IPV4 = ipv4Block(['127.0.0.0/8', '0.0.0.0/8'])
const LOOPBACK_IPV6 = ipv6Block(['::1', '::', '::ffff:127.0.0.0/104', '::ffff:0.0.0.0/104'])
const PRIVATE_IPV4 = ipv4Block(['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16'])
const PRIVATE_IPV6 = ipv6Block([
  'fc00::/7',
  'fe80::/10',
  '::ffff:10.0.0.0/104',
  '::ffff:172.16.0.0/108',
  '::ffff:192.168.0.0/112',
  '::ffff:169.254.0.0/112',
])

function ipv4Block(ranges: readonly string[]): BlockList {
  const block = new BlockList()
  for (const range of ranges) {
    const [address, prefix] = range.split('/')
    block.addSubnet(address as string, Number(prefix), 'ipv4')
  }
  return block
}

function ipv6Block(ranges: readonly string[]): BlockList {
  const block = new BlockList()
  for (const range of ranges) {
    const slash = range.indexOf('/')
    if (slash === -1) block.addAddress(range, 'ipv6')
    else block.addSubnet(range.slice(0, slash), Number(range.slice(slash + 1)), 'ipv6')
  }
  return block
}

function normalizeHost(hostname: string): string {
  const withoutBrackets = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
  return withoutBrackets.replace(/\.$/, '').toLowerCase()
}

export function isLoopbackHost(hostname: string): boolean {
  const host = normalizeHost(hostname)
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  const kind = isIP(host)
  if (kind === 4) return LOOPBACK_IPV4.check(host, 'ipv4')
  if (kind === 6) return LOOPBACK_IPV6.check(host, 'ipv6')
  return false
}

export function isPrivateNetworkHost(hostname: string): boolean {
  const host = normalizeHost(hostname)
  const kind = isIP(host)
  if (kind === 4) return PRIVATE_IPV4.check(host, 'ipv4')
  if (kind === 6) return PRIVATE_IPV6.check(host, 'ipv6')
  return false
}

export function assertUrlAllowed(config: ResolvedConfig, value: string): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch (error) {
    fail('POLICY_DENIED', 'browser URL is invalid', error)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') fail('POLICY_DENIED', `browser protocol ${url.protocol} is not allowed`)
  if (url.username !== '' || url.password !== '') fail('POLICY_DENIED', 'credentials in browser URLs are not allowed')
  if (config.allowedOrigins.size > 0 && !config.allowedOrigins.has(url.origin)) fail('POLICY_DENIED', `browser origin ${url.origin} is not allowed`)
  const host = normalizeHost(url.hostname)
  const loopback = isLoopbackHost(host)
  if (loopback && !config.allowLoopback) fail('POLICY_DENIED', 'loopback browser targets are disabled')
  if (!loopback && isPrivateNetworkHost(host) && !config.allowPrivateNetwork) fail('POLICY_DENIED', 'private-network browser targets are disabled')
  return url
}

export function assertUploadPath(config: ResolvedConfig, value: string): string {
  const target = resolve(value)
  if (!isAbsolute(target)) fail('POLICY_DENIED', 'upload path must resolve to an absolute path')
  const allowed = config.uploadRoots.some(root => {
    const child = relative(root, target)
    return child === '' || (!child.startsWith('..') && !isAbsolute(child))
  })
  if (!allowed) fail('POLICY_DENIED', 'upload path is outside configured roots')
  return target
}

export function redactUrl(value: string): string {
  const url = new URL(value)
  for (const key of url.searchParams.keys()) {
    if (/token|key|code|auth|session|secret|password/i.test(key)) url.searchParams.set(key, '[REDACTED]')
  }
  return url.href
}

export function redactUrlSafe(value: string): string {
  try {
    return redactUrl(value)
  } catch {
    return value
  }
}

export function redactText(value: string): string {
  const urlsRedacted = value.replace(/https?:\/\/[^\s)]+/g, match => {
    try {
      const url = new URL(match)
      for (const key of url.searchParams.keys()) {
        if (/token|key|code|auth|session|secret|password/i.test(key)) url.searchParams.set(key, '[REDACTED]')
      }
      return url.href
    } catch {
      return match
    }
  })
  return urlsRedacted
    .replace(/\b((?:authorization|proxy-authorization|cookie|set-cookie)\s*[:=]\s*)[^\r\n]+/gi, '$1[REDACTED]')
    .replace(/((?:password|token|secret|api[_-]?key)\s*[:=]\s*)([^\s,;]+)/gi, '$1[REDACTED]')
}
