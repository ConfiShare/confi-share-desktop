// Electron: render each page at 1440x900 CSS with deviceScaleFactor 2 -> 2880x1800 PNG.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const outDir = process.argv[process.argv.length - 1];
const pages = fs.readdirSync(dir).filter((f) => /^0\d_.*\.html$/.test(f)).sort();

app.whenReady().then(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const win = new BrowserWindow({ width: 1440, height: 900, x: -4000, y: 0, show: true, skipTaskbar: true, frame: false, webPreferences: { backgroundThrottling: false } });
  const dbg = win.webContents.debugger;
  dbg.attach('1.3');
  try {
    for (const p of pages) {
      console.log('loading', p); await win.loadFile(path.join(dir, p)); console.log('loaded');
      await dbg.sendCommand('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
      await win.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise(r => setTimeout(r, 600)))');
      const { data } = await dbg.sendCommand('Page.captureScreenshot', {
        format: 'png', captureBeyondViewport: false,
        clip: { x: 0, y: 0, width: 1440, height: 900, scale: 2 },
      });
      fs.writeFileSync(path.join(outDir, p.replace('.html', '.raw.png')), Buffer.from(data, 'base64'));
      console.log('captured', p);
    }
  } catch (e) {
    console.error('FAILED', e);
  }
  app.quit();
});
