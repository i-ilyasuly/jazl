// Пакет беті (Figma 11 «A — Классикалық» және күйлері К1–К4):
// навбар (‹, «Пакет», …) → бас карточка: фото 64 (бұрыш 14), атауы 19 Bold, «4 донер · 30 күн», мекеме ›, күй белгісі; сызық;
// «3 / 4» 40 Bold + «донер қалды» 16; шкала; «22.12 дейін · 24 күн қалды»; қалай қолдану (сұр, бұрыш 12) →
// «Пайдалану тарихы» (нүкте: қолдану — жасыл, сатып алу — қара) → «Ақпарат» (бағасы, чек ›) → көмек (бағалау, шағым) →
// төменде: «Тапсырыс» / «Жазылу» + «Сканерлеу» (пакет түріне қарай).
// К1 (≤ 3 күн): сары шкала, «Қайта алсаңыз… көшеді» + «Қайта алу», «Мерзімін ұзарту» (бір рет тегін 7 күн).
// К2 (толық пайдаланылды): жасыл белгі, «Жарайсыз!…», жұлдыздар, «Қайта алу · баға».
// К3 (мерзімі өтті): сұр белгі, «26.11 аяқталды», сары ескерту (3 күн ішінде көшеді), «Қайта алу · баға».
// К4 (бірде-бір бірлік жұмсалмаған, 14 күн ішінде): «Ақшаны қайтару» → растау парағы.
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { api, ApiError } from '@/api';
import { money, useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { openLegal } from '@/lib/links';
import { goBack } from '@/lib/nav';
import { actionError, canRefund, carryOpen, daysLeft, extendPack, packState, ratePack, refundPack, usePackEvents, usePacks, useRefreshPacks, type PackEvent } from '@/packs/api';
import { DaysPill, Stars, Thumb, Units } from '@/packs/parts';
import { usePinGate } from '@/packs/PinSheet';
import { ddmm, when } from '@/packs/time';
import { go, waysOf } from '@/packs/UseSheet';
import { usePackVM } from '@/packs/view';
import { Toggle } from '@/profile/Toggle';
import { useCards } from '@/purchase/api';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { HoldButton } from '@/ui/HoldButton';
import { Skeleton, useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';

export default function PackScreen() {
  const { id, rate: rateParam } = useLocalSearchParams<{ id: string; rate?: string }>();
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const packsQ = usePacks();
  const pack = packsQ.data?.find((p) => p.id === id);
  const vm = usePackVM(pack);
  const events = usePackEvents(id);
  const refresh = useRefreshPacks();
  const { gate, sheet: pinSheet } = usePinGate();
  // rate=1 — ұсыныс бетіндегі «Бірінші болып бағалау»: бағалау парағы бірден ашылады
  const cards = useCards();
  const [renewSet, setRenew] = useState<boolean | null>(null);
  const [sheet, setSheet] = useState<null | 'more' | 'refund' | 'extend' | 'complain' | 'why'>(rateParam === '1' ? 'more' : null);
  const [stars, setStars] = useState(0);
  const [busy, setBusy] = useState(false);

  if (!pack || !vm) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: ins.top }} testID="pack-loading">
        <Nav title={t('Пакет')} />
        <View style={{ padding: 8, gap: 8 }}><Skeleton height={324} radius={16} /><Skeleton height={165} radius={16} /></View>
        {packsQ.data && !pack ? <Text size={15} color="ink2" align="center">{t('Пакет табылмады')}</Text> : null}
      </View>
    );
  }

  const st = packState(pack);
  const d = daysLeft(pack.validUntil);
  const until = new Date(pack.validUntil);
  const ways = waysOf(vm);
  const refundable = canRefund(pack);
  const extendable = st === 'soon' && !pack.freeExtendUsed && (pack.extendLeft ?? 7) >= 7;
  const rated = pack.rated ?? stars;
  // Қалған бірлік көше алса — «Қайта алу» беті (Figma 20 R1), әйтпесе ұсыныс беті
  const again = () => (carryOpen(pack) ? router.push({ pathname: '/rebuy/[pack]', params: { pack: pack.id } }) : router.push({ pathname: '/offer/[slug]', params: { slug: pack.offerSlug } }));
  // Автожаңарту (сервер: POST /v1/packs/:id/auto-renew; src/autoRenew.ts): пакет біткенде сақталған картадан сол көлем қайта алынады.
  // Қосу үшін сақталған карта керек; өшірсе — бір сұрақ (себеп, міндетті емес: /v1/feedback renew_off).
  const renewOn = renewSet ?? Boolean(pack.autoRenew);
  const card = cards.data?.[0];
  const toggleRenew = async (on: boolean) => {
    if (on && !card) { toast(t('Алдымен картаны сақтаңыз')); router.push('/cards'); return; }
    setRenew(on);
    try {
      await api.post(`/v1/packs/${encodeURIComponent(pack.id)}/auto-renew`, on ? { on, cardId: card?.id } : { on });
      haptic.success(); void refresh();
      toast(on ? tt('Автожаңарту қосылды · {0}', [`${card?.brand} •• ${card?.last4}`]) : t('Автожаңарту өшірілді'));
      if (!on) setSheet('why');
    } catch (e) {
      setRenew(!on); haptic.error();
      toast(e instanceof ApiError && e.code === 'pack_finished' ? t('Біткен пакетте қосылмайды — «Қайта алу» арқылы алыңыз') : t('Сақталмады. Қайталап көріңіз'), 'error');
    }
  };
  const why = (reason: 'price' | 'inconvenient' | 'quality' | 'other') => {
    setSheet(null);
    void api.post('/v1/feedback', { kind: 'renew_off', reason, packId: pack.id }).then(() => toast(t('Рақмет! Жауабыңыз бізге көмектеседі'))).catch(() => undefined);
  };
  const receipt = async () => {
    if (!pack.receipt) return;
    try { const l = await api.post<{ url: string }>(`/v1/receipts/${pack.receipt.id}/link`, {}); await WebBrowser.openBrowserAsync(l.url); } catch { toast(t('Чек ашылмады. Қайталап көріңіз'), 'error'); }
  };
  const rate = async (n: number) => {
    setStars(n);
    try { await ratePack(pack.id, n); haptic.success(); toast(t('Рақмет! Бағаңыз мекемеге жетті')); void refresh(); }
    catch (e) { setStars(0); toast(t(e instanceof ApiError && e.code === 'not_used_yet' ? 'Бағалау пакетті пайдаланғаннан кейін ашылады' : 'Сақталмады. Қайталап көріңіз'), 'error'); }
  };
  const doRefund = () => {
    setBusy(true);
    gate(async () => { await refundPack(pack.id); setSheet(null); setBusy(false); haptic.success(); toast(t('Ақша қайтарылды')); await refresh(); goBack(); },
      (e) => { setBusy(false); haptic.error(); toast(t(actionError(e instanceof ApiError ? e.code : undefined)), 'error'); });
  };
  const doExtend = async () => {
    setBusy(true);
    try { await extendPack(pack.id, 7); setSheet(null); haptic.success(); toast(t('Мерзімі 7 күнге ұзартылды')); await refresh(); }
    catch (e) { haptic.error(); toast(t(e instanceof ApiError && (e.code === 'extend_limit' || e.code === 'free_used') ? 'Ұзарту шегі толды' : 'Ұзартылмады. Қайталап көріңіз'), 'error'); }
    finally { setBusy(false); }
  };

  const pill = st === 'soon' ? <DaysPill soon text={tt('{0} күн қалды', [d])} />
    : st === 'expired' ? <DaysPill muted text={t('Мерзімі өтті')} />
      : st === 'used' ? <DaysPill muted text={t('Аяқталды')} />
        : <View style={[s.pill, { backgroundColor: c.greenSoft }]}><Text size={12} weight="semibold" color="greenInk">{t('Белсенді')}</Text></View>;
  const tone = st === 'soon' ? 'yellow' : 'green';

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} testID="pack">
      <View style={{ paddingTop: ins.top, backgroundColor: c.bg }}><Nav title={t('Пакет')} onMore={() => setSheet('more')} /></View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 120 + ins.bottom, gap: 8 }} showsVerticalScrollIndicator={false}>
        {st === 'used' ? (
          // К2 — толық пайдаланылды
          <>
            <View style={[s.card, { backgroundColor: c.surface, alignItems: 'center', paddingVertical: 24, gap: 10 }]} testID="pack-done">
              <View style={[s.bigCheck, { backgroundColor: c.green }]}>
                <Svg width={40} height={40} viewBox="0 0 24 24"><Path d="M5 12.5L10 17L19 7.5" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
              </View>
              <Text size={22} weight="bold" align="center">{t('Жарайсыз! Пакетті толық пайдаландыңыз')}</Text>
              <Text size={13} color="ink2" align="center">{[vm.name, vm.venueName, `${pack.unitsTotal} / ${pack.unitsTotal} ${vm.unitWord(pack.unitsTotal)}`].join(' · ')}</Text>
            </View>
            <View style={[s.card, { backgroundColor: c.surface, alignItems: 'center', gap: 12 }]}>
              <Text size={16} weight="semibold">{rated ? t('Бағаңыз үшін рақмет!') : t('Мекемеге баға беріңіз')}</Text>
              <Stars value={rated} onPick={(n) => void rate(n)} size={34} gap={10} />
            </View>
          </>
        ) : (
          <View style={[s.card, { backgroundColor: c.surface, gap: 14 }]} testID="pack-main">
            <View style={s.head}>
              <Thumb vm={vm} size={64} r={14} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text size={19} weight="bold" numberOfLines={1}>{vm.name}</Text>
                <Text size={14} color="ink2" numberOfLines={1}>{st === 'active' ? `${pack.unitsTotal} ${vm.unitWord(pack.unitsTotal)} · ${tt('{0} күн', [Math.max(1, Math.round((Date.parse(pack.validUntil) - Date.parse(pack.createdAt)) / 86_400_000))])}` : `${vm.venueName} · ${pack.unitsTotal} ${vm.unitWord(pack.unitsTotal)}`}</Text>
                {st === 'active' && vm.venueSlug ? (
                  <Pressable testID="pack-venue" onPress={() => router.push({ pathname: '/venue/[slug]', params: { slug: vm.venueSlug! } })} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }} scaleTo={0.98}>
                    <Text size={14} weight="semibold">{vm.venueName}</Text><Icon name="chev" size={16} color="ink" />
                  </Pressable>
                ) : null}
              </View>
              {pill}
            </View>
            {st === 'active' ? <View style={{ height: 1, backgroundColor: c.line }} /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <Animated.View key={pack.unitsLeft} entering={FadeInDown.duration(320)}><Text size={40} weight="bold" lineHeight={48} testID="pack-left">{`${pack.unitsLeft} / ${pack.unitsTotal}`}</Text></Animated.View>
              <Text size={16} weight="medium" color="ink2">{tt('{0} қалды', [vm.unitWord(pack.unitsLeft)])}</Text>
            </View>
            <Units left={pack.unitsLeft} total={pack.unitsTotal} tone={st === 'expired' ? 'green' : tone} />
            <Text size={14} weight="medium" style={{ color: st === 'soon' ? '#B45309' : c.ink2 }}>
              {st === 'expired' ? tt('{0} аяқталды', [ddmm(until)]) : `${tt('{0} дейін', [ddmm(until)])} · ${tt('{0} күн қалды', [d])}`}
            </Text>
            {st === 'active' ? (
              <View style={[s.note, { backgroundColor: c.fill }]}>
                <Text size={14}>{vm.planOnly ? t('Тек алдын ала жоспар бойынша: күн мен уақытты таңдаңыз — мекеме дәл сол уақытқа дайындайды.') : t('Кассада «Medeo бойынша» деп айтып, QR-ды сканерлеңіз. Ақша төленбейді — бірлік пакеттен шегеріледі.')}</Text>
              </View>
            ) : st === 'soon' && vm.offerActive ? (
              <View style={[s.again, { backgroundColor: c.greenSoft }]}>
                <Text size={14} style={{ flex: 1 }}>{tt('Қайта алсаңыз, қалған {0} {1} келесі пакетке көшеді', [pack.unitsLeft, vm.unitWord(pack.unitsLeft)])}</Text>
                <Pressable testID="pack-again" onPress={again} style={[s.againBtn, { backgroundColor: c.ink }]}><Text size={14} weight="semibold" style={{ color: c.bg }}>{t('Қайта алу')}</Text></Pressable>
              </View>
            ) : st === 'expired' ? (
              <>
                <View style={[s.note, { backgroundColor: c.yellowSoft }]}>
                  <Text size={14}>{carryOpen(pack) ? tt('Пакеттің мерзімі өтті. 3 күн ішінде қайта алсаңыз, пайдаланылмаған {0} {1} жаңа пакетке көшеді.', [pack.unitsLeft, vm.unitWord(pack.unitsLeft)]) : t('Пакеттің мерзімі өтті. Пайдаланылмаған бірліктер Medeo бонусына айналады.')}</Text>
                </View>
                <Pressable onPress={() => openLegal(lang, 'refund')}><Text size={14} weight="semibold" style={{ textDecorationLine: 'underline' }}>{t('Көшіру ережесі туралы толығырақ')}</Text></Pressable>
              </>
            ) : null}
          </View>
        )}

        {st === 'soon' && extendable ? (
          <Row testID="pack-extend" title={t('Мерзімін ұзарту')} sub={t('Бір рет тегін, кейін ақылы')} onPress={() => setSheet('extend')} />
        ) : null}
        {/* «Ақшаны қайтару» — тек ⋯ мәзірінде (Патша, 2026-12-01: көзге түспесін) */}

        {st === 'active' || st === 'soon' ? (
          <>
            <History events={events.data} unitWord={vm.unitWord} loading={events.isLoading && !events.data} />
            <View style={[s.card, { backgroundColor: c.surface, gap: 0 }]}>
              <Text size={17} weight="bold">{t('Ақпарат')}</Text>
              <KV k={t('Бағасы')} v={money(pack.pricePaid)} />
              <KV k={t('Мерзімі')} v={tt('{0} дейін', [ddmm(until)])} />
              {pack.receipt ? (
                <Pressable testID="pack-receipt" onPress={() => void receipt()} style={s.kv}>
                  <Text size={15} weight="semibold" style={{ flex: 1 }}>{`${t('Чек')} · ${pack.receipt.no}`}</Text>
                  <Icon name="chev" size={20} color="chev" />
                </Pressable>
              ) : null}
            </View>
            {/* Автожаңарту (Figma 11 A «Автожаңарту» 73:54): тақырып 17 Bold + ауыстырғыш, астында 13 ink2 түсіндірме; Ақпарат пен Көмек арасында */}
            <View style={[s.card, { backgroundColor: c.surface, gap: 12 }]}>
              <View style={s.renew}>
                <Text size={17} weight="bold" style={{ flex: 1 }}>{t('Автожаңарту')}</Text>
                <Toggle testID="pack-renew" label={t('Автожаңарту')} value={renewOn} onChange={(v) => void toggleRenew(v)} />
              </View>
              <Text size={13} color="ink2">{renewOn
                ? tt('Пакет біткенде {0} арқылы {1} алынады. Қалған бірлік жаңасына көшеді.', [card ? `${card.brand} •• ${card.last4}` : t('сақталған карта'), money(vm.price)])
                : t('Ешқашан толық баға төлемейсіз: пакет біткенде сол жеңілдікпен өзі жаңарады. Тоқтату — бір батырма.')}</Text>
            </View>
            <View style={[s.card, { backgroundColor: c.surface, paddingVertical: 4 }]}>
              <Row bare title={t('Мекемеге баға беру')} sub={pack.usedAt ? (pack.rated ? tt('Сіздің бағаңыз: {0}', [pack.rated]) : t('Бір рет — пакет бойынша')) : t('Пакетті пайдаланғаннан кейін')} onPress={() => { if (pack.usedAt) setSheet('more'); else toast(t('Бағалау пакетті пайдаланғаннан кейін ашылады')); }} />
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }} />
              <Row bare testID="pack-complain" title={t('Мекеме қабылдамады ма?')} sub={t('Мәселе туралы жазу')} onPress={() => setSheet('complain')} />
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* Төменгі батырмалар */}
      <View style={[s.bottom, { paddingBottom: Math.max(ins.bottom, 12) + 22, backgroundColor: c.bg }]}>
        {st === 'used' || st === 'expired' ? (
          vm.offerActive ? <Pressable testID="pack-rebuy" onPress={again} style={[s.main, { backgroundColor: c.ink }]}><Text size={17} weight="semibold" style={{ color: c.bg }}>{tt('Қайта алу · {0}', [money(vm.price)])}</Text></Pressable> : null
        ) : (
          <>
            {ways.length > 1 || ways[0] !== 'scan' ? (
              <Pressable testID="pack-secondary" onPress={() => go(ways.includes('order') ? 'order' : 'plan', pack.id)} style={[s.side, { backgroundColor: c.surface }, ways.length === 1 ? { flex: 1 } : null]}>
                <Text size={16} weight="semibold">{ways.includes('order') ? t('Тапсырыс') : vm.kind === 'hair' ? t('Жазылу') : t('Жоспарлау')}</Text>
              </Pressable>
            ) : null}
            {ways.includes('scan') ? (
              <Pressable testID="pack-scan" onPress={() => go('scan', pack.id)} style={[s.main, { backgroundColor: c.ink }]}>
                <Icon name="qr" size={20} color="bg" />
                <Text size={16} weight="semibold" style={{ color: c.bg }}>{t('Сканерлеу')}</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </View>

      {/* «…» — қосымша әрекеттер және бағалау */}
      <Sheet open={sheet === 'more'} onClose={() => setSheet(null)}>
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          <Text size={22} weight="bold">{vm.name}</Text>
          {pack.usedAt ? (
            <View style={[s.card, { backgroundColor: c.surface, alignItems: 'center', gap: 10 }]}>
              <Text size={15} weight="semibold">{rated ? t('Бағаңыз үшін рақмет!') : t('Мекемеге баға беріңіз')}</Text>
              <Stars value={rated} onPick={(n) => { setSheet(null); void rate(n); }} size={34} gap={10} />
            </View>
          ) : null}
          {pack.receipt ? <Row title={`${t('Чек')} · ${pack.receipt.no}`} sub={t('PDF түрінде ашу')} onPress={() => { setSheet(null); void receipt(); }} /> : null}
          {vm.offerActive ? <Row title={t('Ұсыныс беті')} sub={vm.venueName} onPress={() => { setSheet(null); again(); }} /> : null}
          {refundable ? <Row testID="pack-refund" danger title={t('Ақшаны қайтару')} sub={t('Бірлік жұмсалмаған — 14 күн ішінде')} onPress={() => setSheet('refund')} /> : null}
        </View>
      </Sheet>

      {/* Автожаңарту өшірілді — бір сұрақ (міндетті емес; Figma 11 К5) */}
      <Sheet open={sheet === 'why'} onClose={() => setSheet(null)}>
        <View style={{ paddingHorizontal: 16, gap: 10 }} testID="renew-why">
          <Text size={22} weight="bold">{t('Бір сұрақ')}</Text>
          <Text size={15} color="ink2">{t('Автожаңартуды неге өшірдіңіз? Жауабыңыз бізге жақсаруға көмектеседі.')}</Text>
          <Pressable testID="why-price" onPress={() => why('price')} style={[s.sheetBtn, { backgroundColor: c.surface }]}><Text size={17} weight="semibold">{t('Қымбат')}</Text></Pressable>
          <Pressable testID="why-inconvenient" onPress={() => why('inconvenient')} style={[s.sheetBtn, { backgroundColor: c.surface }]}><Text size={17} weight="semibold">{t('Ыңғайсыз')}</Text></Pressable>
          <Pressable testID="why-quality" onPress={() => why('quality')} style={[s.sheetBtn, { backgroundColor: c.surface }]}><Text size={17} weight="semibold">{t('Сапасы ұнамады')}</Text></Pressable>
          <Pressable testID="why-other" onPress={() => why('other')} style={[s.sheetBtn, { backgroundColor: c.surface }]}><Text size={17} weight="semibold">{t('Басқа себеп')}</Text></Pressable>
        </View>
      </Sheet>

      {/* К4 — қайтаруды растау */}
      <Sheet open={sheet === 'refund'} onClose={() => { if (!busy) setSheet(null); }}>
        <View style={{ paddingHorizontal: 16, gap: 14 }} testID="refund-sheet">
          <Text size={26} weight="bold">{t('Ақшаны қайтару?')}</Text>
          <Text size={15} color="ink2">{t('Пакеттен бірде-бір бірлік жұмсалмаған — ақша толық қайтарылады, пакет жабылады. Картадан төленген бөлігі картаңызға, Medeo бонусымен төленген бөлігі бонусыңызға оралады.')}</Text>
          <View style={[s.kvBox, { backgroundColor: c.surface }]}>
            <Text size={15} color="ink2" style={{ flex: 1 }}>{t('Қайтарылады')}</Text>
            <Text size={20} weight="bold">{money(pack.pricePaid)}</Text>
          </View>
          <HoldButton testID="refund-yes" title={t('Ұстап тұрып қайтару')} confirmedTitle={t('Қайтарылуда…')} busy={busy} onConfirm={doRefund} />
          <Pressable onPress={() => setSheet(null)} style={[s.sheetBtn, { backgroundColor: c.surface }]}><Text size={17} weight="semibold">{t('Жоқ')}</Text></Pressable>
        </View>
      </Sheet>

      {/* К1 — мерзімін ұзарту (бір рет тегін 7 күн) */}
      <Sheet open={sheet === 'extend'} onClose={() => { if (!busy) setSheet(null); }}>
        <View style={{ paddingHorizontal: 16, gap: 14 }} testID="extend-sheet">
          <Text size={26} weight="bold">{t('Мерзімін ұзарту')}</Text>
          <Text size={15} color="ink2">{tt('Пакет мерзімі 7 күнге ұзарады: {0} дейін. Бұл — бір реттік тегін ұзарту.', [ddmm(new Date(Date.parse(pack.validUntil) + 7 * 86_400_000))])}</Text>
          <Pressable testID="extend-yes" disabled={busy} onPress={() => void doExtend()} style={[s.sheetBtn, { backgroundColor: c.ink, opacity: busy ? 0.6 : 1 }]}><Text size={17} weight="semibold" style={{ color: c.bg }}>{t('7 күнге тегін ұзарту')}</Text></Pressable>
          <Pressable onPress={() => setSheet(null)} style={[s.sheetBtn, { backgroundColor: c.surface }]}><Text size={17} weight="semibold">{t('Жоқ')}</Text></Pressable>
        </View>
      </Sheet>

      <Complain open={sheet === 'complain'} packId={pack.id} onClose={() => setSheet(null)} />
      {pinSheet}
    </View>
  );
}

function Nav({ title, onMore }: { title: string; onMore?: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <View style={s.nav}>
      <Pressable testID="pack-back" accessibilityLabel={t('Артқа')} onPress={goBack} style={[s.round, { backgroundColor: c.surface }]}><Icon name="back" size={22} /></Pressable>
      <Text size={17} weight="semibold" accessibilityRole="header">{title}</Text>
      {onMore ? <Pressable testID="pack-more" accessibilityLabel={t('Тағы')} onPress={onMore} style={[s.round, { backgroundColor: c.surface }]}><Icon name="more" size={22} /></Pressable> : <View style={{ width: 44 }} />}
    </View>
  );
}

function Row({ title, sub, onPress, danger, bare, testID }: { title: string; sub?: string; onPress: () => void; danger?: boolean; bare?: boolean; testID?: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} scaleTo={0.99} style={[s.row, bare ? { paddingHorizontal: 0 } : { backgroundColor: c.surface, borderRadius: 16, paddingHorizontal: 16 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={15} weight="semibold" style={danger ? { color: c.dangerText } : null}>{title}</Text>
        {sub ? <Text size={13} color="ink2">{sub}</Text> : null}
      </View>
      <Icon name="chev" size={20} color="chev" />
    </Pressable>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <View style={s.kv}>
      <Text size={15} color="ink2" style={{ flex: 1 }}>{k}</Text>
      <Text size={15} weight="semibold">{v}</Text>
    </View>
  );
}

function History({ events, unitWord, loading }: { events: PackEvent[] | undefined; unitWord: (n: number) => string; loading: boolean }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const label = (e: PackEvent): string | null => {
    const n = Math.abs(e.units);
    switch (e.type) {
      case 'purchase': case 'gift_bought': return t('Пакет сатып алынды');
      case 'gift_accepted': return t('Сыйлық ретінде алынды');
      case 'use': return tt('{0} {1} пайдаланылды', [n, unitWord(n)]);
      case 'order': return tt('Тапсырыс · {0} {1}', [n, unitWord(n)]);
      case 'plan': return tt('Жоспарланды · {0} {1}', [n, unitWord(n)]);
      case 'cancel': return t('Бас тартылды — бірлік қайтты');
      case 'extend': return e.days ? tt('Мерзімі {0} күнге ұзартылды', [e.days]) : t('Мерзімі ұзартылды');
      case 'carry_in': return tt('Алдыңғы пакеттен {0} {1} көшті', [n, unitWord(n)]);
      default: return null;
    }
  };
  const list = (events ?? []).map((e) => ({ e, text: label(e) })).filter((x) => x.text);
  if (loading) return <Skeleton height={165} radius={16} />;
  if (!list.length) return null;
  return (
    <View style={[s.card, { backgroundColor: c.surface, gap: 0 }]} testID="pack-history">
      <Text size={17} weight="bold">{t('Пайдалану тарихы')}</Text>
      {list.slice(0, 12).map(({ e, text }) => (
        <View key={e.id} style={s.hist}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: e.units < 0 ? c.green : c.ink }} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text size={15} weight="semibold">{text}</Text>
            <Text size={13} color="ink2">{[when(e.at, lang, t), e.price ? money(e.price) : null].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** «Мекеме қабылдамады ма?» — мекемеге шағым (24 сағатта жауап; қабылдамаса — ақша қайтарылады) */
function Complain({ open, packId, onClose }: { open: boolean; packId: string; onClose: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { await api.post('/v1/complaints', { packId, reason: 'refused', text: text.trim() }); setText(''); onClose(); haptic.success(); toast(t('Шағым жіберілді. Мекеме 24 сағатта жауап береді')); }
    catch (e) { haptic.error(); toast(t(e instanceof ApiError && e.code === 'already_open' ? 'Бұл пакет бойынша шағым қаралуда' : 'Жіберілмеді. Қайталап көріңіз'), 'error'); }
    finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={() => { if (!busy) onClose(); }}>
      <View style={{ paddingHorizontal: 16, gap: 12 }} testID="complain-sheet">
        <Text size={24} weight="bold">{t('Мекеме қабылдамады ма?')}</Text>
        <Text size={14} color="ink2">{t('Не болғанын жазыңыз. Мекеме 24 сағатта жауап береді; шешілмесе — Medeo ақшаны қайтарады.')}</Text>
        <TextInput testID="complain-text" value={text} onChangeText={setText} multiline maxLength={500} placeholder={t('Мысалы: кассир Medeo пакетін қабылдамады')} placeholderTextColor={c.ink3}
          style={[s.input, { backgroundColor: c.surface, color: c.ink, fontFamily: fonts.regular }]} />
        <Pressable testID="complain-send" disabled={busy || text.trim().length < 5} onPress={() => void send()} style={[s.sheetBtn, { backgroundColor: c.ink, opacity: busy || text.trim().length < 5 ? 0.45 : 1 }]}>
          <Text size={17} weight="semibold" style={{ color: c.bg }}>{t('Жіберу')}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}


const s = StyleSheet.create({
  nav: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 16, padding: 16 },
  renew: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pill: { borderRadius: 12, paddingVertical: 5, paddingHorizontal: 10 },
  note: { borderRadius: 12, padding: 12 },
  again: { borderRadius: 12, paddingVertical: 12, paddingLeft: 12, paddingRight: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  againBtn: { borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 },
  bigCheck: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  kv: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 8 },
  kvBox: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
  hist: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10, paddingTop: 12, paddingHorizontal: 16 },
  side: { height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  main: { flex: 1, height: 52, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  sheetBtn: { height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 110, borderRadius: 12, padding: 14, fontSize: 15, textAlignVertical: 'top' },
});
