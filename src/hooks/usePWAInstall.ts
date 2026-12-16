import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type DesktopPlatform = 'macos' | 'windows' | 'linux' | 'ios' | 'android' | 'unknown';

function detectPlatform(): DesktopPlatform {
  if (typeof window === 'undefined') return 'unknown';
  if (window.jottingDesktop?.platform === 'darwin') return 'macos';
  if (window.jottingDesktop?.platform === 'win32') return 'windows';
  if (window.jottingDesktop?.platform === 'linux') return 'linux';

  const ua = (window.navigator.userAgent || '').toLowerCase();
  const platform = ((window.navigator as any).userAgentData?.platform || window.navigator.platform || '').toLowerCase();

  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (platform.includes('mac') || ua.includes('macintosh') || ua.includes('mac os')) return 'macos';
  if (platform.includes('win') || ua.includes('windows')) return 'windows';
  if (platform.includes('linux') || ua.includes('linux')) return 'linux';
  return 'unknown';
}

function detectSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  return /safari/i.test(ua) && !/chrome|chromium|crios|edg|opr|fxios|firefox/i.test(ua);
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isElectron, setIsElectron] = useState(false);
  const [platform, setPlatform] = useState<DesktopPlatform>('unknown');
  const [isSafari, setIsSafari] = useState(false);

  useEffect(() => {
    const electronFlag = Boolean(window.jottingDesktop?.isElectron);
    setIsElectron(electronFlag);

    const isStandalone =
      electronFlag ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    setPlatform(detectPlatform());
    setIsSafari(detectSafari());

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isElectron,
    platform,
    isIOS: platform === 'ios',
    isSafari,
    install,
  };
}
