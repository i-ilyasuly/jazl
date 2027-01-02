// Duet 2 · 18 «Алушы көретін бет» (Figma 883:16843, түнгі 883:17065): аватар (64, жіберушінің бас әрпі), «Ерлан сізге сыйлық жіберді» (H2),
// «Әсем, сізге арналған»; көк сыйлық карточкасы «Сізге · Dämdi Doner»; «Қалай қолданамын» — 3 қадам; төменде «Сыйлықты қабылдау»,
// «Рақмет айту» (жіберушіге хабар барады, бір рет) және «21 желтоқсанға дейін қабылдай аласыз».
// Сілтеме: medeo://gift-open/<код> не medeo://open?start=gift_<код> (+native-intent.tsx). Қонақ болса — алдымен кіру.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, ApiError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useCatalog, useCatalogModel } from '@/catalog/api';
import { photoBg } from '@/catalog/OfferCard';
import { nameOf, unitWord } from '@/catalog/model';
import { useT } from '@/i18n';
import { withFeature } from '@/lib/features';
import { haptic } from '@/lib/haptics';
import { goBack } from '@/lib/nav';
import { dayTo } from '@/packs/time';
import { BigButton, NavCircle } from '@/profile/ui';
import { GiftCard, type GiftInfo } from '@/purchase/GiftCard';
import { useTheme } from '@/theme/ThemeProvider';
import { Skeleton, useToast } from '@/ui/feedback/Feedback';
import { Flower } from '@/ui/motion/Flower';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';

/** Екінші гүлдің өніп шығуы: 0–1,6 с (assets/flower/*_giftopen) */
const GROW_MS = 1700;
const ERR: Record<string, string> = { own_gift: 'Бұл — өзіңіз жіберген сыйлық', not_for_you: 'Бұл сыйлық басқа адамға арналған', gift_accepted: 'Сыйлық бұрын қабылданған', gift_expired: 'Сыйлықтың мерзімі өтті', gift_returned: 'Сыйлықтың мерзімі өтті', gift_cancelled: 'Жіберуші сыйлықты болдырмады' };

export default withFeature('gifts', GiftOpen);

function GiftOpen() {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const toast = useToast();
  const qc = useQueryClient();
  const { code } = useLocalSearchParams<{ code: string }>();
  const { status, user, requireAuth } = useAuth();
  const { model } = useCatalogModel();
  const cat = useCatalog();
  const q = useQuery({ queryKey: ['gift', code], queryFn: () => api.get<{ gift: GiftInfo }>(`/v1/gifts/${encodeURIComponent(code)}`).then((r) => r.gift), enabled: status === 'signedIn' && Boolean(code), retry: false });
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  const reduce = useReducedMotion();
  const [thanks, setThanks] = useState<'idle' | 'busy' | 'done'>('idle');
  const g = q.data;
  const vm = g ? model?.offers.find((o) => o.slug === g.offerSlug) : undefined;
  const raw = g ? cat.data?.offers.find((o) => o.slug === g.offerSlug) : undefined;
  const errCode = q.error instanceof ApiError ? q.error.code : null;
  const blocked = g ? (g.mine ? 'own_gift' : !g.forMe ? 'not_for_you' : g.status !== 'sent' ? `gift_${g.status}` : null) : null;
  const thanked = thanks === 'done' || Boolean(g?.thanked);

  const accept = async () => {
    if (!requireAuth(`/gift-open/${code}`)) return;
    setBusy(true);
    try {
      const r = await api.post<{ packId: string }>(`/v1/gifts/${encodeURIComponent(code)}/accept`, {});
      haptic.success();
      void qc.invalidateQueries({ queryKey: ['packs'] });
      void qc.invalidateQueries({ queryKey: ['gifts'] });
      toast(t('Сыйлық пакеттеріңізге қосылды'));
      // Дән екінші гүл болып өнеді, сосын пакет беті ашылады (қимыл азайтылған телефонда — бірден)
      setOpened(true);
      if (!reduce) await new Promise((done) => setTimeout(done, GROW_MS));
      router.replace({ pathname: '/pack/[id]', params: { id: r.packId } });
    } catch (e) { toast(t(ERR[e instanceof ApiError ? e.code : ''] ?? 'Қабылданбады. Қайталап көріңіз'), 'error'); }
    finally { setBusy(false); }
  };
  const thank = async () => {
    setThanks('busy');
    try { await api.post(`/v1/gifts/${encodeURIComponent(code)}/thanks`, {}); haptic.success(); setThanks('done'); toast(t('Рақметіңіз жіберушіге жетті')); }
    catch (e) { setThanks('idle'); toast(t(ERR[e instanceof ApiError ? e.code : ''] ?? 'Жіберілмеді. Қайталап көріңіз'), 'error'); }
  };

  const units = g ? `${g.units} ${raw ? unitWord(raw.unitName, g.units, lang) : ''}`.trim() : '';
  const name = vm?.name ?? (g ? nameOf(g, lang) : '');
  const steps = g ? [t('Қабылдаңыз — пакет «Пакеттерім» бетіне түседі'), t('Кассада QR көрсетіңіз'), tt('{0} күн ішінде {1} рет қолданыңыз', [g.validDays, g.units])] : [];

  return (
    <View style={{ flex: 1, backgroundColor: c.dBg }} testID="gift-open">
      <View style={{ position: 'absolute', top: ins.top + z(2), left: z(16), zIndex: 2 }}><NavCircle icon="back" label={t('Артқа')} onPress={goBack} testID="nav-back" /></View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: ins.top + z(42), paddingHorizontal: z(16), gap: z(18), paddingBottom: z(24) }}>
        {status !== 'signedIn' ? (
          <View style={{ alignItems: 'center', gap: z(6) }}>
            <Text type="h2" align="center">{t('Сізге сыйлық!')}</Text>
            <Text type="body" color="ink2" align="center">{t('Сыйлықты көру және алу үшін Medeo-ға кіріңіз.')}</Text>
          </View>
        ) : q.isLoading ? (
          <><Skeleton height={130} radius={24} /><Skeleton height={170} radius={24} /><Skeleton height={150} radius={24} /></>
        ) : !g ? (
          <View style={{ alignItems: 'center', gap: z(6) }}>
            <Text type="h2" align="center">{errCode === 'not_found' ? t('Сыйлық табылмады') : t('Байланыс жоқ')}</Text>
            <Text type="body" color="ink2" align="center">{t('Сілтемені жіберушіден қайта сұраңыз.')}</Text>
          </View>
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: z(6) }}>
              <Flower scene={opened ? 'giftOpen' : 'gift'} size={z(150)} style={{ marginBottom: z(6) }} />
              <Text type="h2" align="center" testID="gift-open-title">{g.from ? tt('{0} сізге сыйлық жіберді', [g.from]) : t('Сізге сыйлық келді')}</Text>
              {user?.firstName ? <Text type="body" color="ink2" align="center">{tt('{0}, сізге арналған', [user.firstName])}</Text> : null}
            </View>
            <GiftCard testID="gift-open-card" top={tt('Сізге · {0}', [g.venue])} title={`${name} · ${units}`} sub={`${g.venue} · ${tt('{0} күн', [g.validDays])}`}
              photo={g.photo ?? vm?.photo ?? null} photoBg={vm ? photoBg[vm.kind] : 'surface2'} message={g.message} />
            <View style={{ backgroundColor: c.dSurface, borderRadius: z(24), overflow: 'hidden' }} testID="gift-howto">
              {steps.map((x, i) => (
                <View key={i} style={[s.row, { paddingHorizontal: z(16), paddingVertical: z(12), gap: z(12) }, i < steps.length - 1 ? { borderBottomWidth: 1, borderBottomColor: c.line } : null]}>
                  <View style={{ width: z(28), height: z(28), borderRadius: z(14), backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Text type="caption" color="accentInk">{String(i + 1)}</Text></View>
                  <Text type="body" style={{ flex: 1 }}>{x}</Text>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
      {status !== 'signedIn' || g ? (
        <View style={{ paddingTop: z(12), paddingHorizontal: z(16), paddingBottom: Math.max(ins.bottom, z(34)), gap: z(10), backgroundColor: c.sheet, borderTopWidth: 1, borderTopColor: c.line }}>
          {status !== 'signedIn' ? <BigButton testID="gift-login" title={t('Кіру')} onPress={() => requireAuth(`/gift-open/${code}`)} />
            : blocked ? <Text type="bodyStrong" color="dDanger" align="center" testID="gift-blocked">{t(ERR[blocked] ?? 'Сыйлықтың мерзімі өтті')}</Text>
            : <BigButton testID="gift-accept" title={t('Сыйлықты қабылдау')} busy={busy} onPress={() => void accept()} />}
          {g && !g.mine && g.forMe && g.status !== 'cancelled' && g.status !== 'returned' ? (
            <Pressable testID="gift-thanks" disabled={thanked || thanks === 'busy'} onPress={() => void thank()} accessibilityRole="button"
              style={{ height: z(52), borderRadius: 999, alignItems: 'center', justifyContent: 'center', opacity: thanks === 'busy' ? 0.5 : 1 }}>
              <Text type="button" color={thanked ? 'ink3' : 'ink'}>{thanked ? t('Рақмет айтылды') : t('Рақмет айту')}</Text>
            </Pressable>
          ) : null}
          {g && !blocked ? <Text type="caption" color="ink2" align="center" testID="gift-until">{tt('{0} дейін қабылдай аласыз', [dayTo(new Date(g.expiresAt), lang)])}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
