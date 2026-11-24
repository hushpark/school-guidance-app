const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const QRCode = require('qrcode');

let mainWindow;
let server;
let tunnelProcess = null;
let currentExternalUrl = '';
let tunnelMode = 'hybrid';
let serverPort = 5173;

// 💡 백그라운드 옵션 감지 (--background 또는 --hidden 또는 --no-open)
const isBackground =
  process.argv.includes('--background') ||
  process.argv.includes('--hidden') ||
  process.argv.includes('--no-open') ||
  process.env.DISABLE_AUTO_OPEN === 'true';

function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

function getDesktopPaths() {
  const userHome = os.homedir();
  const userProfile = process.env.USERPROFILE || userHome;

  const possiblePaths = [
    path.join(userProfile, 'Desktop'),
    path.join(userProfile, 'OneDrive', 'Desktop'),
    path.join(userProfile, 'OneDrive', '바탕 화면'),
    path.join(userProfile, '바탕 화면'),
    'C:\\Users\\Public\\Desktop',
    app.getPath('desktop')
  ];

  return possiblePaths.filter(p => fs.existsSync(p));
}

function getConfigPath() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'config.json');
  } else if (app.isPackaged) {
    return path.join(path.dirname(app.getPath('exe')), 'config.json');
  } else {
    return path.join(__dirname, '../config.json');
  }
}

function getDistPath() {
  return app.isPackaged ? path.join(__dirname, '../dist') : path.join(__dirname, '../dist');
}

function getPhotosPath() {
  // 🎯 통합 포털의 고정 사진 폴더 최우선 확인
  const fixedPortalPhotos = 'C:\\Users\\User\\Desktop\\School_portal\\photos';
  if (fs.existsSync(fixedPortalPhotos)) return fixedPortalPhotos;

  const possiblePhotosPaths = [];

  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    possiblePhotosPaths.push(path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'photos'));
  }
  if (app.isPackaged) {
    possiblePhotosPaths.push(path.join(path.dirname(app.getPath('exe')), 'photos'));
  }
  possiblePhotosPaths.push(path.join(process.cwd(), 'photos'));
  possiblePhotosPaths.push(path.join(__dirname, '../photos'));

  for (const p of possiblePhotosPaths) {
    if (fs.existsSync(p)) return p;
  }

  const defaultPath = possiblePhotosPaths[0];
  try { fs.mkdirSync(defaultPath, { recursive: true }); } catch (e) { }
  return defaultPath;
}

async function saveQrToDesktop(url) {
  if (!url) return;

  const targetDesktopPaths = getDesktopPaths();
  let targetUrl = url;

  try {
    const configPath = getConfigPath();
    if (fs.existsSync(configPath)) {
      const configData = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (configData.supabaseUrl && configData.supabaseAnonKey) {
        const encodedUrl = encodeURIComponent(configData.supabaseUrl.trim());
        const encodedKey = encodeURIComponent(configData.supabaseAnonKey.trim());
        targetUrl = `${url}?url=${encodedUrl}&key=${encodedKey}`;
      }
    }
  } catch (e) { }

  for (const desktopPath of targetDesktopPaths) {
    try {
      const qrFilePath = path.join(desktopPath, '스마트폰_연결_QR.png');
      const txtFilePath = path.join(desktopPath, '스마트폰_연결_주소.txt');

      const qrBuffer = await QRCode.toBuffer(targetUrl, {
        width: 400,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' }
      });
      fs.writeFileSync(qrFilePath, qrBuffer);

      const isExternal = targetUrl.includes('trycloudflare.com');
      const label = isExternal ? '외부 접속(LTE/집)' : '교내 접속(와이파이)';
      const txtContent = `[학생 생활지도 시스템 스마트폰 접속 주소 (${label})]\n\n아래 접속 링크를 복사하여 메신저로 공유하세요:\n${targetUrl}`;

      fs.writeFileSync(txtFilePath, txtContent, 'utf-8');
    } catch (err) {
      console.error('❌ 파일 작성 실패:', desktopPath, err.message);
    }
  }
}

function startTunnelProcess() {
  return new Promise((resolve) => {
    if (tunnelProcess) {
      try {
        if (process.platform === 'win32') {
          spawn('taskkill', ['/pid', tunnelProcess.pid, '/f', '/t']);
        } else {
          tunnelProcess.kill('SIGKILL');
        }
      } catch (e) { }
      tunnelProcess = null;
    }

    let cloudflaredPath = '';
    const resourceExe = path.join(process.resourcesPath || '', 'cloudflared.exe');
    const exeDir = app.isPackaged ? path.dirname(app.getPath('exe')) : __dirname;
    const bundledExe = path.join(exeDir, 'cloudflared.exe');
    const rootExe = path.join(process.cwd(), 'cloudflared.exe');

    if (fs.existsSync(resourceExe)) cloudflaredPath = resourceExe;
    else if (fs.existsSync(bundledExe)) cloudflaredPath = bundledExe;
    else if (fs.existsSync(rootExe)) cloudflaredPath = rootExe;

    if (!cloudflaredPath) {
      resolve({ success: false, error: 'exe 파일 없음' });
      return;
    }

    tunnelProcess = spawn(cloudflaredPath, ['tunnel', '--url', `http://localhost:${serverPort}`], {
      shell: false,
      windowsHide: true
    });

    let detectedUrl = '';

    const parseLog = async (data) => {
      const output = data.toString();
      const match = output.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);

      if (match && !detectedUrl) {
        detectedUrl = match[0];
        currentExternalUrl = detectedUrl;

        await saveQrToDesktop(currentExternalUrl);

        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('external-url-updated', currentExternalUrl);
        }
        resolve({ success: true, url: currentExternalUrl });
      }
    };

    tunnelProcess.stderr?.on('data', parseLog);
    tunnelProcess.stdout?.on('data', parseLog);

    tunnelProcess.on('error', (err) => {
      resolve({ success: false, error: err.message });
    });

    setTimeout(() => {
      if (!detectedUrl) {
        resolve({ success: false, error: '시간 초과' });
      }
    }, 30000);
  });
}

// 📂 [공통 사진 이동 함수 - 데스크톱 앱 & 웹/스마트폰 API 공용]
function executeMovePhoto(studentId, toAbsent) {
  try {
    const photosPath = getPhotosPath();
    const absentDir = path.join(photosPath, '결번사진');

    if (!fs.existsSync(absentDir)) {
      fs.mkdirSync(absentDir, { recursive: true });
    }

    const safeStudentId = path.basename(String(studentId));
    const extensions = ['.jpg', '.png', '.jpeg', '.JPG', '.PNG'];

    if (toAbsent) {
      for (const ext of extensions) {
        const srcFile = path.join(photosPath, `${safeStudentId}${ext}`);
        if (fs.existsSync(srcFile)) {
          const destFile = path.join(absentDir, `${safeStudentId}${ext}`);
          fs.renameSync(srcFile, destFile);
          console.log(`📂 사진 결번 폴더로 이동 완료: ${safeStudentId}${ext}`);
          return { success: true };
        }
      }
    } else {
      for (const ext of extensions) {
        const srcFile = path.join(absentDir, `${safeStudentId}${ext}`);
        if (fs.existsSync(srcFile)) {
          const destFile = path.join(photosPath, `${safeStudentId}${ext}`);
          fs.renameSync(srcFile, destFile);
          console.log(`📂 사진 원위치 복구 완료: ${safeStudentId}${ext}`);
          return { success: true };
        }
      }
    }
    return { success: false, error: '파일 없음' };
  } catch (err) {
    console.error('사진 이동 중 오류:', err.message);
    return { success: false, error: err.message };
  }
}

// 📂 [사진 이동 IPC 처리]
ipcMain.handle('move-photo', async (_, { studentId, toAbsent }) => {
  return executeMovePhoto(studentId, toAbsent);
});

ipcMain.handle('start-external-tunnel', async () => {
  const res = await startTunnelProcess();
  if (res.success && res.url) await saveQrToDesktop(res.url);
  return res;
});

ipcMain.handle('set-tunnel-mode', async (_, mode) => {
  tunnelMode = mode;
  if (mode === 'auto' || mode === 'hybrid') {
    if (!currentExternalUrl) await startTunnelProcess();
    else await saveQrToDesktop(currentExternalUrl);
  }
  return { success: true, mode: tunnelMode };
});

ipcMain.handle('get-tunnel-status', async () => ({ mode: tunnelMode, url: currentExternalUrl }));

ipcMain.handle('get-db-config', async () => {
  try {
    const configPath = getConfigPath();
    if (fs.existsSync(configPath)) return JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch (err) { }
  return { supabaseUrl: '', supabaseAnonKey: '' };
});

ipcMain.handle('save-db-config', async (_, config) => {
  try {
    fs.writeFileSync(getConfigPath(), JSON.stringify(config, null, 2), 'utf8');
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

function createServer() {
  const distPath = getDistPath();

  const mimeTypes = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp'
  };

  server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', '*');
    // ✅ 크롬/엣지 사설 네트워크(로컬 IP) 차단 및 허용 팝업 방지 헤더 추가
    res.setHeader('Access-Control-Allow-Private-Network', 'true');

    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }

    const reqUrl = decodeURIComponent(req.url.split('?')[0]);

    if (reqUrl === '/api/config') {
      const configPath = getConfigPath();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(fs.existsSync(configPath) ? fs.readFileSync(configPath, 'utf8') : JSON.stringify({ supabaseUrl: '', supabaseAnonKey: '' }));
      return;
    }

    // 📂 웹/스마트폰에서 결번 처리 시 사진 이동 API
    if (reqUrl === '/api/move-photo' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => { body += chunk.toString(); });
      req.on('end', () => {
        try {
          const { studentId, toAbsent } = JSON.parse(body);
          const result = executeMovePhoto(studentId, toAbsent);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(result));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
      return;
    }

    if (reqUrl.startsWith('/photos/')) {
      const photosPath = getPhotosPath();
      const photoFileName = path.basename(reqUrl);
      const photoFilePath = path.join(photosPath, photoFileName);

      if (fs.existsSync(photoFilePath) && !fs.statSync(photoFilePath).isDirectory()) {
        const ext = path.extname(photoFilePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': mimeTypes[ext] || 'image/jpeg',
          'Cache-Control': 'no-cache'
        });
        fs.createReadStream(photoFilePath).pipe(res);
        return;
      } else {
        res.writeHead(404);
        res.end('Photo Not Found');
        return;
      }
    }

    let filePath = path.join(distPath, reqUrl === '/' ? 'index.html' : reqUrl);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distPath, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log('⚠️ 5173 포트가 사용 중입니다. 5174 포트로 재시도합니다.');
      serverPort = 5174;
      server.listen(serverPort, '0.0.0.0');
    }
  });

  server.listen(serverPort, '0.0.0.0');
}

function createWindow() {
  const preloadPath = path.join(__dirname, 'preload.cjs');

  // 💡 백그라운드 옵션(--background)에 따라 show 속성 결정
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 1024,
    minHeight: 700,
    title: '학생 생활지도 시스템',
    show: !isBackground, // 💡 --background 옵션이 있으면 창을 화면에 안 띄움(false)
    skipTaskbar: isBackground, // 💡 --background 옵션이 있으면 작업표시줄 아이콘 숨김
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: fs.existsSync(preloadPath) ? preloadPath : path.join(__dirname, '../electron/preload.cjs'),
      webSecurity: false,
    },
  });

  mainWindow.setMenu(null);

  const indexPath = path.join(getDistPath(), 'index.html');
  if (fs.existsSync(indexPath)) mainWindow.loadFile(indexPath);
  else mainWindow.loadURL(`http://localhost:${serverPort}`);

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  createServer();

  // 💡 조건부 창 생성: 백그라운드 모드가 아닐 때만 창을 표시
  createWindow();

  const localIp = getLocalIpAddress();
  await saveQrToDesktop(`http://${localIp}:${serverPort}`);

  if (tunnelMode === 'auto' || tunnelMode === 'hybrid') {
    startTunnelProcess();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (tunnelProcess) {
    try {
      if (process.platform === 'win32') spawn('taskkill', ['/pid', tunnelProcess.pid, '/f', '/t']);
      else tunnelProcess.kill('SIGKILL');
    } catch (e) { }
  }
  if (server && server.close) server.close();
  if (process.platform !== 'darwin') app.quit();
});
