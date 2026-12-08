import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const viewport = { width: 768, height: 576 }
const fps = 15
const duration = 6
const policy = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

function artworkDocument(raw) {
  const markup = raw.match(/<!doctype\s+html\b|<html[\s>]|<svg[\s>]|<canvas[\s>]/i)
  if (!markup) throw new Error('Artwork markup missing')
  const start = markup.index
  const bodyEnd = /<\/html\s*>/i.exec(raw.slice(start))
  const wrapper = /^<svg[\s>]|^<canvas[\s>]/i.test(markup[0])
  const markupEnd = bodyEnd ? start + bodyEnd.index + bodyEnd[0].length : raw.length
  const content = raw.slice(start, markupEnd).replace(/^<!doctype[^>]*>/i, '')
  const layout = wrapper
    ? '<style>body{margin:0;height:100vh;display:grid;place-items:center}svg,canvas{max-width:100%;max-height:100%}</style>'
    : ''
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">${layout}${content}`
}

async function capture(browser, source, destination) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', acceptDownloads: false })
  let encoder
  try {
    await context.route('**/*', (route) => route.abort())
    const page = await context.newPage()
    page.setDefaultTimeout(4_000)
    let scriptFailed = false
    page.on('pageerror', () => { scriptFailed = true })
    const document = artworkDocument(await readFile(source, 'utf8'))
    await page.clock.install()
    await page.setContent(document, { waitUntil: 'load' })
    const drawing = page.locator('svg,canvas').first()
    await drawing.waitFor()
    await page.clock.runFor(300)

    encoder = spawn('ffmpeg', [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe',
      '-framerate', String(fps), '-vcodec', 'png', '-i', 'pipe:0',
      '-map_metadata', '-1', '-an', '-c:v', 'libvpx-vp9',
      '-deadline', 'realtime', '-cpu-used', '6', '-threads', '1',
      '-pix_fmt', 'yuv420p', '-crf', '35', '-b:v', '0', destination,
    ], { stdio: ['pipe', 'ignore', 'inherit'] })
    const encoded = once(encoder, 'close')
    encoder.stdin.on('error', () => encoder.kill())
    let firstFrame
    let moving = false
    for (let frame = 0; frame < fps * duration; frame++) {
      const image = await page.screenshot({ timeout: 4000 })
      firstFrame ??= image
      if (!image.equals(firstFrame)) moving = true
      if (!encoder.stdin.write(image)) await once(encoder.stdin, 'drain')
      await page.clock.runFor(Math.round(1000 / fps))
    }
    encoder.stdin.end()
    const [exitCode] = await encoded
    if (exitCode !== 0 || scriptFailed || !moving) throw new Error('Animation did not render cleanly')
  } finally {
    encoder?.kill()
    await context.close()
  }
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  headless: true,
  chromiumSandbox: process.env.PELICAN_CHROMIUM_SANDBOX === '1',
  args: ['--disable-dev-shm-usage', '--disable-gpu', '--renderer-process-limit=1'],
})
const [input = '/input', output = '/output'] = process.argv.slice(2)
let failed = 0
try {
  for (const file of (await readdir(input)).sort()) {
    if (!/^[a-f0-9]{32}\.html$/.test(file)) continue
    const ref = file.slice(0, -5)
    const destination = join(output, `${ref}.webm`)
    try {
      await capture(browser, join(input, file), destination)
      console.log(`${ref} rendered`)
    } catch {
      await rm(destination, { force: true })
      console.error(`${ref} could not be rendered`)
      failed++
    }
  }
} finally {
  await browser.close()
}
if (failed) process.exitCode = 1
