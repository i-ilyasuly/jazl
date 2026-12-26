// Төлем парағы (Figma 08 «A — Сатып алу · Төлем парағы», «Қате · төлем өтпеді»): ұсыныс бетінің үстінен шығады.
// Duet (27-блок, 05 «Төлем парағы» 832:6425): пакет → «Бөлек алсаңыз» / «Пакет үнемі» / Medeo бонусы (тек осы мекемеде, қосқыш) →
// «Төленеді» → тәсіл (Өзгерту) → келісім мәтіні (белгісіз: «Төлей отырып, … қабылдайсыз») → қорғау жолы + төлем логотиптері
// (ресми белгілер, Halyk ePay талабы — Duet-те жоқ, бірақ банк талабы болғандықтан қалды) → «Төлеу · X ₸». Бәрі бет масштабымен k.
// Сынақ/ескерту жазулары қойылмайды (Патша, 2026-11-30).
// Medeo бонусы жолы (Figma 61:2) features.bonus қосулы болса ғана: бонус жоқ болса — 0 ₸, қосқыш өшірулі.
// Бұрынғы пакеттен қалған бірлік болса — «Қалған 1 донер жаңа пакетке қосылады» (1073:2119); «Төлеу» үстінде пакет мерзімі мен қалғанына не болатыны.
// Тәсілдер: Kaspi Pay (Патша шешімі: Figma-дағыдай; нақты режимде сервер қабылдамаса — түсінікті қате), банк картасы және бөліп төлеу
// (Halyk ePay беті — браузерде), Homebank QR кейін. Банк бетінен оралғанда төлем күйін өзіміз сұраймыз.
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { useAppConfig } from '@/auth/api';
import { ApiError, NetworkError } from '@/api';
import { photoBg } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { useFeature } from '@/lib/features';
import { haptic } from '@/lib/haptics';
import { track } from '@/lib/track';
import { openLegal, SUPPORT_BOT } from '@/lib/links';
import { prefs } from '@/lib/prefs';
import { fonts, brands, fixed } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { Strike } from '@/ui/Strike';
import { Toggle } from '@/ui/Toggle';
import { sc, usePageScale } from '@/ui/scale';
import { useCity } from '@/location/city';
import { cityKey, cityLabel } from '@/onboarding/cities';
import { HalykLogo, HalykMark, Mastercard, Visa } from './logos';
import { cancelPayment, newKey, payError, paymentStatus, startPurchase, testConfirm, useBonus, useCards, usePayConfig, type GiftReq, type Method, type PayResult } from './api';
import { RollNumber } from '@/ui/RollNumber';
import { isSafeUrl } from '@/lib/safeUrl';
import { fmtFull, fmtNational, maskPhone, nationalDigits } from '@/lib/phone';
import { BigButton } from '@/profile/ui';

type Offer = { slug: string; name: string; venueName: string; venueCity?: string; kind: Kind; photo: string | null; validDays: number; qtyWord: string; installment: number[] | null; planOnly?: boolean };
type Size = { units: number; price: number; old: number };
type Paid = Extract<PayResult, { status: 'paid' }>;
/** Duet 2 · 26 (Figma 916:4652 / 4810 / 4965 / 5094): form.err — сол парақтағы қате жолағы (v3-e); paid — сол парақта «Төленді» (v3-b);
 *  kaspiWait.until — Kaspi сұрауының кері санағы (v3-c); kaspiFail — Kaspi растамады, толық экран (v3-d) */
type Stage = { k: 'form'; err?: { title: string; sub?: string } } | { k: 'methods' } | { k: 'busy'; text: string; bank?: { url: string } } | { k: 'test3ds'; paymentId: string }
  | { k: 'kaspiPhone' } | { k: 'kaspiWait'; step: number; until?: number } | { k: 'paid'; r: Paid } | { k: 'kaspiFail'; timeout: boolean };
type PayWay = { key: string; id: Method; cardId?: string; title: string; sub: string };
const mask = fmtFull;

const KASPI = require('../../assets/images/kaspi.png');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Kaspi сұрауын күту уақыты (Figma v3-c: «Сұрау 4:52 ішінде жарамды» — 5 минуттан кері санақ) */
export const KASPI_WAIT_MS = 5 * 60_000;

/** gift — сыйлыққа алу (Figma 20 G1): төленген соң «Сілтеме дайын» (G2) беті ашылады; count > 1 — бағасы × адам саны */
/** fromPackId — қайта алу (Figma 20 R1): ескі пакеттің қалған бірлігі жаңасына көшеді, төленген соң R2 беті */
/** carry — жаңа пакетке көшетін бірлік (packs/api carryUnits) және сөзі: «1 донер» */
export function BuySheet({ open, onClose, offer, size, gift, fromPackId, offPeak, carry, initialMethod }: { open: boolean; onClose: () => void; offer: Offer; size: Size; gift?: GiftReq; fromPackId?: string; offPeak?: boolean; carry?: { n: number; word: string }; initialMethod?: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  const { t, tt, lang } = useT();
  const [userCity] = useCity();
  const otherCity = Boolean(offer.venueCity && cityKey(offer.venueCity) !== cityKey(userCity));
  const ins = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const qc = useQueryClient();
  const supportUrl = useAppConfig().data?.support?.telegram ?? SUPPORT_BOT;
  const cfg = usePayConfig();
  const bonusQ = useBonus(offer.slug);
  const usable = Math.min(bonusQ.data?.usable ?? 0, size.price);
  const bonusOn = useFeature('bonus');
  const extendOn = useFeature('extendFree');
  const extendPaidOn = useFeature('extendPaid');
  const instOn = useFeature('installment');
  const halykRow = cfg.data?.hosted.find((h) => h.id === 'halyk');
  const halyk = Boolean(halykRow);
  const halykInst = Boolean(halykRow && halykRow.installment !== false);
  const cards = useCards();
  const [kaspiPhone, setKaspiPhone] = useState('');
  const [phone, setPhone] = useState('7');
  const [keep, setKeep] = useState(true);
  useEffect(() => {
    if (!open) return;
    void prefs.get('kaspiPhone').then((v) => { setKaspiPhone(v ?? ''); setPhone(v || '7'); });
  }, [open]);
  const [method, setMethod] = useState<string>('kaspi');
  const [useBon, setUseBon] = useState(true);
  const bonus = bonusOn && useBon ? usable : 0;
  const total = Math.max(0, size.price - bonus);
  const ways: PayWay[] = [
    { key: 'kaspi', id: 'kaspi', title: 'Kaspi Pay', sub: kaspiPhone ? tt('Шот {0} нөміріне', [mask(kaspiPhone)]) : t('Kaspi.kz қосымшасында растайсыз') },
    ...(cards.data ?? []).map((x) => ({ key: `saved:${x.id}`, id: 'card' as const, cardId: x.id, title: `${x.brand} •• ${x.last4}`, sub: t('Сақталған карта') })),
    ...(halykRow?.qr ? [{ key: 'homebank', id: 'homebank' as const, title: 'Halyk · Homebank', sub: t('Homebank қосымшасында растайсыз') }] : []),
    ...(halyk ? [{ key: 'card', id: 'card' as const, title: t('Банк картасы'), sub: 'Halyk ePay · Visa, Mastercard' }] : []),
    ...(instOn && halykInst && offer.installment?.length && total > 0 ? [{ key: 'installment', id: 'installment' as const, title: t('Бөліп төлеу'), sub: tt('Halyk · {0} айға, үстемесіз', [offer.installment.join(', ')]) }] : []),
    ...(cfg.data && !cfg.data.live && !halyk ? [{ key: 'test', id: 'test' as const, title: t('Банк картасы'), sub: 'Visa, Mastercard' }] : []),
  ];
  const [stage, setStage] = useState<Stage>({ k: 'form' });
  const [saveCard, setSaveCard] = useState(true);
  const key = useRef(newKey());
  const pendingPayId = useRef<string | null>(null);
  const [shown, setShown] = useState(open);
  const stageRef = useRef(stage.k);
  useEffect(() => { stageRef.current = stage.k; }, [stage.k]);
  if (open !== shown) {
    setShown(open);
    if (open) {
      setStage({ k: 'form' });
      setMethod(initialMethod ?? 'kaspi');
    }
  }
  useEffect(() => {
    if (!open) return;
    key.current = newKey();
    pendingPayId.current = null;
    track(gift ? 'gift_start' : 'buy_start', offer.slug);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = ways.find((m) => m.key === method) ?? ways[0];

  // Сатып алу параметрлері өзгерсе — ескі idempotencyKey жарамсыз болады (#17)
  const paramsSig = JSON.stringify([offer.slug, size.units, size.price, cur.key, cur.cardId ?? '', saveCard, useBon, fromPackId ?? '', Boolean(offPeak), gift?.count ?? 0, gift?.toPhone ?? '', gift?.toUsername ?? '', gift?.message ?? '', gift?.anonymous ?? false, kaspiPhone]);
  const prevSig = useRef(paramsSig);
  useEffect(() => {
    if (prevSig.current === paramsSig) return;
    prevSig.current = paramsSig;
    const kNow = stageRef.current;
    if (kNow === 'form' || kNow === 'methods' || kNow === 'kaspiPhone' || kNow === 'kaspiFail') {
      key.current = newKey();
      pendingPayId.current = null;
    }
  }, [paramsSig]);

  const cancelPending = async (): Promise<boolean> => {
    const id = pendingPayId.current;
    if (!id) return false;
    pendingPayId.current = null;
    try {
      const res = await cancelPayment(id);
      if (res.status === 'paid' && finish(res as PayResult)) return true;
    } catch {
      void qc.invalidateQueries({ queryKey: ['packs'] });
    }
    return false;
  };

  const finish = (r: PayResult) => {
    if (r.status === 'paid') {
      pendingPayId.current = null;
      qc.setQueryData(['payment', r.paymentId], r);
      for (const qk of ['packs', 'bonus', 'bonus-full', 'cards', 'purchases', 'catalog', 'pack-events', 'savings']) {
        void qc.invalidateQueries({ queryKey: [qk] });
      }
      key.current = newKey();
      haptic.success();
      if (gift) {
        onClose();
        void qc.invalidateQueries({ queryKey: ['gifts'] });
        const codes = r.gifts?.length ? r.gifts.map((x) => x.code) : r.gift ? [r.gift.code] : [];
        router.replace({ pathname: '/gift-sent', params: { codes: codes.join(','), title: offer.name, to: gift.toPhone ? 'phone' : 'link' } });
        return true;
      } else if (fromPackId && r.pack) {
        onClose();
        const planOnly = Boolean(offer.planOnly || r.pack.offer?.planOnly);
        router.replace({ pathname: '/rebuy-done', params: { id: r.pack.id, total: String(r.pack.unitsTotal), until: r.pack.validUntil, paid: String(r.pack.pricePaid), word: offer.qtyWord, ...(planOnly ? { planOnly: '1' } : {}) } });
        return true;
      }
      setStage({ k: 'paid', r });
      return true;
    }
    return false;
  };
  const fail = (e: unknown, full = false, timeout = false) => {
    if (!(e instanceof NetworkError)) {
      key.current = newKey(); // таза желі үзілісінде кілтті сақтаймыз — қос төлемнен қорғайды (#17)
      pendingPayId.current = null;
    }
    haptic.error();
    if (full) { setStage({ k: 'kaspiFail', timeout }); return; }
    const code = e instanceof ApiError ? e.code : undefined;
    if (code === 'feature_off') void qc.invalidateQueries({ queryKey: ['app-config'] });
    if (code === 'price_changed') {
      void qc.invalidateQueries({ queryKey: ['catalog'] });
      void qc.invalidateQueries({ queryKey: ['bonus'] });
    }
    const reason = e instanceof ApiError ? (e.data as { reason?: string } | undefined)?.reason : undefined;
    setStage({ k: 'form', err: { title: t(e instanceof NetworkError ? 'Байланыс үзілді — төлем күйін «Пакеттерім» бөлімінен тексеріңіз' : payError(code, reason)), sub: e instanceof NetworkError ? undefined : t('Ақша алынған жоқ. Қайталаңыз немесе басқа тәсілді таңдаңыз.') } });
  };
  const run = useRef(0);
  const kaspiWaiting = useRef(false);
  const cancelWait = async () => { run.current++; if (await cancelPending()) return; key.current = newKey(); setStage({ k: 'form' }); onClose(); };
  const otherWay = async () => { run.current++; if (await cancelPending()) return; key.current = newKey(); setStage({ k: 'methods' }); };
  const editKaspiPhone = async () => { run.current++; if (await cancelPending()) return; key.current = newKey(); setPhone(kaspiPhone || '7'); setStage({ k: 'kaspiPhone' }); };
  const removeKaspiPhone = async () => { run.current++; if (await cancelPending()) return; key.current = newKey(); setKaspiPhone(''); setPhone('7'); void prefs.remove('kaspiPhone'); setStage({ k: 'kaspiPhone' }); };
  const go = (to: () => void) => { onClose(); to(); };
  const poll = async (id: string, tries = 12, text = t('Төлем тексерілуде…'), bank?: { url: string }, keepStage = false, until?: number) => {
    pendingPayId.current = id;
    const me = ++run.current;
    if (!keepStage) setStage({ k: 'busy', text, bank });
    for (let i = 0; until ? Date.now() < until : i < tries; i++) {
      if (me !== run.current) return;
      try { const r = await paymentStatus(id); if (me !== run.current) return; if (finish(r)) return; } catch (e) { if (e instanceof ApiError && e.code === 'payment_failed') return fail(e, Boolean(until)); }
      await sleep(i < 4 ? 1000 : 2000);
    }
    if (me !== run.current) return;
    if (until) { if (await cancelPending()) return; fail(undefined, true, true); return; }
    // Halyk/QR күтуі аяқталды — келесі әрекет жаңа кілтпен басталсын (#17)
    key.current = newKey();
    pendingPayId.current = null;
    setStage({ k: 'form', err: { title: t('Төлем әлі расталмады'), sub: t('«Пакеттерім»-де тексеріңіз — ақша алынса, пакет сонда пайда болады') } });
  };
  const kaspiSend = async (num: string) => {
    if (num.length !== 11) { haptic.error(); return; }
    setStage({ k: 'kaspiWait', step: 0 });
    try {
      const r = await startPurchase({ offerSlug: offer.slug, units: size.units, method: 'kaspi', idempotencyKey: key.current, useBonus: bonus > 0, gift, fromPackId, offPeak, kaspiPhone: num, expectedPrice: size.price });
      // Нөмірді тек сервер сұранысты қабылдаған соң ғана сақтаймыз (#17)
      if (keep) { setKaspiPhone(num); void prefs.set('kaspiPhone', num); }
      else { setKaspiPhone(''); void prefs.remove('kaspiPhone'); }
      if (r.status === 'paid') {
        setStage({ k: 'kaspiWait', step: 1 }); await sleep(900);
        setStage({ k: 'kaspiWait', step: 2 }); await sleep(700);
        finish(r); return;
      }
      const until = Date.now() + KASPI_WAIT_MS;
      setStage({ k: 'kaspiWait', step: 1, until });
      kaspiWaiting.current = true;
      await poll(r.paymentId, 0, undefined, undefined, true, until);
    } catch (e) { fail(e); } finally { kaspiWaiting.current = false; }
  };
  const pay = async () => {
    if (cur.id === 'kaspi' && total > 0) { if (kaspiPhone) void kaspiSend(kaspiPhone); else setStage({ k: 'kaspiPhone' }); return; }
    setStage({ k: 'busy', text: t('Төлем жіберілуде…') });
    try {
      const r = await startPurchase({ offerSlug: offer.slug, units: size.units, method: cur.id, cardId: cur.cardId, save: cur.key === 'card' ? saveCard : undefined, idempotencyKey: key.current, useBonus: bonus > 0, gift, fromPackId, offPeak, expectedPrice: size.price });
      if (finish(r)) return;
      if (r.status === 'action_required') {
        pendingPayId.current = r.paymentId;
        const url = isSafeUrl(r.confirmUrl) || r.confirmUrl?.startsWith('app:/pay/3ds/') ? r.confirmUrl ?? '' : '';
        if (url.startsWith('app:/pay/3ds/')) { setStage({ k: 'test3ds', paymentId: r.paymentId }); return; }
        if (cur.id === 'homebank' && url) {
          await Linking.openURL(url).catch(() => WebBrowser.openBrowserAsync(url));
          await poll(r.paymentId, 60, t('Homebank-те растаңыз…'), { url });
          return;
        }
        if (url) await WebBrowser.openAuthSessionAsync(url, Linking.createURL('pay'));
        await poll(r.paymentId, 12, t('Төлем тексерілуде…'), url ? { url: '' } : undefined);
      }
    } catch (e) { fail(e); }
  };
  const test3ds = async (approve: boolean, id: string) => {
    setStage({ k: 'busy', text: t('Банк жауабы…') });
    try { const r = await testConfirm(id, approve); if (!finish(r)) await poll(id); } catch (e) { fail(e); }
  };

  const z = (n: number) => sc(n, k);
  const line = <View style={{ height: 1, backgroundColor: c.line }} />;
  const h3 = sc(20, k);
  const totalStyle = { fontFamily: fonts.semibold, fontSize: h3, lineHeight: sc(26, k), letterSpacing: Math.round(h3 * -0.5) / 100, color: c.ink };
  const card = { backgroundColor: c.dSurface, borderRadius: z(16), paddingVertical: z(12), paddingHorizontal: z(14), gap: z(12), minHeight: z(64) };
  const full = stage.k === 'kaspiFail';
  const failH = height - z(10) - (Math.max(ins.bottom, z(20)) + z(14));

  return (
    <Sheet trayKey={stage.k === 'busy' ? 'form' : stage.k} open={open} corner={full ? 0 : 24} grabber={!full} padX={full ? 0 : 20}
      onSwipeClose={() => { if ((stage.k === 'busy' && stage.bank) || (stage.k === 'kaspiWait' && kaspiWaiting.current) || stage.k === 'test3ds') cancelWait(); else if (stage.k !== 'busy') { onClose(); if (stage.k === 'methods' || stage.k === 'kaspiPhone' || stage.k === 'kaspiWait') setTimeout(() => setStage({ k: 'form' }), 300); } }}
      onClose={() => { if ((stage.k === 'busy' && stage.bank) || (stage.k === 'kaspiWait' && kaspiWaiting.current) || stage.k === 'test3ds') cancelWait(); else if (stage.k === 'methods' || stage.k === 'kaspiPhone') setStage({ k: 'form' }); else if (stage.k !== 'busy' && stage.k !== 'kaspiWait') onClose(); }}>
      <View style={{ gap: z(14) }} testID="buy-sheet">
        {stage.k === 'paid' ? (() => {
          const paidPlanOnly = Boolean(offer.planOnly || stage.r.pack?.offer?.planOnly);
          return (
            <PaidView r={stage.r} name={offer.name} word={offer.qtyWord} planOnly={paidPlanOnly} z={z}
              onReceipt={(no) => go(() => router.push({ pathname: '/receipt/[no]', params: { no } }))}
              onUse={() => { if (stage.r.pack) go(() => router.push(paidPlanOnly ? { pathname: '/plan/[pack]', params: { pack: stage.r.pack!.id } } : { pathname: '/scanner', params: { pack: stage.r.pack!.id } })); else onClose(); }}
              onLater={onClose} />
          );
        })() : stage.k === 'kaspiFail' ? (
          <KaspiFail z={z} total={total} height={failH} top={ins.top} timeout={stage.timeout}
            onClose={onClose}
            onRetry={() => void kaspiSend(kaspiPhone || phone)}
            onEditPhone={editKaspiPhone}
            onOther={() => setStage({ k: 'methods' })}
            onSupport={() => void WebBrowser.openBrowserAsync(isSafeUrl(supportUrl) ? supportUrl : SUPPORT_BOT).catch(() => undefined)} />
        ) : stage.k === 'methods' ? (
          <View style={{ gap: z(10) }} testID="pay-methods">
            <Text type="h2" accessibilityRole="header">{t('Төлем тәсілі')}</Text>
            {ways.map((m) => {
              const on = m.key === cur.key;
              return (
                <View key={m.key} style={{ gap: z(6) }}>
                  <Pressable testID={`method-${m.key}`} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { setMethod(m.key); setStage({ k: 'form' }); }}
                    style={[s.row, card, { borderWidth: 1.5, borderColor: on ? c.accent : 'transparent' }]}>
                    <MethodLogo id={m.id} brand={m.cardId ? m.title : undefined} z={z} />
                    <View style={{ flex: 1 }}><Text type="bodyStrong" color={on ? 'accentInk' : 'ink'} numberOfLines={1}>{m.title}</Text><Text type="caption" color={on ? 'accentInk' : 'ink3'} numberOfLines={1}>{m.sub}</Text></View>
                    {on ? <Icon name="checkBold" size={z(20)} color="accent" /> : null}
                  </Pressable>
                  {m.key === 'kaspi' && kaspiPhone ? (
                    <View style={[s.row, { gap: z(16), paddingHorizontal: z(14) }]}>
                      <Pressable testID="kaspi-edit-phone" onPress={editKaspiPhone} hitSlop={8}><Text type="caption" color="accentInk">{t('Нөмірді өзгерту')}</Text></Pressable>
                      <Pressable testID="kaspi-remove-phone" onPress={removeKaspiPhone} hitSlop={8}><Text type="caption" color="ink3">{t('Өшіру')}</Text></Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })}
            <Pressable testID="method-add-card" onPress={() => { if (ways.some((w) => w.key === 'card')) { setMethod('card'); setSaveCard(true); setStage({ k: 'form' }); } else { onClose(); router.push('/cards'); } }}
              style={[s.row, card]}>
              <View style={[s.center, { width: z(36), height: z(36), borderRadius: z(12), backgroundColor: c.elevated, borderWidth: 1, borderColor: c.line }]}><Icon name="plus" size={z(18)} color="accentInk" /></View>
              <Text type="bodyStrong" color="accentInk" style={{ flex: 1 }}>{t('Карта қосу')}</Text>
            </Pressable>
            <Button title={t('Дайын')} onPress={() => setStage({ k: 'form' })} testID="pay-methods-done" style={{ marginTop: z(4) }} />
          </View>
        ) : stage.k === 'kaspiPhone' ? (
          <View style={{ gap: z(14) }} testID="kaspi-phone">
            <View style={[s.row, { gap: z(12) }]}>
              <KaspiLogo size={z(44)} radius={z(14)} />
              <Text type="h2" accessibilityRole="header">Kaspi Pay</Text>
            </View>
            <Text type="body" color="ink2">{t('Шот жіберілетін, Kaspi.kz-ке тіркелген нөмірді көрсетіңіз')}</Text>
            <View style={{ backgroundColor: c.dSurface, borderRadius: z(16), paddingHorizontal: z(16), paddingVertical: z(10), gap: z(4) }}>
              <Text type="caption" color="ink2">{t('Kaspi.kz нөмірі')}</Text>
              <View style={[s.row, { gap: z(6) }]}>
                <Text style={{ fontSize: z(20), fontFamily: fonts.semibold, color: c.ink }}>+7</Text>
                <TextInput testID="kaspi-input" autoFocus value={fmtNational(phone.slice(1))} keyboardType="phone-pad" placeholder="7__ ___ __ __" placeholderTextColor={c.ink3}
                  onChangeText={(v) => setPhone('7' + nationalDigits(v, phone.slice(1)))}
                  style={{ flex: 1, minWidth: 0, fontSize: z(20), fontFamily: fonts.semibold, color: c.ink, padding: 0 }} accessibilityLabel={t('Kaspi.kz нөмірі')} />
              </View>
            </View>
            <Text type="caption" color="ink2">{t('Шот Kaspi.kz қосымшасына келеді, төлемді сол жерде растайсыз.')}</Text>
            <Check testID="kaspi-keep" on={keep} set={setKeep} z={z}>
              <Text type="body" style={{ flex: 1 }}>{t('Нөмірді келесі төлемдер үшін сақтау')}</Text>
            </Check>
            <Button title={t('Шот жіберу')} variant="kaspi" disabled={phone.length !== 11} onPress={() => void kaspiSend(phone)} testID="kaspi-send" />
          </View>
        ) : stage.k === 'kaspiWait' ? (
          <KaspiWait z={z} step={stage.step} until={stage.until} phone={maskPhone(kaspiPhone || phone)} sub={`${money(total)} · ${offer.name} · ${offer.venueName}`}
            onOpen={() => void Linking.openURL('kaspi://').catch(() => Linking.openURL('https://kaspi.kz/'))} onOther={otherWay} />
        ) : stage.k === 'test3ds' ? (
          <View style={{ gap: z(12) }} testID="pay-3ds">
            <Text type="h2" accessibilityRole="header">{t('Банк растауы')}</Text>
            <Button title={t('Растау')} onPress={() => void test3ds(true, stage.paymentId)} testID="pay-3ds-ok" />
            <Button title={t('Бас тарту')} variant="secondary" onPress={() => void test3ds(false, stage.paymentId)} testID="pay-3ds-no" />
          </View>
        ) : (
          <>
            {/* Duet 05 «Төлем парағы» (832:6425): тақырып → пакет → бөлек / үнем / бонус → төленеді → тәсіл → келісім мәтіні → қорғау жолы → «Төлеу» */}
            <Text type="h2" accessibilityRole="header">{t('Төлем')}</Text>
            {stage.k === 'form' && stage.err ? (
              // v3-e (916:5094): dangerSoft, бұрышы 16, шегініс 14, аралық 12; bang 22 · атауы 15 semibold danger · түсіндірме 13/18 ink2
              <View testID="pay-error" accessibilityLiveRegion="polite" style={[s.row, { alignItems: 'flex-start', gap: z(12), padding: z(14), borderRadius: z(16), backgroundColor: c.dangerSoft }]}>
                <Bang size={z(22)} />
                <View style={{ flex: 1, gap: z(2) }}>
                  <Text exact size={15} weight="semibold" tracking={0} color="dDanger">{stage.err.title}</Text>
                  {stage.err.sub ? <Text exact size={13} lineHeight={18} tracking={0} color="ink2">{stage.err.sub}</Text> : null}
                </View>
              </View>
            ) : null}
            <View style={[s.row, { gap: z(12) }]}>
              <View style={{ width: z(48), height: z(48), borderRadius: z(12), overflow: 'hidden', backgroundColor: c[photoBg[offer.kind]] }}>{offer.photo ? <Image source={{ uri: offer.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
              <View style={{ flex: 1, gap: z(2) }}>
                <Text type="bodyStrong" numberOfLines={1}>{`${offer.name} · ${size.units} ${offer.qtyWord}`}</Text>
                <Text type="caption" color="ink3" numberOfLines={1}>{`${offer.venueName} · ${tt('{0} күн', [offer.validDays])}`}</Text>
              </View>
            </View>
            {line}
            <Row k={t('Бөлек алсаңыз')} v={<Strike type="body">{money(size.old)}</Strike>} z={z} />
            {size.old > size.price ? <Row k={t('Пакет үнемі')} v={<Text type="body" color="success">{`−${money(size.old - size.price)}`}</Text>} z={z} /> : null}
            {!gift && carry?.n ? <Text type="body" color="success" testID="pay-carry">{tt('Қалған {0} {1} жаңа пакетке қосылады', [carry.n, carry.word])}</Text> : null}
            {bonusOn ? (
              <View style={[s.row, { gap: z(10) }]}>
                <View style={{ flex: 1 }}>
                  <Text type="body" color="ink2">{t('Medeo бонусы')}</Text>
                  <Text type="micro" color="ink3">{t('Тек осы мекемеде')}</Text>
                </View>
                <Text type="body" color={usable > 0 ? 'success' : 'ink3'}>{usable > 0 ? `−${money(usable)}` : money(0)}</Text>
                <Toggle testID="pay-bonus" label={t('Medeo бонусы')} value={usable > 0 && useBon} disabled={usable <= 0} onChange={setUseBon} />
              </View>
            ) : null}
            {line}
            <View style={[s.row, { gap: z(8) }]}>
              <Text type="h3" style={{ flex: 1 }}>{t('Төленеді')}</Text>
              <RollNumber money value={total} testID="pay-total" textStyle={totalStyle} />
            </View>
            <Pressable testID="pay-method" onPress={() => setStage({ k: 'methods' })} scaleTo={0.99} style={[s.row, card]}>
              <MethodLogo id={cur.id} brand={cur.cardId ? cur.title : undefined} z={z} />
              <View style={{ flex: 1 }}><Text type="bodyStrong" numberOfLines={1}>{cur.title}</Text><Text type="caption" color="ink3" numberOfLines={1}>{cur.sub}</Text></View>
              <Text type="bodyStrong" color="accentInk">{stage.k === 'form' && stage.err ? t('Басқа тәсіл') : t('Өзгерту')} ›</Text>
            </Pressable>
            {cur.key === 'kaspi' && kaspiPhone ? (
              <View style={[s.row, { gap: z(16), paddingHorizontal: z(14), marginTop: -z(6) }]}>
                <Pressable testID="form-kaspi-edit" onPress={editKaspiPhone} hitSlop={8}><Text type="caption" color="accentInk">{t('Нөмірді өзгерту')}</Text></Pressable>
                <Pressable testID="form-kaspi-remove" onPress={removeKaspiPhone} hitSlop={8}><Text type="caption" color="ink3">{t('Өшіру')}</Text></Pressable>
              </View>
            ) : null}
            {cur.key === 'card' ? (
              <Check testID="pay-save-card" on={saveCard} set={setSaveCard} z={z}>
                <Text type="caption" color="ink2" style={{ flex: 1 }}>{t('Картаны келесі төлемдер үшін сақтау')}</Text>
              </Check>
            ) : null}
            {/* Келісім — белгісіз мәтін (Duet): «Төлеу»-ді басу — оферта мен қайтару ережесін қабылдау */}
            <Text type="caption" color="ink3" testID="pay-agree">
              {t('Төлей отырып, ')}
              <Text type="caption" color="accentInk" style={s.link} onPress={() => openLegal(lang, 'offer')} accessibilityRole="link">{t('жария оферта')}</Text>
              {t(' мен ')}
              <Text type="caption" color="accentInk" style={s.link} onPress={() => openLegal(lang, 'refund')} accessibilityRole="link">{t('қайтару ережесін')}</Text>
              {t(' қабылдайсыз')}
            </Text>
            <View style={{ gap: z(8) }}>
              <View style={[s.row, { gap: z(6), alignItems: 'flex-start' }]}>
                <View style={{ marginTop: z(1) }}><Icon name="gLock" size={z(14)} color="ink3" /></View>
                <Text type="micro" color="ink3" style={{ flex: 1 }}>{t('Төлемді Halyk Bank (ePay) қорғайды. Карта деректері Medeo-да сақталмайды.')}</Text>
              </View>
              <View style={s.logos} accessibilityLabel="Visa, Mastercard, Visa Secure, Mastercard ID Check, Halyk ePay">
                {/* Halyk ePay талабы: төлем жүйелері + 3-D Secure белгілері. Бір қатарда, кішірек (Патша, 2026-12-02) */}
                <Chip><Visa h={8} /></Chip>
                <Chip><Mastercard h={12} /></Chip>
                <Chip><Visa h={6} /><Text size={10} weight="bold" style={{ color: brands.visa }} maxFontSizeMultiplier={1}>Secure</Text></Chip>
                <Chip><Mastercard h={9} /><Text size={10} weight="bold" style={{ color: brands.mcInk }} maxFontSizeMultiplier={1}>ID Check</Text></Chip>
                <Chip><HalykLogo h={11} /><Text size={10} weight="bold" style={{ color: brands.halyk }} maxFontSizeMultiplier={1}>ePay</Text></Chip>
              </View>
            </View>
            {/* Клиент төлемей тұрып білсін: мерзімі қанша және пайдаланылмағанына не болады */}
            {gift ? null : (
              <Text type="caption" color="ink2" testID="pay-term">
                {[bonusOn ? tt('Мерзімі {0} күн. Қайта алсаңыз, қалғаны жаңа пакетке көшеді, әйтпесе Medeo бонусына айналады', [offer.validDays])
                  : tt('Мерзімі {0} күн. Қайта алсаңыз, қалғаны жаңа пакетке көшеді, әйтпесе күйеді', [offer.validDays]),
                extendOn && extendPaidOn ? t('Мерзімін бір рет 7 күнге тегін ұзартуға болады, кейін ақылы (14 күн — 1 000 ₸, 30 күн — 2 000 ₸).')
                  : extendOn ? t('Бір рет 7 күнге тегін ұзартуға болады')
                    : extendPaidOn ? t('Мерзімін ақылы ұзартуға болады: 14 күн — 1 000 ₸, 30 күн — 2 000 ₸.') : null].filter(Boolean).join('. ')}
              </Text>
            )}
            {otherCity ? (
              <View testID="buy-other-city" style={[s.row, { gap: z(10), padding: z(12), borderRadius: z(14), backgroundColor: c.warningSoft }]}>
                <Icon name="info" size={z(18)} color="warning" />
                <Text type="caption" color="warning" style={{ flex: 1 }}>
                  {tt('Назар аударыңыз: бұл мекеме {0} қаласында орналасқан.', [t(cityLabel(offer.venueCity))])}
                </Text>
              </View>
            ) : null}
            <Button title={stage.k === 'busy' ? stage.text : tt('Төлеу · {0}', [money(total)])} loading={stage.k === 'busy'} onPress={() => void pay()} testID="pay-submit" />
            {stage.k === 'busy' && stage.bank ? (
              <View style={[s.row, { gap: z(8) }]}>
                {stage.bank.url ? <Button title={t('Homebank-ті қайта ашу')} variant="secondary" onPress={() => void Linking.openURL(stage.bank!.url).catch(() => undefined)} testID="pay-reopen" style={{ flex: 1 }} /> : null}
                <Button title={t('Бас тарту')} variant="secondary" onPress={cancelWait} testID="pay-cancel" style={{ flex: 1 }} />
              </View>
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

/** Жол: сол жақта Duet/Body ink2 атау, оң жақта мән (Figma: аралық 8) */
function Row({ k, v, z }: { k: string; v: React.ReactNode; z: (n: number) => number }) {
  return (
    <View style={[s.row, { justifyContent: 'space-between', gap: z(8) }]}>
      <Text type="body" color="ink2" style={{ flex: 1 }}>{k}</Text>
      {v}
    </View>
  );
}

/** Белгі (сақтау белгісі): 22, бұрышы 8; қосулы — accent фон + ақ құсбелгі (Duet: таңдалған күй — бренд түсі) */
function Check({ on, set, testID, z, children }: { on: boolean; set: (v: boolean) => void; testID: string; z: (n: number) => number; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => set(!on)} scaleTo={1} style={[s.row, { gap: z(10), minHeight: 32 }]}>
      <View style={[s.center, { width: z(22), height: z(22), borderRadius: z(8), borderWidth: 1.5 }, on ? { backgroundColor: c.accent, borderColor: c.accent } : { borderColor: c.ink3 }]}>
        {on ? <Svg width={z(14)} height={z(14)} viewBox="0 0 24 24"><Path d="M5 12.5L10 17L19 7.5" stroke={c.dOnAccent} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg> : null}
      </View>
      {children}
    </Pressable>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  return <View style={[s.logo, { borderColor: c.line, backgroundColor: fixed.white }]} importantForAccessibility="no-hide-descendants">{children}</View>;
}

/** Kaspi белгісі Duet-тегідей (logo/kaspi): ақ шаршы, жиегі line, ішінде ресми белгі (шетінен 7,5%) */
function KaspiLogo({ size, radius }: { size: number; radius: number }) {
  const { c } = useTheme();
  return (
    <View style={[s.center, { width: size, height: size, borderRadius: radius, backgroundColor: fixed.white, borderWidth: 1, borderColor: c.line }]}>
      <Image source={KASPI} style={{ width: size * 0.85, height: size * 0.85 }} contentFit="contain" accessibilityIgnoresInvertColors />
    </View>
  );
}

// Kaspi — ресми иконка; карта / бөліп төлеу — Halyk Bank белгісі. Бәрі Duet logo/kaspi қорабында: 36, бұрышы 12, ақ, жиегі line.
function MethodLogo({ id, brand, z }: { id: Method; brand?: string; z: (n: number) => number }) {
  const { c } = useTheme();
  if (id === 'kaspi' && !brand) return <KaspiLogo size={z(36)} radius={z(12)} />;
  return (
    <View style={[s.center, { width: z(36), height: z(36), borderRadius: z(12), backgroundColor: fixed.white, borderWidth: 1, borderColor: c.line }]}>
      {brand ? (/master/i.test(brand) ? <Mastercard h={z(14)} /> : <Visa h={z(9)} />) : <HalykMark size={z(24)} />}
    </View>
  );
}

/** Белгіше · bang (леп белгісі): жіңішке сызық + нүкте, dDanger түсті (Figma icon/bang) */
export function Bang({ size, color = 'dDanger' }: { size: number; color?: ColorName }) {
  const { c } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M12 5.5V13.5" stroke={c[color]} strokeWidth={2.4} strokeLinecap="round" />
      <Circle cx={12} cy={18.25} r={1.55} fill={c[color]} />
    </Svg>
  );
}

/** Белгіше · check: құсбелгі (түсі — токен) */
export function Tick({ size, color }: { size: number; color: ColorName }) {
  const { c } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M5 12.5L10 17L19 7.5" stroke={c[color]} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/** Duet 2 · 26 v3-b «Төленді» сол парақта (Figma 916:4652; қараңғы 916:4678): аралық 18 · сәтті белгі 56 + «Төленді · X ₸» 22 semibold ·
 *  кассада қолдану кеңесі (accentSoft) · чек жолы · «Кассада қазір қолдану» · «Кейін» */
function PaidView({ r, name, word, planOnly, z, onReceipt, onUse, onLater }: { r: Paid; name: string; word: string; planOnly?: boolean; z: (n: number) => number; onReceipt: (no: string) => void; onUse: () => void; onLater: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  return (
    <View style={{ gap: z(18), marginTop: z(4) }} testID="pay-paid" accessibilityLiveRegion="polite">
      <View style={[s.row, { gap: z(14) }]}>
        <View style={[s.center, { width: z(56), height: z(56), borderRadius: 999, backgroundColor: c.successSoft }]}><Tick size={z(28)} color="success" /></View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text exact size={22} weight="semibold" tracking={0} accessibilityRole="header" testID="pay-paid-title">{tt('Төленді · {0}', [money(r.pack?.pricePaid ?? r.receipt?.total ?? 0)])}</Text>
          {r.pack ? <Text exact size={14} tracking={0} color="ink2">{tt('{0} пакеті белсенді · {1}', [name, `${r.pack.unitsTotal} ${word}`])}</Text> : null}
        </View>
      </View>
      <View style={[s.row, { gap: z(12), padding: z(14), borderRadius: z(16), backgroundColor: c.well }]}>
        <Icon name={planOnly ? 'calendar' : 'qr'} size={z(24)} color="accentInk" />
        <Text exact size={14} lineHeight={20} weight="medium" tracking={0} color="accentInk" style={{ flex: 1 }}>
          {planOnly ? t('Тек алдын ала жоспар бойынша: күн мен уақытты таңдаңыз — мекеме дәл сол уақытқа дайындайды.') : t('Кассада «Сканер»-ді ашып, кассир көрсеткен QR-ды оқытыңыз. Интернетсіз де ашылады.')}
        </Text>
      </View>
      {r.receipt ? (
        <Pressable testID="pay-paid-receipt" onPress={() => onReceipt(r.receipt!.no)} scaleTo={0.99} accessibilityRole="button" style={[s.row, { gap: z(8), minHeight: z(22) }]}>
          <Text exact size={14} tracking={0} color="ink2" style={{ flex: 1 }}>{tt('Чек және растау № {0}', [r.receipt.no])}</Text>
          <Text exact size={14} weight="semibold" tracking={0} color="accent">{`${t('Ашу')} ›`}</Text>
        </Pressable>
      ) : null}
      <BigButton title={planOnly ? t('Жазылу') : t('Кассада қазір қолдану')} onPress={onUse} testID="pay-paid-use" />
      <Pressable testID="pay-paid-later" onPress={onLater} scaleTo={0.98} accessibilityRole="button">
        <Text exact size={14} weight="medium" tracking={0} color="ink2" align="center">{t('Кейін · пакет «Пакеттерім» бөлімінде тұрады')}</Text>
      </Pressable>
    </View>
  );
}

const mmss = (ms: number) => { const sec = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };

/** Duet 2 · 26 v3-c Kaspi-ді күту (Figma 916:4810; қараңғы 916:4860): сақина 56 (қалған уақыт) + Kaspi 36 · «Kaspi-де растаңыз» 22 semibold ·
 *  3 қадам (surface, бұрышы 20) · кері санақ (warningSoft) · «Kaspi-ді ашу» · «Басқа тәсілмен төлеу» */
function KaspiWait({ z, step, until, phone, sub, onOpen, onOther }: { z: (n: number) => number; step: number; until?: number; phone: string; sub: string; onOpen: () => void; onOther: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  const left = until ? Math.max(0, until - now) : KASPI_WAIT_MS;
  const frac = left / KASPI_WAIT_MS;
  const R = 26.5, L = 2 * Math.PI * R;
  const steps = [
    { title: t('Kaspi-ге сұрау жіберілді'), sub: tt('{0} нөміріне', [phone]) },
    { title: t('Kaspi қосымшасында растаңыз'), sub: t('«Төлемдер» бөлімінде Medeo сұрауы тұр') },
    { title: t('Осында өзі ораласыз'), sub: t('Пакет бірден белсенді болады') },
  ];
  return (
    <View style={{ gap: z(18), marginTop: z(4) }} testID="kaspi-wait">
      <View style={[s.row, { gap: z(14) }]}>
        <View style={{ width: z(56), height: z(56) }}>
          <Svg width={z(56)} height={z(56)} viewBox="0 0 56 56" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no">
            <Circle cx={28} cy={28} r={R} stroke={c.off} strokeWidth={3} fill="none" />
            <Circle cx={28} cy={28} r={R} stroke={c.accent} strokeWidth={3} fill="none" strokeLinecap="round" strokeDasharray={`${L * frac} ${L}`} transform="rotate(-90 28 28)" />
          </Svg>
          <View style={{ position: 'absolute', left: z(10), top: z(10) }}><KaspiLogo size={z(36)} radius={z(12)} /></View>
        </View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text exact size={22} weight="semibold" tracking={0} accessibilityRole="header">{t('Kaspi-де растаңыз')}</Text>
          <Text exact size={14} tracking={0} color="ink2" numberOfLines={2}>{sub}</Text>
        </View>
      </View>
      <View style={{ backgroundColor: c.dSurface, borderRadius: z(20), padding: z(16), gap: z(14) }} accessibilityLiveRegion="polite">
        {steps.map((x, i) => {
          const done = i < step, cur = i === step;
          return (
            <View key={x.title} style={[s.row, { gap: z(12), alignItems: 'flex-start' }]}>
              <View style={[s.center, { width: z(28), height: z(28), borderRadius: 999, backgroundColor: done ? c.success : cur ? c.accent : c.accentSoft }]}>
                {done ? <Tick size={z(16)} color="dOnAccent" /> : <Text exact size={13} weight="bold" tracking={0} color={cur ? 'dOnAccent' : 'accentInk'}>{String(i + 1)}</Text>}
              </View>
              <View style={{ flex: 1, gap: z(2) }}>
                <Text exact size={15} weight="semibold" tracking={0}>{x.title}</Text>
                <Text exact size={13} lineHeight={18} tracking={0} color="ink2">{x.sub}</Text>
              </View>
            </View>
          );
        })}
      </View>
      {until ? (
        <View style={[s.row, { alignSelf: 'flex-start', gap: z(8), paddingHorizontal: z(12), paddingVertical: z(8), borderRadius: 999, backgroundColor: c.warningSoft }]} testID="kaspi-timer">
          <Icon name="clock" size={z(16)} color="warning" />
          <Text exact size={13} weight="semibold" tracking={0} color="warning" tabular>{tt('Сұрау {0} ішінде жарамды', [mmss(left)])}</Text>
        </View>
      ) : null}
      <BigButton title={t('Kaspi-ді ашу')} onPress={onOpen} testID="kaspi-open" />
      <Pressable testID="kaspi-other" onPress={onOther} scaleTo={0.98} accessibilityRole="button">
        <Text exact size={15} weight="semibold" tracking={0} color="accent" align="center">{t('Басқа тәсілмен төлеу')}</Text>
      </Pressable>
    </View>
  );
}

/** Duet 2 · 26 v3-d «Төлем өтпеді» толық экран (Figma 916:4965; қараңғы 916:5000): жабу 44 · белгі 64 (dangerSoft) · 32 bold тақырып ·
 *  «Не тексеруге болады» тізімі · «Қайта төлеу» / «Басқа тәсіл таңдау» / «Қолдау қызметіне жазу».
 *  «Баға мен пакет 15 минут сақталады» жолы қойылмады: серверде бағаны ұстап тұру жоқ (Патшаның шешімін күтеді). */
function KaspiFail({ z, total, height, top, timeout, onClose, onRetry, onEditPhone, onOther, onSupport }: { z: (n: number) => number; total: number; height: number; top: number; timeout: boolean; onClose: () => void; onRetry: () => void; onEditPhone: () => void; onOther: () => void; onSupport: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const tips = [tt('Kaspi-дегі сұрауды {0} минут ішінде растадыңыз ба', [KASPI_WAIT_MS / 60_000]), tt('Kaspi Gold-та {0} бар ма', [money(total)]), t('Интернет тұрақты ма (Wi-Fi немесе мобильді)')];
  return (
    <View style={{ height }} testID="kaspi-fail">
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: top + z(71), paddingHorizontal: z(24), paddingBottom: z(16), gap: z(14) }} showsVerticalScrollIndicator={false}>
        <View style={[s.center, { width: z(64), height: z(64), borderRadius: 999, backgroundColor: c.dangerSoft }]}><Bang size={z(30)} /></View>
        <Text exact size={32} weight="bold" tracking={0} accessibilityRole="header">{t('Төлем өтпеді')}</Text>
        {/* Мерзім өтіп кетсе — ақша алынбағанына сенімді емеспіз (клиент соңғы секундта растауы мүмкін), сондықтан басқаша айтамыз */}
        <Text exact size={17} lineHeight={24} tracking={0} color="ink2">{timeout ? t('Kaspi-ден растау келмеді. Төлеген болсаңыз, пакет «Пакеттерім» бөлімінде пайда болады.') : t('Kaspi төлемді растамады. Картаңыздан ақша алынған жоқ.')}</Text>
        <View style={{ backgroundColor: c.dSurface, borderRadius: z(20), padding: z(16), gap: z(12) }}>
          <Text exact size={15} weight="semibold" tracking={0}>{t('Не тексеруге болады')}</Text>
          {tips.map((x) => (
            <View key={x} style={[s.row, { gap: z(10) }]}>
              <View style={{ width: z(6), height: z(6), borderRadius: 999, backgroundColor: c.ink3 }} />
              <Text exact size={14} lineHeight={20} tracking={0} color="ink2" style={{ flex: 1 }}>{x}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: z(16), gap: z(12), marginBottom: -z(12) }}>
        <BigButton title={tt('Қайта төлеу · {0}', [money(total)])} onPress={onRetry} testID="kaspi-fail-retry" />
        <BigButton title={t('Нөмірді өзгерту')} tone="soft" onPress={onEditPhone} testID="kaspi-fail-edit-phone" />
        <BigButton title={t('Басқа тәсіл таңдау')} tone="soft" onPress={onOther} testID="kaspi-fail-other" />
        <Pressable testID="kaspi-fail-support" onPress={onSupport} scaleTo={0.98} accessibilityRole="link">
          <Text exact size={15} weight="semibold" tracking={0} color="ink2" align="center">{t('Қолдау қызметіне жазу')}</Text>
        </Pressable>
      </View>
      <Pressable testID="kaspi-fail-close" onPress={onClose} accessibilityRole="button" accessibilityLabel={t('Жабу')} hitSlop={6}
        style={[s.center, { position: 'absolute', top: top + z(1), right: z(16), width: z(44), height: z(44), borderRadius: 999, backgroundColor: c.fill }]}>
        <Icon name="x" size={z(20)} color="ink" strokePx={1.8} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  link: { textDecorationLine: 'underline' }, // көксіз түсте сілтеме астын сызумен танылады (4-нұсқа, 2026-12-25)
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  logos: { flexDirection: 'row', gap: 4 },
  logo: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 6, height: 22, flexDirection: 'row', alignItems: 'center', gap: 3 },
});
