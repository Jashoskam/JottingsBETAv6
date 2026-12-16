import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface ComputerUseRequest {
  action: 'screenshot' | 'inspect_windows' | 'activate_app' | 'type_text' | 'keystroke';
  appName?: string;
  text?: string;
  key?: string;
}

export interface ComputerUseResult {
  ok: boolean;
  action: string;
  os: string;
  screenshotDataUrl?: string;
  windows?: string[];
  details?: string;
  error?: string;
}

function runExec(cmd: string, args: string[], timeoutMs = 8000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr?.trim() || err.message));
      else resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

export async function executeComputerUseAction(req: ComputerUseRequest): Promise<ComputerUseResult> {
  const platform = process.platform;

  if (req.action === 'screenshot') {
    const tmpFile = path.join(os.tmpdir(), `jottinglabs-screen-${Date.now()}.png`);
    try {
      if (platform === 'darwin') {
        await runExec('screencapture', ['-x', '-t', 'png', tmpFile], 6000);
      } else if (platform === 'linux') {
        try {
          await runExec('import', ['-window', 'root', tmpFile], 6000);
        } catch {
          await runExec('scrot', [tmpFile], 6000);
        }
      } else if (platform === 'win32') {
        const ps = `
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)
$bmp.Save('${tmpFile.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)
`;
        await runExec('powershell', ['-NoProfile', '-Command', ps], 8000);
      } else {
        return { ok: false, action: req.action, os: platform, error: `Unsupported OS: ${platform}` };
      }

      if (!fs.existsSync(tmpFile)) {
        return { ok: false, action: req.action, os: platform, error: 'Screen capture utility produced no file.' };
      }
      const buf = fs.readFileSync(tmpFile);
      fs.rmSync(tmpFile, { force: true });
      return {
        ok: true,
        action: req.action,
        os: platform,
        screenshotDataUrl: `data:image/png;base64,${buf.toString('base64')}`,
        details: 'Captured live OS screen bitmap via native system utility.',
      };
    } catch (err: any) {
      fs.rmSync(tmpFile, { force: true });
      return {
        ok: false,
        action: req.action,
        os: platform,
        error: `Screen capture permission or utility unavailable: ${err?.message || err}`,
      };
    }
  }

  if (req.action === 'inspect_windows') {
    try {
      if (platform === 'darwin') {
        const { stdout } = await runExec('osascript', [
          '-e',
          'tell application "System Events" to get name of every application process whose visible is true',
        ]);
        const windows = stdout
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        return { ok: true, action: req.action, os: platform, windows };
      }
      if (platform === 'win32') {
        const { stdout } = await runExec('powershell', [
          '-NoProfile',
          '-Command',
          'Get-Process | Where-Object {$_.MainWindowTitle -ne ""} | Select-Object -ExpandProperty MainWindowTitle',
        ]);
        const windows = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        return { ok: true, action: req.action, os: platform, windows };
      }
      if (platform === 'linux') {
        const { stdout } = await runExec('wmctrl', ['-l']);
        const windows = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        return { ok: true, action: req.action, os: platform, windows };
      }
    } catch (err: any) {
      return {
        ok: false,
        action: req.action,
        os: platform,
        error: `Accessibility / window inspection unavailable: ${err?.message || err}`,
      };
    }
  }

  if (req.action === 'activate_app' && req.appName) {
    const safeApp = req.appName.replace(/[^a-zA-Z0-9 ._-]/g, '');
    try {
      if (platform === 'darwin') {
        await runExec('open', ['-a', safeApp]);
        return { ok: true, action: req.action, os: platform, details: `Focused ${safeApp}` };
      }
      if (platform === 'linux') {
        await runExec('wmctrl', ['-a', safeApp]);
        return { ok: true, action: req.action, os: platform, details: `Focused ${safeApp}` };
      }
      if (platform === 'win32') {
        await runExec('powershell', [
          '-NoProfile',
          '-Command',
          `(New-Object -ComObject WScript.Shell).AppActivate('${safeApp.replace(/'/g, "''")}')`,
        ]);
        return { ok: true, action: req.action, os: platform, details: `Focused ${safeApp}` };
      }
    } catch (err: any) {
      return { ok: false, action: req.action, os: platform, error: err?.message || String(err) };
    }
  }

  return {
    ok: false,
    action: req.action,
    os: platform,
    error: `Computer-use action "${req.action}" requires OS accessibility tools or target app parameters.`,
  };
}
