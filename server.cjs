// 실험적 기능(Fetch API 등) 콘솔 경고문 출력 억제
process.removeAllListeners('warning');

const path = require('path');
const http = require('http');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const QRCode = require('qrcode');

let server;
let tunnelProcess = null;
let currentExternalUrl = '';
let tunnelMode = 'hybrid';
let serverPort = 5173;

// [핵심 설정] 실제 실행 파일(EXE)이 위치한 디렉터리를 루트로 고정
const BASE_DIR = process.pkg ? path.dirname(process.execPath) : __dirname;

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
    ];

    return possiblePaths.filter((p) => fs.existsSync(p));
}

function getConfigPath() {
    return path.join(BASE_DIR, 'config.json');
}

function getDistPath() {
    const internalDist = path.join(__dirname, 'dist');
    if (fs.existsSync(internalDist)) return internalDist;
    return path.join(BASE_DIR, 'dist');
}

function getPhotosPath() {
    const localPhotos = path.join(BASE_DIR, 'photos');
    if (fs.existsSync(localPhotos)) return localPhotos;

    const fixedPortalPhotos = 'C:\\Users\\User\\Desktop\\School_portal\\photos';
    if (fs.existsSync(fixedPortalPhotos)) return fixedPortalPhotos;

    try {
        fs.mkdirSync(localPhotos, { recursive: true });
    } catch (e) { }
    return localPhotos;
}

// 방화벽 자동 등록 (SchoolPortalServer 동일 방식)
function autoRegisterFirewall(port) {
    try {
        const ruleName = `SchoolGuidance_${port}`;
        spawn(
            'netsh',
            [
                'advfirewall',
                'firewall',
                'add',
                'rule',
                `name=${ruleName}`,
                'dir=in',
                'action=allow',
                'protocol=TCP',
                `localport=${port}`,
            ],
            {
                detached: true,
                stdio: 'ignore',
                windowsHide: true,
            }
        ).unref();
    } catch (e) { }
}

// 브라우저 자동 열기 (SchoolPortalServer 동일 방식)
function openBrowser(url) {
    try {
        spawn('explorer.exe', [url], {
            detached: true,
            stdio: 'ignore',
        }).unref();
    } catch (err) { }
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
                color: { dark: '#0f172a', light: '#ffffff' },
            });
            fs.writeFileSync(qrFilePath, qrBuffer);

            const isExternal = targetUrl.includes('trycloudflare.com');
            const label = isExternal ? '외부 접속(LTE/집)' : '교내 접속(와이파이)';
            const txtContent = `[학생 생활지도 시스템 스마트폰 접속 주소 (${label})]\n\n아래 접속 링크를 복사하여 메신저로 공유하세요:\n${targetUrl}`;

            fs.writeFileSync(txtFilePath, txtContent, 'utf-8');
        } catch (err) { }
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

        const exeInBase = path.join(BASE_DIR, 'cloudflared.exe');
        const exeInCwd = path.join(process.cwd(), 'cloudflared.exe');
        let cloudflaredPath = '';

        if (fs.existsSync(exeInBase)) cloudflaredPath = exeInBase;
        else if (fs.existsSync(exeInCwd)) cloudflaredPath = exeInCwd;

        if (!cloudflaredPath) {
            resolve({ success: false, error: 'cloudflared.exe 파일 없음' });
            return;
        }

        tunnelProcess = spawn(cloudflaredPath, ['tunnel', '--url', `http://localhost:${serverPort}`], {
            shell: false,
            windowsHide: true,
        });

        let detectedUrl = '';

        const parseLog = async (data) => {
            const output = data.toString();
            const match = output.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);

            if (match && !detectedUrl) {
                detectedUrl = match[0];
                currentExternalUrl = detectedUrl;
                await saveQrToDesktop(currentExternalUrl);
                resolve({ success: true, url: currentExternalUrl });
            }
        };

        tunnelProcess.stderr?.on('data', parseLog);
        tunnelProcess.stdout?.on('data', parseLog);

        tunnelProcess.on('error', (err) => {
            resolve({ success: false, error: err.message });
        });

        setTimeout(() => {
            if (!detectedUrl) resolve({ success: false, error: '시간 초과' });
        }, 30000);
    });
}

// 📂 결번 사진 이동 및 복구 처리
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

function startServer(port) {
    const distPath = getDistPath();

    const mimeTypes = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.webp': 'image/webp',
        '.svg': 'image/svg+xml',
        '.ico': 'image/x-icon',
    };

    server = http.createServer((req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', '*');

        if (req.method === 'OPTIONS') {
            res.writeHead(200);
            res.end();
            return;
        }

        const reqUrl = decodeURIComponent(req.url.split('?')[0]);

        if (reqUrl === '/health') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'ok', timestamp: new Date() }));
            return;
        }

        if (reqUrl === '/api/config') {
            const configPath = getConfigPath();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
                fs.existsSync(configPath)
                    ? fs.readFileSync(configPath, 'utf8')
                    : JSON.stringify({ supabaseUrl: '', supabaseAnonKey: '' })
            );
            return;
        }

        if (reqUrl === '/api/move-photo' && req.method === 'POST') {
            let body = '';
            req.on('data', (chunk) => {
                body += chunk.toString();
            });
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
                    'Cache-Control': 'no-cache',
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
            serverPort = 5174;
            server.listen(serverPort, '0.0.0.0');
        } else {
            console.error('서버 구동 오류:', err);
            process.exit(1);
        }
    });

    server.listen(port, '0.0.0.0', async () => {
        const localIp = getLocalIpAddress();
        const url = `http://localhost:${port}`;
        console.log(`\n==========================================`);
        console.log(` 🏫 학생 생활지도 시스템 서버 구동 중!`);
        console.log(` 접속 주소: ${url}`);
        console.log(`==========================================\n`);

        autoRegisterFirewall(port);
        await saveQrToDesktop(`http://${localIp}:${port}`);

        if (tunnelMode === 'auto' || tunnelMode === 'hybrid') {
            startTunnelProcess();
        }

        const isBackground =
            process.env.DISABLE_AUTO_OPEN === 'true' ||
            process.argv.includes('--background') ||
            process.argv.includes('--no-open');

        if (!isBackground) {
            openBrowser(url);
        }
    });
}

startServer(serverPort);
process.stdin.resume();