import type { VisitRecord, VisitStats } from './visitRules';

export interface VisitStreamEvent {
  type: 'connected' | 'visit:created' | 'visit:updated';
  visit?: VisitRecord;
  stats?: VisitStats;
  timestamp?: string;
}

export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number, gainVal: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playTone(587.33, now, 0.16, 0.12); // D5
    playTone(880, now + 0.14, 0.24, 0.14); // A5
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Abaikan bila kebijakan autoplay browser menahan audio
  }
}

export function isDesktopNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getDesktopNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isDesktopNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestDesktopNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!isDesktopNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showDesktopNotification(title: string, body: string, tag = 'me-tamiu-visit'): void {
  if (!isDesktopNotificationSupported() || Notification.permission !== 'granted') {
    return;
  }
  try {
    const note = new Notification(title, {
      body,
      tag,
      renotify: true,
    } as NotificationOptions);
    note.onclick = () => {
      window.focus();
      note.close();
    };
  } catch {
    // Abaikan jika browser membatasi Notification constructor di konteks iframe
  }
}

export function subscribeVisitEvents(
  token: string,
  callbacks: {
    onEvent: (event: VisitStreamEvent) => void;
    onUnauthorized: () => void;
  }
): () => void {
  const controller = new AbortController();
  let stopped = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = async () => {
    if (stopped) return;
    try {
      const response = await fetch('/api/visits/stream', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        stopped = true;
        callbacks.onUnauthorized();
        return;
      }

      if (!response.ok || !response.body) {
        throw new Error(`Stream status ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundaryIndex = buffer.indexOf('\n\n');
        while (boundaryIndex !== -1) {
          const rawBlock = buffer.slice(0, boundaryIndex);
          buffer = buffer.slice(boundaryIndex + 2);
          boundaryIndex = buffer.indexOf('\n\n');

          if (!rawBlock.trim() || rawBlock.startsWith(':')) continue;

          let eventType: VisitStreamEvent['type'] = 'visit:created';
          const dataLines: string[] = [];
          for (const line of rawBlock.split('\n')) {
            if (line.startsWith('event:')) {
              const name = line.slice(6).trim();
              if (name === 'connected' || name === 'visit:created' || name === 'visit:updated') {
                eventType = name;
              }
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }

          if (dataLines.length > 0) {
            try {
              const parsed = JSON.parse(dataLines.join('\n')) as Omit<VisitStreamEvent, 'type'>;
              callbacks.onEvent({ type: eventType, ...parsed });
            } catch {
              // Abaikan frame malformed
            }
          }
        }
      }
    } catch {
      if (stopped || controller.signal.aborted) return;
    }

    if (!stopped && !controller.signal.aborted) {
      retryTimer = setTimeout(() => {
        connect();
      }, 4000);
    }
  };

  connect();

  return () => {
    stopped = true;
    if (retryTimer) clearTimeout(retryTimer);
    controller.abort();
  };
}
