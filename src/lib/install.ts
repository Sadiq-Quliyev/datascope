/**
 * Saytı masaüstü (və telefon) proqramı kimi quraşdırmaq: service worker qeydiyyatı və
 * brauzerin "Quraşdır" pəncərəsi (Chrome, Edge). Safari və Firefox bu pəncərəni vermir.
 */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function initInstall(): void {
  // Masaüstü proqramda (Electron, app://) service worker lazım deyil
  if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol === 'https:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* service worker olmadan da sayt işləyir */
      });
    });
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // brauzerin öz kiçik bildirişi əvəzinə öz düyməmizi göstəririk
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

/** Proqram kimi açılıb (quraşdırılmış pəncərədə) */
export const isInstalled = (): boolean =>
  navigator.userAgent.includes('Electron') ||
  matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const canInstall = (): boolean => deferred !== null;

export function onInstallChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Brauzerin quraşdırma pəncərəsini açır. true: istifadəçi quraşdırdı */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  notify();
  return outcome === 'accepted';
}
