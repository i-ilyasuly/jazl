// 20-G3 — Сыйлықты ашу, алушы (Figma 99:216): күлгін фон (нүктелер), сыйлық суреті; төменгі панель (бұрыш 28) — «Сізге сыйлық!» 28 Bold,
// «Жіберуші: Айгерім», құттықтау (ақ жол), пакет карточкасы, «Қабылдау мерзімі · 5 күн қалды», «Сыйлықты алу», «Сыйлықты басқа мекемеге ауыстыру мүмкін емес.»
// Сілтеме: medeo://gift-open/<код> не t.me/…?startapp=gift_<код> (+native-intent.tsx). Қонақ болса — алдымен кіру.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, ApiError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { money, useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { haptic } from '@/lib/haptics';
import { StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { GiftBox } from '@/ui/GiftBox';
import { Skeleton, useToast } from '@/ui/Feedback';
import { FlipCard, FlipHint } from '@/ui/FlipCard';
import { GlassButton } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { useNow } from '@/packs/time';
import { useCatalogModel } from '@/catalog/api';

type G = { code: string; status: string; title: string; offerSlug: string; venue: string; units: number; validDays: number; from: string | null; message: string | null; expiresAt: string; mine: boolean; forMe: boolean };
const ERR: Record<string, string> = { own_gift: 'Бұл — өзіңіз жіберген сыйлық', not_for_you: 'Бұл сыйлық басқа адамға арналған', gift_accepted: 'Сыйлық бұрын қабылданған', gift_expired: 'Сыйлықтың мерзімі өтті', gift_returned: 'Сыйлықтың мерзімі өтті', gift_cancelled: 'Жіберуші сыйлықты болдырмады' };

export default function GiftOpen() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const toast = useToast();
  const qc = useQueryClient();
  const now = useNow();
  const { code } = useLocalSearchParams<{ code: string }>();
  const { status, requireAuth } = useAuth();
  const { model } = useCatalogModel();
  const q = useQuery({ queryKey: ['gift', code], queryFn: () => api.get<{ gift: G }>(`/v1/gifts/${encodeURIComponent(code)}`).then((r) => r.gift), enabled: status === 'signedIn' && Boolean(code), retry: false });
  const [busy, setBusy] = useState(false);
  const g = q.data;
  const vm = g ? model?.offers.find((o) => o.slug === g.offerSlug) : undefined;
  const days = g ? Math.max(0, Math.ceil((Date.parse(g.expiresAt) - now) / 86_400_000)) : 0;
  const errCode = q.error instanceof ApiError ? q.error.code : null;
  const blocked = g ? (g.mine ? 'own_gift' : !g.forMe ? 'not_for_you' : g.status !== 'sent' ? `gift_${g.status}` : null) : null;

  const accept = async () => {
    if (!requireAuth(`/gift-open/${code}`)) return;
    setBusy(true);
    try {
      const r = await api.post<{ packId: string }>(`/v1/gifts/${encodeURIComponent(code)}/accept`, {});
      haptic.success();
      void qc.invalidateQueries({ queryKey: ['packs'] });
      void qc.invalidateQueries({ queryKey: ['gifts'] });
      toast(t('Сыйлық пакеттеріңізге қосылды'));
      router.replace({ pathname: '/pack/[id]', params: { id: r.packId } });
    } catch (e) { toast(t(ERR[e instanceof ApiError ? e.code : ''] ?? 'Қабылданбады. Қайталап көріңіз'), 'error'); }
    finally { setBusy(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.violet }} testID="gift-open">
      {DOTS.map(([x, y, r], i) => <View key={i} style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, width: r, height: r, borderRadius: r / 2, backgroundColor: 'rgba(255,255,255,0.55)' }} />)}
      <GlassButton clear icon="back" label={t('Артқа')} onPress={goBack} testID="nav-back" style={[s.back, { top: ins.top + 6 }]} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: ins.top }}>
        <GiftBox open={Boolean(g)} />
      </View>
      <View style={[s.panel, { backgroundColor: c.bg, paddingBottom: Math.max(ins.bottom, 16) + 10 }]}>
        {status !== 'signedIn' ? (
          <>
            <Text size={28} weight="bold">{t('Сізге сыйлық!')}</Text>
            <Text size={15} color="ink2">{t('Сыйлықты көру және алу үшін Medeo-ға кіріңіз.')}</Text>
            <Pressable testID="gift-login" onPress={() => requireAuth(`/gift-open/${code}`)} style={[s.btn, { backgroundColor: c.ink }]}><Text size={17} weight="semibold" color="bg">{t('Кіру')}</Text></Pressable>
          </>
        ) : q.isLoading ? (
          <><Skeleton height={34} width="60%" /><Skeleton height={47} /><Skeleton height={80} /></>
        ) : !g ? (
          <>
            <Text size={24} weight="bold">{errCode === 'not_found' ? t('Сыйлық табылмады') : t('Байланыс жоқ')}</Text>
            <Text size={15} color="ink2">{t('Сілтемені жіберушіден қайта сұраңыз.')}</Text>
          </>
        ) : (
          <>
            <Text size={28} weight="bold">{t('Сізге сыйлық!')}</Text>
            <Text size={14} color="ink2">{t('Жіберуші:')} <Text size={14} weight="semibold">{g.from ?? t('Аноним')}</Text></Text>
            {(() => {
              const pack = (
                <View style={[s.card, { backgroundColor: c.surface }, g.message ? s.cardTall : null]}>
                  <View style={[s.pic, { backgroundColor: c.fill }]}>{vm?.photo ? <Image source={{ uri: vm.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text size={16} weight="semibold" numberOfLines={1}>{g.title.split(' · ')[0]}</Text>
                    <Text size={13} color="ink2" numberOfLines={2}>{`${g.venue} · ${tt('{0} күн, қабылдаған соң', [g.validDays])}`}</Text>
                  </View>
                  {vm ? <Text size={16} weight="bold">{money(vm.price)}</Text> : null}
                  {g.message ? <FlipHint><Icon name="gRenew" size={13} color="ink3" /><Text size={11} color="ink3">{t('Хат')}</Text></FlipHint> : null}
                </View>
              );
              if (!g.message) return <Animated.View entering={reduceMotion ? undefined : FadeInUp.delay(550).springify().damping(15)}>{pack}</Animated.View>;
              // 35-құжат 3.7: тілек хаты карточканың артында — бет ашылғанда өзі бір рет аударылып көрсетеді, түртсе қайта аударылады
              return (
                <Animated.View entering={reduceMotion ? undefined : FadeInUp.delay(550).springify().damping(15)}>
                  <FlipCard testID="gift-flip" height={112} autoFlipDelay={1300} label={`${g.title.split(' · ')[0]}. ${g.from ?? t('Аноним')}: «${g.message}»`} front={pack} back={
                    <View style={[s.letter, { backgroundColor: c.yellowSoft }]}>
                      <Text size={15} numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.85}>{`«${g.message}»`}</Text>
                      <Text size={13} weight="semibold" color="ink2" align="right">{`— ${g.from ?? t('Аноним')}`}</Text>
                      <FlipHint><Icon name="gRenew" size={13} color="ink3" /><Text size={11} color="ink3">{t('Пакет')}</Text></FlipHint>
                    </View>} />
                </Animated.View>
              );
            })()}
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text size={14} color="ink2" style={{ flex: 1 }}>{t('Қабылдау мерзімі')}</Text>
              {blocked ? null : <StatusTag tone="yellow" icon="gClock" text={tt('{0} күн қалды', [days])} />}
            </View>
            {blocked ? <Text size={15} weight="semibold" color="red" align="center" testID="gift-blocked">{t(ERR[blocked] ?? 'Сыйлықтың мерзімі өтті')}</Text>
              : <Pressable testID="gift-accept" disabled={busy} onPress={() => void accept()} style={[s.btn, { backgroundColor: c.ink, opacity: busy ? 0.6 : 1 }]}><Text size={17} weight="semibold" color="bg">{busy ? '…' : t('Сыйлықты алу')}</Text></Pressable>}
            <Text size={12} color="ink3" align="center">{t('Сыйлықты басқа мекемеге ауыстыру мүмкін емес.')}</Text>
          </>
        )}
      </View>
    </View>
  );
}

const DOTS: [number, number, number][] = [[8, 9, 5], [14, 13, 3], [26, 6, 4], [70, 8, 4], [82, 14, 3], [88, 6, 5], [12, 44, 4], [86, 38, 3], [20, 40, 3], [78, 46, 5], [60, 4, 3], [40, 12, 3]];

const s = StyleSheet.create({
  back: { position: 'absolute', left: 10, zIndex: 2 },
  panel: { borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 24, paddingHorizontal: 20, gap: 12 },
  cardTall: { height: 112 },
  letter: { flex: 1, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, gap: 8, justifyContent: 'center' },
  card: { borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pic: { width: 48, height: 48, borderRadius: 12, overflow: 'hidden' },
  btn: { height: 51, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
