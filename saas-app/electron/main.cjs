const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json'
};

let staticServer = null;

function iniciarServidorLocalDist(distDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      try {
        const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const safeRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
        let filePath = path.join(distDir, safeRel);
        if (!filePath.startsWith(distDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(distDir, 'index.html');
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
      } catch (err) {
        console.error('[electron-static] erro:', err);
        res.writeHead(500);
        res.end('Internal error');
      }
    });
    server.on('error', () => {
      const fallback = http.createServer(server.listeners('request')[0]);
      fallback.listen(0, '127.0.0.1', () => {
        const addr = fallback.address();
        staticServer = fallback;
        resolve(addr && typeof addr === 'object' ? `http://localhost:${addr.port}` : null);
      });
      fallback.on('error', () => resolve(null));
    });
    server.listen(41790, '127.0.0.1', () => {
      staticServer = server;
      resolve('http://localhost:41790');
    });
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    title: 'Gestão de Negócios 360°',
    icon: path.join(__dirname, '../build/icon.ico'),
    autoHideMenuBar: true,
    backgroundColor: '#0b1120',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.maximize();
  const distDir = path.join(__dirname, '../dist');
  iniciarServidorLocalDist(distDir).then((localUrl) => {
    if (localUrl && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadURL(localUrl);
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadFile(path.join(distDir, 'index.html'));
    }
  });

  // Permitir Web Serial (Porta COM) e Web Bluetooth para impressoras térmicas no app Windows (.exe)
  const ses = mainWindow.webContents.session;
  ses.setPermissionCheckHandler((_wc, permission) => {
    if (permission === 'serial' || permission === 'bluetooth' || permission === 'hid') {
      return true;
    }
    return true;
  });
  ses.setDevicePermissionHandler((details) => {
    if (details.deviceType === 'serial' || details.deviceType === 'bluetooth' || details.deviceType === 'hid') {
      return true;
    }
    return false;
  });
  // Começa no índice 1 para priorizar a 2ª porta COM (Saída) em impressoras Bluetooth no Windows
  let serialPortTryIdx = 1;
  ses.on('select-serial-port', (event, portList, _wc, callback) => {
    event.preventDefault();
    if (portList && portList.length > 0) {
      const idx = serialPortTryIdx % portList.length;
      serialPortTryIdx += 1;
      callback(portList[idx].portId);
    } else {
      callback('');
    }
  });
  let btSelectTimer = null;
  mainWindow.webContents.on('select-bluetooth-device', (event, deviceList, callback) => {
    event.preventDefault();
    if (deviceList && deviceList.length > 0) {
      const printer =
        deviceList.find((d) => /pos|mpt|print|thermal|rpp|elgin|bematech|xprinter|af72|bt/i.test(d.deviceName || ''));
      if (printer) {
        if (btSelectTimer) {
          clearTimeout(btSelectTimer);
          btSelectTimer = null;
        }
        callback(printer.deviceId);
        return;
      }
    }
    if (!btSelectTimer) {
      btSelectTimer = setTimeout(() => {
        btSelectTimer = null;
        if (deviceList && deviceList.length > 0) {
          callback(deviceList[0].deviceId);
        } else {
          callback('');
        }
      }, 4500);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.includes('accounts.google.com') || url.startsWith('http://localhost:')) {
      return { action: 'allow' };
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (staticServer) {
    try {
      staticServer.close();
    } catch (err) {
      console.error('[electron-static] erro ao fechar servidor:', err);
    }
  }
  if (process.platform !== 'darwin') app.quit();
});
