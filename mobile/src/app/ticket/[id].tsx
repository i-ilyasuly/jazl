// Тапсырыс билеті және жоспар — Duet (27-блок, 14 «Жіберілді · күту», Figma 834:9265; түнгісі 834:9675).
// Навигация: ✕ (44 dSurface, белгіше 14) · H3 «Тапсырыс №12» · «?» (көмек беті). Мазмұн 16 төмен, аралық 16.
// Уақыт: Body strong accentInk «Дайындалып жатыр», Display «≈ 4 мин», Caption ink2 «Dämdi Doner · дайын болғанда хабарлаймыз» (шегініс 8/0/4, аралық 4).
// Кезеңдер: үш жолақ (6, бұрышы 3, аралық 6) — өткені accent, ағымдағысы accentSoft + ішінара accent, келесісі line;
// атаулары Caption: «Қабылданды» ink · «Дайындалуда» accentInk · «Дайын» ink3 (сервер: sent → accepted → ready; 5 с сайын жаңарады).
// Код картасы: dSurface 24, шегініс 18/16, аралық 12 — «Кассаға айтыңыз», 4 ұяшық 56×64 (бұрышы 14, accentSoft, H1 accentInk, аралық 8),
// «Тапсырыс нөмірі №12» (басып көшіріледі). Тапсырыс картасы (сурет 44, бұрышы 10) және мекенжай картасы (белгі 44 accentSoft, «Бағыт» accentInk).
// Төменгі бөлік: «Тапсырыстан бас тарту» (Duet/Батырма «Қосымша») + Caption ink3. Сервердің шын ережесі: «қазір» тапсырысынан мекеме
// қабылдағанша ғана бас тартуға болады (бірлік пакетке қайтады) — Figma-дағы «2 минут ішінде тегін» ережесі серверде жоқ, сондықтан жазылмады.
// Жоспар (Figma-да жеке жақтау жоқ — осы стильмен): «Жоспарланды» · Display сағаты · «Сейсенбі, 15 желтоқсан · мекеме», код, карталар,
// төменде «Бас тарту» + «Ауыстыру» және 2 сағат ережесі; бас тарту парағы (2 сағаттан көп қалса тегін — жасыл, аз қалса — сары ескерту).
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useCatalog } from '@/catalog/api';
import { WEEKDAY_EN, WEEKDAY_KK, WEEKDAY_RU } from '@/catalog/dict';
import { distanceKm, fmtKm, nameOf } from '@/catalog/model';
import { byLang, useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { useSensitive } from '@/lib/sensitive';
import { useLocation } from '@/location/LocationProvider';
import { actionError, cancelOrder, usePackBranches, useOrders, usePacks, useRefreshPacks, type Order } from '@/packs/api';
import { Thumb } from '@/packs/PackCardParts';
import { usePinGate } from '@/packs/PinSheet';
import { choiceItem } from '@/packs/Choice';
import { dayMonth, hhmm, useNow, wall } from '@/packs/time';
import { usePackVM } from '@/packs/view';
import { BigButton, NavCircle, Page } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Skeleton, useToast } from '@/ui/feedback/Feedback';
import { HoldButton } from '@/ui/primitives/HoldButton';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { Text } from '@/ui/primitives/Text';

const FREE_MS = 2 * 3600_000;
const PREP_MS = 15 * 60_000; // «≈15 минутта дайын» (тапсырыс беті) — уақыт осыдан есептеледі
const LIVE: Order['status'][] = ['sent', 'accepted', 'ready'];

export default function TicketScreen() {
  useSensitive('ticket'); // H5 · P3: тапсырыс коды
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const { status, requireAuth } = useAuth();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const reduce = useReducedMotion();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const { coords } = useLocation();
  const ordersQ = useOrders(id);
  const packsQ = usePacks();
  const refresh = useRefreshPacks();
  const cat = useCatalog();
  const { gate, sheet: pinSheet } = usePinGate();
  const [ask, setAsk] = useState(false);
  const now = useNow(30_000);
  const [busy, setBusy] = useState(false);
  const o = ordersQ.data?.find((x) => x.id === id);
  const prevStatus = useRef<Order['status'] | undefined>(undefined);
  useEffect(() => {
    const prev = prevStatus.current;
    prevStatus.current = o?.status;
    if (prev && LIVE.includes(prev) && o?.status && !LIVE.includes(o.status)) void packsQ.refetch();
  }, [o?.status, packsQ]);
  const pack = packsQ.data?.find((p) => p.id === o?.packId);
  const vm = usePackVM(pack);
  const brQ = usePackBranches(o?.packId);
  const branch = brQ.data?.find((b) => b.id === o?.branchId);
  const close = () => { if (router.canGoBack()) router.back(); else router.replace('/packs'); };
  // Таңдау (соус…) орысша: ұсыныстың choices тізімінен
  const choiceText = useMemo(() => {
    if (!o?.choice) return '';
    const chs = pack?.offer?.choices ?? cat.data?.offers.find((x) => x.slug === o.offerSlug)?.details?.choices ?? [];
    return Object.entries(o.choice).map(([key, v]) => {
      const ch = chs.find((x) => x.key === key);
      const i = ch ? ch.items.indexOf(v) : -1;
      return choiceItem(ch, i, lang) ?? v;
    }).join(' · ');
  }, [o, pack?.offer?.choices, cat.data, lang]);

  const lead = <NavCircle icon="x" size={14} strokePx={1.17 * k} label={t('Жабу')} onPress={close} testID="ticket-close" />;
  const help = (
    <Pressable testID="ticket-help" accessibilityRole="button" accessibilityLabel={t('Көмек')} onPress={() => router.push('/help')} hitSlop={6} scaleTo={0.92}
      style={{ width: z(44), height: z(44), borderRadius: 999, backgroundColor: c.dSurface, alignItems: 'center', justifyContent: 'center' }}>
      <Text type="bodyStrong">?</Text>
    </Pressable>
  );

  if (status !== 'signedIn') {
    return (
      <Page title={t('Тапсырыс')} lead={lead} right={help} top={16} gap={16} testID="ticket-guest">
        <View style={{ alignItems: 'center', paddingVertical: z(40), gap: z(12) }}>
          <Text type="h2" align="center">{t('Көру үшін кіріңіз')}</Text>
          <Button title={t('Кіру')} onPress={() => requireAuth(`/ticket/${encodeURIComponent(id ?? '')}`)} />
        </View>
      </Page>
    );
  }
  if (!o) {
    if (ordersQ.isSuccess || ordersQ.isError) {
      return (
        <Page title={t('Тапсырыс')} lead={lead} right={help} top={16} gap={16} testID="ticket-missing">
          <View style={{ alignItems: 'center', paddingVertical: z(40), gap: z(12) }}>
            <Text type="h2" align="center">{t('Тапсырыс табылмады')}</Text>
            <Button variant="secondary" title={t('Артқа')} onPress={close} />
          </View>
        </Page>
      );
    }
    return (
      <Page title={t('Тапсырыс')} lead={lead} right={help} top={16} gap={16} testID="ticket-loading">
        <Skeleton height={z(104)} radius={z(16)} /><Skeleton height={z(32)} /><Skeleton height={z(164)} radius={z(24)} />
      </Page>
    );
  }

  const plan = o.type === 'plan';
  const live = LIVE.includes(o.status);
  const title = nameOf(o, lang).split(' · ')[0];
  const product = [vm?.product || title, choiceText].filter(Boolean).join(' · ');
  const unit = vm ? vm.unitWord(1) : t('бірлік');
  // Бас тартылған / жетпеген / аяқталған тапсырыста «пакеттен 1 … қалады» деп жазбаймыз — тек пакеттің қазіргі қалдығы
  const left = !pack ? tt('Пакеттен 1 {0}', [unit]) : live ? tt('Пакеттен 1 {0} · {1} / {2} қалады', [unit, pack.unitsLeft, pack.unitsTotal]) : tt('{0} пакеті · {1} / {2} қалды', [vm?.name ?? title, pack.unitsLeft, pack.unitsTotal]);
  const km = coords && branch?.lat != null && branch.lng != null ? distanceKm(coords, { lat: branch.lat, lng: branch.lng }) : null;
  const walk = km != null && km <= 3 ? ` · ${tt('жаяу {0} мин', [Math.max(1, Math.round(km * 12))])}` : ''; // 5 км/сағ
  const directions = () => {
    if (branch?.lat == null || branch.lng == null) return;
    const ll = `${branch.lat},${branch.lng}`;
    const url = Platform.OS === 'ios' ? `maps://?daddr=${ll}` : Platform.OS === 'android' ? `geo:0,0?q=${ll}(${encodeURIComponent(o.venue ?? '')})` : `https://www.google.com/maps/dir/?api=1&destination=${ll}`;
    Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${ll}`));
  };
  const doCancel = () => {
    setBusy(true);
    gate(async () => { await cancelOrder(o.id); setAsk(false); setBusy(false); haptic.success(); toast(t('Бас тартылды — бірлік пакетке қайтты')); await refresh(); close(); },
      (e) => { setBusy(false); haptic.error(); toast(t(actionError(e instanceof ApiError ? e.code : undefined)), 'error'); },
      { title: t('Тапсырыстан бас тарту'), pill: vm ? { text: `${vm.name} · ${vm.venueName}`, photo: vm.photo } : undefined, onCancel: () => setBusy(false) });
  };

  // ── Уақыт блогы: шағын күй · үлкен уақыт · түсініктеме
  const at = plan && o.scheduledAt ? new Date(o.scheduledAt) : null;
  const elapsed = now - Date.parse(o.createdAt);
  const step = o.status === 'ready' || o.status === 'done' ? 3 : o.status === 'accepted' ? 1 : 0; // ағымдағы кезең (0..2), 3 — бәрі өтті
  let head: { text: string; tone: 'accentInk' | 'success' | 'dDanger' | 'ink2' };
  let big: string | null;
  let sub: string;
  if (o.status === 'cancelled') { head = { text: t('Бас тартылды'), tone: 'dDanger' }; big = null; sub = t('Бірлік пакетке қайтарылды — ештеңе жоғалтпадыңыз.'); }
  else if (o.status === 'failed') { head = { text: t('Мекеме тапсырысты орындамады'), tone: 'dDanger' }; big = null; sub = t('Бірлік пакетке қайтарылды — ештеңе жоғалтпадыңыз. Жоспарлап көріңіз не мекемеге барып, QR-ды сканерлеңіз.'); }
  else if (o.status === 'missed' && plan) { head = { text: t('Жоспар уақыты өтіп кетті'), tone: 'dDanger' }; big = null; sub = t('Кассада код айтылмады — бірлік пакеттен жұмсалды. Бұл қате болса, көмекке жазыңыз.'); }
  else if (o.status === 'missed') { head = { text: t('Тапсырыс алынбады'), tone: 'dDanger' }; big = null; sub = t('Мекеме дайындады, бірақ тапсырыс алынбады — бірлік пакеттен жұмсалды.'); }
  else if (plan && at) {
    head = { text: o.status === 'done' ? t('Орындалды') : o.kind === 'hair' ? t('Жазылдыңыз') : t('Жоспарланды'), tone: o.status === 'done' ? 'success' : 'accentInk' };
    const w = wall(at); // мекеменің (Алматы) уақыты
    big = hhmm(w);
    sub = [`${byLang(lang, { kk: WEEKDAY_KK, ru: WEEKDAY_RU, en: WEEKDAY_EN })[(w.getDay() + 6) % 7]}, ${dayMonth(w, lang)}`, o.venue].filter(Boolean).join(' · ');
  } else if (o.status === 'done') { head = { text: t('Тапсырыс берілді'), tone: 'success' }; big = t('Рақмет!'); sub = o.venue ?? ''; }
  else if (o.status === 'ready') { head = { text: t('Тапсырыс дайын'), tone: 'success' }; big = t('Алып кетіңіз'); sub = [o.venue, t('кассада кодты айтыңыз')].filter(Boolean).join(' · '); }
  else {
    head = { text: o.status === 'accepted' ? t('Дайындалып жатыр') : t('Мекеме қабылдауда'), tone: 'accentInk' };
    big = `≈ ${tt('{0} мин', [Math.max(1, Math.ceil((PREP_MS - elapsed) / 60_000))])}`;
    sub = [o.venue, t('дайын болғанда хабарлаймыз')].filter(Boolean).join(' · ');
  }
  const progress = Math.min(0.9, Math.max(0.15, elapsed / PREP_MS));
  const stages = [t('Қабылданды'), t('Дайындалуда'), t('Дайын')];
  const showCode = live;
  const shut = live && Boolean(o.closed); // мекеме бұл уақытты жауып тастады (plan және now екеуінде де, #12)
  const free = plan && at ? shut || at.getTime() - now >= FREE_MS : shut || o.status === 'sent';

  const bottom = !live ? undefined : plan ? (
    <>
      <View style={{ flexDirection: 'row', gap: z(8) }}>
        <View style={{ flex: 1 }}><BigButton testID="plan-cancel" tone="soft" title={t('Бас тарту')} onPress={() => setAsk(true)} /></View>
        <View style={{ flex: 1 }}><BigButton testID="plan-move" title={t('Ауыстыру')} disabled={!free} onPress={() => router.push({ pathname: '/plan/[pack]', params: { pack: o.packId, branch: o.branchId, move: o.id, choice: o.choice ? JSON.stringify(o.choice) : '' } })} /></View>
      </View>
      <Text type="caption" color="ink3" align="center">{shut ? t('Мекеме жабық болатындықтан, ауыстыру мен бас тарту тегін') : t('2 сағат қалғанша ауыстыру мен бас тарту тегін')}</Text>
    </>
  ) : o.status === 'ready' && !shut ? undefined : (
    <>
      <BigButton testID="order-cancel" tone="soft" title={t('Тапсырыстан бас тарту')} disabled={!free} busy={busy} onPress={() => setAsk(true)} />
      <Text type="caption" color="ink3" align="center">{shut ? t('Мекеме жабық болатындықтан, бас тарту тегін') : free ? tt('Мекеме қабылдағанша · {0} пакетке қайтады', [unit]) : t('Мекеме қабылдады — енді бас тарту мүмкін емес')}</Text>
    </>
  );

  return (
    <Page title={tt('Тапсырыс №{0}', [o.no])} lead={lead} right={help} top={16} gap={16} bottom={bottom} bottomGap={8} testID={plan ? 'ticket-plan' : 'ticket-order'}>
      <View style={{ alignItems: 'center', gap: z(4), paddingTop: z(8), paddingBottom: z(4) }} accessibilityLiveRegion="polite">
        <Text type="bodyStrong" color={head.tone} align="center" accessibilityRole="header">{head.text}</Text>
        {big ? <Text type="display" align="center" numberOfLines={1} adjustsFontSizeToFit>{big}</Text> : null}
        {sub ? <Text type="caption" color="ink2" align="center">{sub}</Text> : null}
      </View>

      {shut ? (
        <View testID="ticket-closed" accessibilityRole="alert" style={{ gap: z(4), padding: z(16), borderRadius: z(16), backgroundColor: c.warningSoft }}>
          <Text type="bodyStrong" color="warning">{t('Мекеме бұл уақытта жабық болады')}</Text>
          <Text type="caption" color="ink">{t('Жоспарды басқа уақытқа тегін ауыстырыңыз не бас тартыңыз. Ештеңе істемесеңіз де, бірлік пакетке қайтады.')}</Text>
        </View>
      ) : null}

      {!plan && (live || o.status === 'done') ? (
        <View style={{ gap: z(8) }} accessibilityLabel={stages[Math.min(step, 2)]}>
          <View style={{ flexDirection: 'row', gap: z(6) }}>
            {stages.map((s, i) => (
              <View key={s} style={{ flex: 1, height: z(6), borderRadius: z(3), overflow: 'hidden', backgroundColor: i < step ? c.accent : i === step ? c.rail : c.off }}>
                {i === step ? <View style={{ width: `${progress * 100}%`, height: '100%', borderRadius: z(3), backgroundColor: c.accent }} /> : null}
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {stages.map((s, i) => <Text key={s} type="caption" color={i < step ? 'ink' : i === step ? 'accentInk' : 'ink3'}>{s}</Text>)}
          </View>
        </View>
      ) : null}

      {showCode ? (
        <Pressable testID="ticket-code" accessibilityLabel={tt('Код {0}. Басып көшіріңіз', [o.code.split('').join(' ')])} onPress={() => { void Clipboard.setStringAsync(o.code); toast(t('Код көшірілді')); }} scaleTo={0.98}
          style={{ alignItems: 'center', gap: z(12), paddingVertical: z(18), paddingHorizontal: z(16), borderRadius: z(24), backgroundColor: c.dSurface }}>
          <Text type="caption" color="ink2">{t('Кассаға айтыңыз')}</Text>
          <View style={{ flexDirection: 'row', gap: z(8) }}>
            {o.code.split('').map((d, i) => (
              <Animated.View key={i} entering={reduce ? undefined : FadeInDown.delay(120 + i * 60).duration(260)}
                style={{ width: z(56), height: z(64), borderRadius: z(14), backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Text type="h1" color="accentInk">{d}</Text>
              </Animated.View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(6) }}>
            <Text type="caption" color="ink2">{t('Тапсырыс нөмірі')}</Text>
            <Text type="bodyStrong">№{o.no}</Text>
          </View>
        </Pressable>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), padding: z(12), borderRadius: z(16), backgroundColor: c.dSurface }}>
        {vm ? <Thumb vm={vm} size={z(44)} r={z(10)} /> : <Skeleton height={z(44)} width={z(44)} radius={z(10)} />}
        <View style={{ flex: 1, gap: z(2) }}>
          <Text type="bodyStrong" numberOfLines={1}>{product}</Text>
          <Text type="caption" color="ink2" numberOfLines={1}>{left}</Text>
        </View>
      </View>

      <Pressable testID="ticket-dir" onPress={branch?.lat != null ? directions : undefined} scaleTo={branch?.lat != null ? 0.99 : 1} accessibilityRole={branch?.lat != null ? 'button' : undefined}
        style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), padding: z(12), borderRadius: z(16), backgroundColor: c.dSurface }}>
        <View style={{ width: z(44), height: z(44), borderRadius: z(10), backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="gPin20" size={z(20)} color="accentInk" strokePx={1.67 * k} />
        </View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text type="bodyStrong" numberOfLines={1} selectable>{o.address ?? ''}</Text>
          <Text type="caption" color="ink2" numberOfLines={1}>{km != null ? `${fmtKm(km)}${walk}` : (o.venue ?? '')}</Text>
        </View>
        {branch?.lat != null ? <Text type="bodyStrong" color="accentInk">{`${t('Бағыт')} ›`}</Text> : null}
      </Pressable>

      {live ? (
        <Sheet open={ask} onClose={() => { if (!busy) setAsk(false); }} padX={16}>
          <View style={{ gap: z(12), alignItems: 'center', paddingBottom: Math.max(0, ins.bottom - z(20)) }} testID="cancel-sheet">
            <View style={{ width: z(64), height: z(64), borderRadius: 999, backgroundColor: c.dangerSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name="warn" size={z(28)} color="dDanger" /></View>
            <Text type="h2" align="center">{plan ? t('Жоспардан бас тарту?') : t('Тапсырыстан бас тарту?')}</Text>
            <Text type="body" color="ink2" align="center">{plan ? t('Жоспарға 2 сағат қалғанға дейін тегін бас тарта аласыз. Кейін немесе келмесеңіз, пакеттен бір бірлік жұмсалады.') : tt('Мекеме тапсырысты қабылдағанша бас тарта аласыз — {0} пакетке бірден қайтады.', [unit])}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(6), borderRadius: z(12), paddingVertical: z(8), paddingHorizontal: z(12), backgroundColor: free ? c.successSoft : c.warningSoft }}>
              <Icon name={free ? 'check' : 'warn'} size={z(16)} color={free ? 'success' : 'warning'} />
              <Text type="caption" color={free ? 'success' : 'warning'} style={{ flexShrink: 1 }}>{plan ? (free ? (shut ? t('Мекеме жабық болатындықтан, ауыстыру мен бас тарту тегін') : t('Қазір тегін: жоспарға 2 сағаттан артық бар')) : t('2 сағаттан аз қалды — тегін бас тарту мүмкін емес')) : free ? t('Мекеме әлі қабылдамаған — бас тартуға болады') : t('Мекеме қабылдады — енді бас тарту мүмкін емес')}</Text>
            </View>
            <HoldButton testID="cancel-yes" title={t('Ұстап тұрып бас тарту')} confirmedTitle={t('Бас тартылуда…')} disabled={!free} busy={busy} onConfirm={doCancel} style={{ alignSelf: 'stretch' }} />
            <View style={{ alignSelf: 'stretch' }}><BigButton tone="soft" title={t('Жоқ')} onPress={() => setAsk(false)} /></View>
          </View>
        </Sheet>
      ) : null}
      {pinSheet}
    </Page>
  );
}
