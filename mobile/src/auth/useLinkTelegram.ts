// Профильден Telegram-ды байлау (H4, 2026-12-04): кірумен бірдей бот жолы — t.me/<бот>?start=login_<кілт> → ботта «Растау» →
// қосымша POST /v1/me/identities/telegram/poll арқылы күтеді (1,5 с сайын және қосымшаға оралғанда, 5 минут).
// Аккаунттар біріктірілмейді: Telegram басқа аккаунтта болса — түсінікті қате.
import * as Linking from 'expo-linking';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError } from '@/api';
import { telegramLinkConfirm, telegramLinkStart } from '@/auth/api';

import type { MergeInfo } from '@/auth/MergeSheet';

export type LinkTgState = 'idle' | 'waiting' | 'done' | 'in_use' | 'expired' | 'error';

export function useLinkTelegram(onLinked: () => void) {
  const [state, setState] = useState<LinkTgState>('idle');
  const [inUse, setInUse] = useState<MergeInfo | null>(null);
  const tok = useRef<{ token: string; until: number } | null>(null);
  const done = useRef(false);

  const start = useCallback(async () => {
    try {
      setInUse(null);
      const st = await telegramLinkStart();
      tok.current = { token: st.token, until: Date.now() + st.expiresIn * 1000 };
      done.current = false;
      setState('waiting');
      await Linking.openURL(st.app).catch(() => Linking.openURL(st.url));
    } catch { setState('error'); }
  }, []);

  useEffect(() => {
    if (state !== 'waiting') return;
    let alive = true;
    const check = async () => {
      const k = tok.current;
      if (!k || done.current) return;
      if (Date.now() > k.until + 60_000) { tok.current = null; if (alive) setState('expired'); return; }
      try {
        const r = await telegramLinkConfirm(k.token);
        if (alive && r.ok) { done.current = true; tok.current = null; setState('done'); onLinked(); }
      } catch (e) {
        if (!alive || !(e instanceof ApiError)) return;
        if (e.code === 'expired') { tok.current = null; setState('expired'); }
        else if (e.code === 'identity_in_use' || e.code === 'telegram_mismatch') {
          tok.current = null;
          setInUse({ mergeable: Boolean(e.data?.mergeable), ticket: typeof e.data?.ticket === 'string' ? e.data.ticket : null });
          setState('in_use');
        }
      }
    };
    const id = setInterval(() => void check(), 1500);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void check(); });
    return () => { alive = false; clearInterval(id); sub.remove(); };
  }, [state, onLinked]);

  return { state, inUse, start, reset: () => { setInUse(null); setState('idle'); } };
}
