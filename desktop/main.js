import { app, BrowserWindow, dialog, ipcMain, session } from 'electron'
import { Worker } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import { join, relative } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { populate, populateAudit } from './sample.js'

const url = new URL('./index.html', import.meta.url).href
let win,
  worker,
  sequence = 0
const active = new Map()
const smoke = process.argv.includes('--smoke-test')
const example = process.argv.includes('--render-sample-zh')
  ? 'zh'
  : process.argv.includes('--render-sample-en')
    ? 'en'
    : null
const sample = example || process.argv.includes('--demo')
let sandbox
if (smoke || sample) {
  sandbox = mkdtempSync(join(realpathSync(tmpdir()), 'portage-check-'))
  app.setPath('userData', sandbox)
  process.env.SKILLPORTAGE_STATE_DIR = join(sandbox, 'state')
  populate(sandbox, example)
  if (!example || process.argv.includes('--show-audit')) populateAudit(sandbox)
  if (smoke || example) setTimeout(() => app.exit(2), 25000).unref()
}
function request(action, payload) {
  return new Promise((resolve, reject) => {
    const seq = ++sequence
    active.set(seq, { resolve, reject })
    worker.postMessage({ seq, action, payload })
  })
}

if (!smoke && !app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  app
    .whenReady()
    .then(async () => {
      worker = new Worker(new URL('./worker.js', import.meta.url), { workerData: sandbox })
      worker.on('message', ({ seq, result, error }) => {
        const job = active.get(seq)
        if (!job) return
        active.delete(seq)
        if (error) job.reject(Error(error))
        else job.resolve(result)
      })
      worker.on('error', (error) => {
        for (const job of active.values()) job.reject(error)
        active.clear()
        if (smoke) app.exit(3)
        else {
          dialog.showErrorBox('SkillPortage', error.message)
          app.quit()
        }
      })
      session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
        callback(false),
      )
      session.defaultSession.setPermissionCheckHandler(() => false)
      win = new BrowserWindow({
        width: 1340,
        height: 850,
        minWidth: 920,
        minHeight: 620,
        show: false,
        backgroundColor: '#f6f7fa',
        title: 'SkillPortage',
        autoHideMenuBar: true,
        webPreferences: {
          preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          webSecurity: true,
          webviewTag: false,
          backgroundThrottling: !example && !smoke,
        },
      })
      win.setMenu(null)
      if (sample)
        win.on('page-title-updated', (e) => {
          e.preventDefault()
          win.setTitle('SkillPortage · Demo')
        })
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      win.webContents.on('will-navigate', (e) => e.preventDefault())
      ipcMain.handle('portage', async (event, action, payload) => {
        if (event.senderFrame !== win.webContents.mainFrame || event.senderFrame.url !== url)
          throw Error('Invalid sender')
        try {
          if (action === 'choose') {
            const pick = await dialog.showOpenDialog(win, {
              properties: ['openDirectory', 'createDirectory'],
            })
            return { value: pick.filePaths[0] || '' }
          }
          if (action === 'ready') {
            if (example) {
              await new Promise((resolve) => setTimeout(resolve, 500))
              const image = await win.webContents.capturePage()
              writeFileSync(join(process.cwd(), 'desktop-' + example + '.png'), image.toPNG(), {
                flag: 'wx',
              })
              app.exit(0)
            }
            if (smoke) app.exit(0)
            return {}
          }
          if (!['scan', 'configure', 'audit', 'prepare', 'commit'].includes(action))
            throw Error('Unsupported command')
          const value = await request(action, payload)
          if (['scan', 'configure'].includes(action)) value.appVersion = app.getVersion()
          if (smoke && action === 'scan') value.smoke = true
          if (example && action === 'scan') {
            value.example = example
            value.showIntro = process.argv.includes('--show-intro')
            value.showAudit = process.argv.includes('--show-audit')
            for (const skill of value.skills)
              skill.demoPath = join('~', relative(sandbox, skill.dir))
          }
          return { value }
        } catch (e) {
          if (example || smoke) {
            console.error(e.message)
            app.exit(4)
          }
          return { error: e.message }
        }
      })
      if (!smoke && !example) win.once('ready-to-show', () => win.show())
      await win.loadURL(url)
    })
    .catch((error) => {
      if (!smoke) dialog.showErrorBox('SkillPortage', error.message)
      app.exit(1)
    })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => worker?.terminate())
}
