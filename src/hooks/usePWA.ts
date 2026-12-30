import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import type {
  EquationPresetId,
  ExamTarget,
  FontSizePref,
  MedicalAvatarId,
  ThemePref,
  UserProfile,
} from '../types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    const isIOSDevice =
      /iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && navigator.maxTouchPoints > 1);
    setIsIOS(isIOSDevice);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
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
    isIOS,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

const BUILD_ID = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';
const BUILD_TIME = typeof __APP_BUILD_TIME__ !== 'undefined' ? __APP_BUILD_TIME__ : '';
const RELOAD_GUARD_KEY = 'meddeck-last-auto-reload-build';

export function useAppUpdate({ suppressAutoReload = false }: { suppressAutoReload?: boolean } = {}) {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [checking, setChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [remoteBuildId, setRemoteBuildId] = useState<string | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const suppressRef = useRef(suppressAutoReload);
  suppressRef.current = suppressAutoReload;

  const clearRuntimeCaches = useCallback(async () => {
    if (typeof caches === 'undefined') return;
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => !k.includes('google-fonts') && !k.includes('gstatic-fonts'))
        .map((k) => caches.delete(k))
    );
  }, []);

  const applyUpdate = useCallback(async () => {
    try {
      if (remoteBuildId) {
        sessionStorage.setItem(RELOAD_GUARD_KEY, remoteBuildId);
      }
      if (updateSWRef.current) {
        await updateSWRef.current(true);
      }
      if (registrationRef.current?.waiting) {
        registrationRef.current.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      await clearRuntimeCaches();
    } catch {
      // proceed to hard reload even if SW cache API throws
    }
    window.location.reload();
  }, [clearRuntimeCaches, remoteBuildId]);

  const checkForUpdate = useCallback(
    async (manual = false): Promise<'updated' | 'latest' | 'offline'> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return 'offline';
      }
      setChecking(true);
      try {
        let foundNew = false;

        // 1. Trigger browser SW update check immediately
        if (registrationRef.current) {
          await registrationRef.current.update().catch(() => {});
          if (registrationRef.current.waiting) {
            foundNew = true;
          }
        }

        // 2. Compare live version.json (bypassing HTTP & SW caches) in production builds
        if (BUILD_ID !== 'dev') {
          const res = await fetch(`./version.json?t=${Date.now()}`, {
            cache: 'no-store',
            headers: { 'Cache-Control': 'no-cache' },
          });
          if (res.ok) {
            const data = (await res.json()) as { buildId?: string };
            if (data?.buildId && data.buildId !== BUILD_ID) {
              setRemoteBuildId(data.buildId);
              foundNew = true;
            }
          }
        }

        setLastCheckedAt(Date.now());
        if (foundNew) {
          setUpdateAvailable(true);
          if (!manual && !suppressRef.current) {
            // Silently refresh SW so next tick swaps cleanly; banner also gives instant tap
            registrationRef.current?.waiting?.postMessage({ type: 'SKIP_WAITING' });
          }
          return 'updated';
        }
        return 'latest';
      } catch {
        return 'offline';
      } finally {
        setChecking(false);
      }
    },
    []
  );

  useEffect(() => {
    let hadController = Boolean(navigator.serviceWorker?.controller);
    let reloading = false;

    try {
      const updateSW = registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          if (registration) {
            registrationRef.current = registration;
            // Check shortly after boot
            setTimeout(() => {
              checkForUpdate(false);
            }, 1500);
          }
        },
        onNeedRefresh() {
          setUpdateAvailable(true);
          if (!suppressRef.current) {
            updateSWRef.current?.(true).catch(() => {});
          }
        },
        onRegisterError() {
          // non-fatal
        },
      });
      updateSWRef.current = updateSW;
    } catch {
      // ignore SW registration failure in restricted environments
    }

    const onControllerChange = () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      if (reloading) return;
      if (suppressRef.current) {
        // Don't interrupt an active exam or player mid-question — show the instant update bar
        setUpdateAvailable(true);
        return;
      }
      try {
        const lastReload = sessionStorage.getItem(RELOAD_GUARD_KEY);
        if (lastReload === (remoteBuildId ?? 'sw-changed')) return;
        sessionStorage.setItem(RELOAD_GUARD_KEY, remoteBuildId ?? 'sw-changed');
      } catch {
        // ignore
      }
      reloading = true;
      window.location.reload();
    };

    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);

    // Check instantly whenever the installed app returns to foreground or reconnects
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate(false);
      }
    };
    const onOnline = () => {
      checkForUpdate(false);
    };
    const onFocus = () => {
      checkForUpdate(false);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocus);

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkForUpdate(false);
      }
    }, 5 * 60 * 1000);

    return () => {
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [checkForUpdate, remoteBuildId]);

  return {
    buildId: BUILD_ID,
    buildTime: BUILD_TIME,
    updateAvailable,
    checking,
    lastCheckedAt,
    checkForUpdate,
    applyUpdate,
    dismissUpdate: () => setUpdateAvailable(false),
  };
}

const THEME_KEY = 'meddeck-theme-pref';
const FONT_KEY = 'meddeck-font-pref';
const DAILY_GOAL_KEY = 'meddeck-daily-goal';

export function useTheme() {
  const [theme, setTheme] = useState<ThemePref>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // ignore storage access issues
    }
    return 'system';
  });

  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      setSystemDark(mq.matches);
      const isDark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', isDark);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', isDark ? '#050507' : '#F2F2F7');
      }
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  const isDark = theme === 'dark' || (theme === 'system' && systemDark);
  const toggleDark = useCallback(() => {
    setTheme((prev) => {
      const currentlyDark = prev === 'dark' || (prev === 'system' && systemDark);
      return currentlyDark ? 'light' : 'dark';
    });
  }, [systemDark]);

  return { theme, setTheme, isDark, toggleDark };
}

export function useFontSize() {
  const [fontSize, setFontSize] = useState<FontSizePref>(() => {
    try {
      const saved = localStorage.getItem(FONT_KEY);
      if (saved === 'compact' || saved === 'default' || saved === 'large') return saved;
    } catch {
      // ignore
    }
    return 'default';
  });

  useEffect(() => {
    try {
      localStorage.setItem(FONT_KEY, fontSize);
    } catch {
      // ignore
    }
  }, [fontSize]);

  return { fontSize, setFontSize };
}

export function useDailyGoal() {
  const [dailyGoal, setDailyGoal] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem(DAILY_GOAL_KEY));
      if (Number.isFinite(raw) && raw >= 5 && raw <= 500) return Math.round(raw);
    } catch {
      // ignore
    }
    return 30;
  });

  useEffect(() => {
    try {
      localStorage.setItem(DAILY_GOAL_KEY, String(dailyGoal));
    } catch {
      // ignore
    }
  }, [dailyGoal]);

  return { dailyGoal, setDailyGoal };
}

const SOUND_KEY = 'meddeck-sound-enabled';

export function useSoundPref() {
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_KEY);
      if (saved === 'false') return false;
    } catch {
      // ignore
    }
    return true;
  });

  useEffect(() => {
    try {
      localStorage.setItem(SOUND_KEY, String(soundEnabled));
    } catch {
      // ignore
    }
  }, [soundEnabled]);

  return { soundEnabled, setSoundEnabled };
}

const BOOKMARK_FOLDERS_KEY = 'meddeck-bookmark-folders';

export const BOOKMARK_FOLDER_PRESETS = [
  'High Yield',
  'Exam Trap',
  'Weak Concepts',
  'Images to Memorize',
  'Mistake: didn’t know',
  'Mistake: confused two',
  'Mistake: misread',
];

export function useBookmarkFolders() {
  const [folders, setFolders] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(BOOKMARK_FOLDERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .map((x) => x.trim());
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARK_FOLDERS_KEY, JSON.stringify(folders));
    } catch {
      // ignore storage errors
    }
  }, [folders]);

  const addFolder = useCallback((rawName: string): string | null => {
    const name = rawName.trim();
    if (!name) return null;
    setFolders((prev) => {
      if (prev.some((f) => f.toLowerCase() === name.toLowerCase())) return prev;
      return [...prev, name];
    });
    return name;
  }, []);

  const removeFolder = useCallback((name: string) => {
    setFolders((prev) => prev.filter((f) => f.toLowerCase() !== name.toLowerCase()));
  }, []);

  return { folders, addFolder, removeFolder };
}

const SHUFFLE_OPTIONS_KEY = 'meddeck-shuffle-options';

export function useShuffleOptionsPref() {
  const [shuffleOptionsPref, setShuffleOptionsPref] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SHUFFLE_OPTIONS_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SHUFFLE_OPTIONS_KEY, String(shuffleOptionsPref));
    } catch {
      // ignore
    }
  }, [shuffleOptionsPref]);

  return { shuffleOptionsPref, setShuffleOptionsPref };
}

const USER_PROFILE_KEY = 'meddeck-user-profile';

const VALID_EXAMS = new Set<ExamTarget>(['FMGE', 'NEET_PG', 'INICET']);
const VALID_EQUATIONS = new Set<EquationPresetId>([
  'balanced',
  'blitz',
  'rapid_clear',
  'mastery_lock',
  'srs_mix',
]);
const VALID_AVATARS = new Set<MedicalAvatarId>([
  'rookie',
  'night_owl',
  'surgeon',
  'cardiologist',
  'neurologist',
  'radiologist',
  'ortho',
  'pathologist',
  'psychiatrist',
  'anesthetist',
  'resident',
  'pediatrician',
]);

export const DEFAULT_USER_PROFILE: UserProfile = {
  name: '',
  avatarId: 'surgeon',
  examTarget: 'NEET_PG',
  equationPreset: 'balanced',
  onboarded: false,
};

export function useUserProfile() {
  const [profile, setProfile] = useState<UserProfile>(() => {
    try {
      const raw = localStorage.getItem(USER_PROFILE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UserProfile>;
        return {
          name: typeof parsed.name === 'string' ? parsed.name.slice(0, 48) : '',
          avatarId: VALID_AVATARS.has(parsed.avatarId as MedicalAvatarId)
            ? (parsed.avatarId as MedicalAvatarId)
            : 'surgeon',
          examTarget: VALID_EXAMS.has(parsed.examTarget as ExamTarget)
            ? (parsed.examTarget as ExamTarget)
            : 'NEET_PG',
          equationPreset: VALID_EQUATIONS.has(parsed.equationPreset as EquationPresetId)
            ? (parsed.equationPreset as EquationPresetId)
            : 'balanced',
          onboarded: Boolean(parsed.onboarded),
        };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_USER_PROFILE;
  });

  useEffect(() => {
    try {
      localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // ignore
    }
  }, [profile]);

  const updateProfile = useCallback((patch: Partial<UserProfile>) => {
    setProfile((prev) => ({
      ...prev,
      ...patch,
      name:
        patch.name !== undefined ? patch.name.slice(0, 48) : prev.name,
    }));
  }, []);

  return { profile, setProfile, updateProfile };
}


