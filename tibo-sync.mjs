#!/usr/bin/env node
// Tibo Time • optional local Codex reset clock. Node 20+, no dependencies.
// Run in a private, non-synced folder: node tibo-sync.mjs
// Uses the signed-in Codex CLI over stdio. No browser credentials, network
// listener, model turns, or reset redemptions. Codex contacts its own service.
// https://developers.openai.com/codex/app-server/
import {
  constants as F, closeSync, existsSync, fchmodSync, fstatSync, ftruncateSync,
  lstatSync, openSync, readSync, writeSync
} from 'node:fs'
import {spawn, spawnSync} from 'node:child_process'
import {delimiter, join} from 'node:path'
import {createInterface} from 'node:readline'

const file = 'tibo-reset.json'
const format = 'tibo-reset-v1'
const windowsOS = process.platform === 'win32'
const usage = `Tibo Time • local reset sync (Node 20+)
1. Install Codex CLI and sign in with ChatGPT using codex login.
2. In a private, non-synced folder run: node tibo-sync.mjs
3. Choose tibo-reset.json in Tibo Time. Leave this terminal running.
Codex checks your limits every two minutes and on changes. The file contains
only reset timestamps, update time and a format marker. No uploads by this helper.
Press Ctrl+C to stop. Delete tibo-reset.json when you no longer need it.`
if (process.argv.length > 2 || Number(process.versions.node.split('.')[0]) < 20) {
  console.log(usage)
  process.exit(['--help','-h'].includes(process.argv[2]) ? 0 : 1)
}

function cli() {
  if (!windowsOS) return ['codex']
  // Avoid cmd.exe, command interpolation, and shell search of the working folder.
  for (const dir of process.env.PATH.split(delimiter)) {
    if (!dir) continue
    const exe = join(dir, 'codex.exe')
    if (existsSync(exe)) return [exe]
    const js = join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js')
    if (existsSync(js)) return [process.execPath, js]
  }
  throw Error()
}

// On Windows chmod(0600) does not install an owner-only ACL.
function restrictWindowsFile() {
  const shell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const result = spawnSync(shell, ['-NoLogo','-NoProfile','-NonInteractive','-Command',`
    $ErrorActionPreference = 'Stop'
    $f = Get-Item -Force -LiteralPath '.\\tibo-reset.json'
    if ($f.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { exit 1 }
    $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl = Get-Acl -LiteralPath $f.FullName
    if (-not $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Equals($sid)) { exit 1 }
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($r in @($acl.Access)) { $acl.RemoveAccessRuleSpecific($r) }
    $acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','Allow'))
    Set-Acl -LiteralPath $f.FullName -AclObject $acl
  `], {stdio:'ignore', windowsHide:true, timeout:10000})
  if (result.status !== 0) throw Error()
}

const timestamp = n => Number.isSafeInteger(n) && n > 0 && n <= 8640000000000000
function ownSnapshot(text) {
  const item = JSON.parse(text)
  const keys = obj => Object.keys(obj).sort().join(',')
  return keys(item) === 'format,updatedAt,windows' && item.format === format &&
    timestamp(item.updatedAt) && keys(item.windows) === 'fiveHour,weekly' &&
    Object.values(item.windows).every(t => t === null || timestamp(t))
}
let fd, previous
function checkedFile() {
  const disk = lstatSync(file, {bigint:true})
  const open = fstatSync(fd, {bigint:true})
  if (!disk.isFile() || disk.dev !== open.dev || disk.ino !== open.ino ||
      open.nlink !== 1n || open.size > 1024n ||
      (!windowsOS && open.uid !== BigInt(process.getuid()))) throw Error()
  const buf = Buffer.alloc(Number(open.size))
  if (readSync(fd, buf, 0, buf.length, 0) !== buf.length) throw Error()
  return buf.toString()
}
function publish(windows) {
  if (fd === undefined) {
    const flags = F.O_RDWR | (F.O_NOFOLLOW || 0) | (F.O_NONBLOCK || 0)
    let created = false
    try {
      fd = openSync(file, flags | F.O_CREAT | F.O_EXCL, 0o600)
      created = true
    } catch (e) {
      if (e.code !== 'EEXIST' || !lstatSync(file).isFile()) throw e
      fd = openSync(file, flags)
    }
    previous = checkedFile()
    if (created ? previous !== '' : !ownSnapshot(previous)) throw Error()
    if (windowsOS) restrictWindowsFile()
    else fchmodSync(fd, 0o600)
  }
  if (checkedFile() !== previous) throw Error()
  // Preserve the selected browser file handle. Fixed-width JSON keeps every
  // subsequent update to one small write, even when a window disappears.
  const text = JSON.stringify({format, updatedAt:Date.now(), windows}).padEnd(160) + '\n'
  if (writeSync(fd, text, 0, 'utf8') !== text.length) throw Error()
  if (previous.length > text.length) ftruncateSync(fd, text.length)
  previous = text
}

function limits(result) {
  const item = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits
  if (!item || typeof item !== 'object' || (item.limitId && item.limitId !== 'codex') ||
      !('primary' in item || 'secondary' in item)) return null
  const windows = {fiveHour:null, weekly:null}
  for (const w of [item.primary, item.secondary]) {
    if (!timestamp(w?.resetsAt) || !timestamp(w.resetsAt * 1000)) continue
    const ms = w.resetsAt * 1000
    if (ms <= Date.now()) continue
    if (w.windowDurationMins === 300) windows.fiveHour = ms
    if (w.windowDurationMins === 10080) windows.weekly = ms
  }
  return windows
}

let child, interval, timeout, pending = 1, seq = 1, stopped = false, status = ''
function notice(message) {
  if (message !== status) console.log(message)
  status = message
}
function stop(error) {
  if (stopped) return
  stopped = true
  clearInterval(interval)
  clearTimeout(timeout)
  if (fd !== undefined) closeSync(fd)
  if (error) { console.error(error); process.exitCode = 1 }
  else console.log('Sync stopped. The last local snapshot remains in tibo-reset.json if created.')
  if (child) {
    child.stdin.end()
    setTimeout(() => child.kill(), 2000).unref()
  }
}
const unavailable = 'Codex unavailable. Check that Codex CLI is installed and signed in, then restart.'
const retry = 'Limits unavailable. Check codex login. Retrying in two minutes.'
function send(message) {
  child.stdin.write(JSON.stringify(message) + '\n')
}
function request() {
  if (stopped || pending) return
  pending = ++seq
  send({method:'account/rateLimits/read', id:pending})
  timeout = setTimeout(() => { pending = 0; notice(retry) }, 30000)
}
function receive(line) {
  if (stopped) return
  let m
  try { m = JSON.parse(line) } catch { return }
  if (!m || typeof m !== 'object') return
  const update = m.method === 'account/rateLimits/updated'
  if (!update) {
    if (!pending || m.id !== pending || m.method) return
    clearTimeout(timeout)
    pending = 0
    if (m.id === 1) {
      if (!m.result || m.error) return stop(unavailable)
      send({method:'initialized'})
      request()
      interval = setInterval(request, 120000)
      return
    }
  } else if (seq === 1) return
  const windows = limits(update ? m.params : m.result)
  if (!windows) { if (!update) notice(retry); return }
  try { publish(windows) }
  catch { return stop('Cannot safely update tibo-reset.json. Use a private writable folder with no conflicting file, then restart.') }
  notice(windows.fiveHour || windows.weekly
    ? 'Sync active. Select tibo-reset.json in Tibo Time. Press Ctrl+C to stop.'
    : 'Sync active. No upcoming 5-hour or weekly reset is available yet.')
}

console.log(usage)
try {
  const [command, ...args] = cli()
  child = spawn(command, [...args, 'app-server', '--listen', 'stdio://'], {
    stdio:['pipe','pipe','ignore'], windowsHide:true
  })
  child.on('error', () => stop(unavailable))
  child.on('exit', () => stop(unavailable))
  child.stdin.on('error', () => stop(unavailable))
  child.stdout.on('error', () => stop(unavailable))
  for (const sig of ['SIGINT','SIGTERM','SIGHUP']) process.once(sig, () => stop())
  createInterface({input:child.stdout, crlfDelay:Infinity}).on('line', receive)
  timeout = setTimeout(() => stop(unavailable), 30000)
  send({method:'initialize', id:1, params:{
    clientInfo:{name:'tibo_time', title:'Tibo Time', version:'1.0.0'}
  }})
} catch { stop(unavailable) }
