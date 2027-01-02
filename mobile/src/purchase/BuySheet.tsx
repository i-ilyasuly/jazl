// Төлем парағы (Figma 08 «A — Сатып алу · Төлем парағы», «Қате · төлем өтпеді»): ұсыныс бетінің үстінен шығады.
// Duet (27-блок, 05 «Төлем парағы» 832:6425): пакет → «Бөлек алсаңыз» / «Пакет үнемі» / Medeo бонусы (тек осы мекемеде, қосқыш) →
// «Төленеді» → тәсіл (Өзгерту) → [тек карта/Halyk таңдалса: Halyk ePay қорғау жолы + 5 белгі] → «Төлеу · X ₸» → астында 1 жол оферта/қайтару сілтемесі.
// Сынақ/ескерту жазулары қойылмайды (Патша, 2026-11-30; А нұсқасы, 2026-12-26).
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
import { brands, fonts } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { Sheet } from '@/ui/layout/Sheet';
import { Text } from '@/ui/primitives/Text';
import { Strike } from '@/ui/motion/Strike';
import { Toggle } from '@/ui/primitives/Toggle';
import { sc, usePageScale } from '@/ui/layout/scale';
import { useCity } from '@/location/city';
import { cityKey, cityLabel } from '@/onboarding/cities';
import { HalykLogo, HalykMark, Mastercard, Visa } from './logos';
import { Bang, Check, Chip, KaspiFail, KaspiLogo, KaspiWait, MethodLogo, PaidView, Row, Tick } from './BuySheetParts';
export { Bang, Tick };
import { cancelPayment, newKey, payError, paymentStatus, startPurchase, testConfirm, useBonus, useCards, usePayConfig, type GiftReq, type Method, type PayResult } from './api';
import { RollNumber } from '@/ui/motion/RollNumber';
import { isSafeUrl } from '@/lib/safeUrl';
import { fmtFull, fmtNational, maskPhone, nationalDigits } from '@/lib/phone';

type Offer = { slug: string; name: string; venueName: string; venueCity?: string; kind: Kind; photo: string | null; validDays: number; qtyWord: string; installment: number[] | null; planOnly?: boolean };
type Size = { units: number; price: number; old: number };
type Paid = Extract<PayResult, { status: 'paid' }>;
/** Duet 2 · 26 (Figma 916:4652 / 4810 / 4965 / 5094): form.err — сол парақтағы қате жолағы (v3-e); paid — сол парақта «Төленді» (v3-b);
 *  kaspiWait.until — Kaspi сұрауының кері санағы (v3-c); kaspiFail — Kaspi растамады, толық экран (v3-d) */
type Stage = { k: 'form'; err?: { title: string; sub?: string } } | { k: 'methods' } | { k: 'busy'; text: string; bank?: { url: string } } | { k: 'test3ds'; paymentId: string }
  | { k: 'kaspiPhone' } | { k: 'kaspiWait'; step: number; until?: number } | { k: 'paid'; r: Paid } | { k: 'kaspiFail'; timeout: boolean };
type PayWay = { key: string; id: Method; cardId?: string; title: string; sub: string };
const mask = fmtFull;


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
            {cur.id !== 'kaspi' ? (
              <View style={{ gap: z(6) }} testID="pay-halyk-trust">
                <View style={[s.row, { gap: z(5) }]}>
                  <Icon name="gLock" size={z(13)} color="ink3" />
                  <Text type="micro" color="ink3" style={{ flex: 1 }}>{t('Halyk ePay қорғайды')}</Text>
                </View>
                <View style={s.logos} accessibilityLabel="Visa, Mastercard, Visa Secure, Mastercard ID Check, Halyk ePay">
                  {/* Halyk ePay талабы: төлем жүйелері + 3-D Secure белгілері. Тек карта/Halyk тәсілінде ғана (А нұсқасы, 2026-12-26) */}
                  <Chip><Visa h={8} /></Chip>
                  <Chip><Mastercard h={12} /></Chip>
                  <Chip><Visa h={6} /><Text size={10} weight="bold" style={{ color: brands.visa }} maxFontSizeMultiplier={1}>Secure</Text></Chip>
                  <Chip><Mastercard h={9} /><Text size={10} weight="bold" style={{ color: brands.mcInk }} maxFontSizeMultiplier={1}>ID Check</Text></Chip>
                  <Chip><HalykLogo h={11} /><Text size={10} weight="bold" style={{ color: brands.halyk }} maxFontSizeMultiplier={1}>ePay</Text></Chip>
                </View>
              </View>
            ) : null}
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
            {/* Келісім — батырма астында 1 ықшам жол (А нұсқасы, 2026-12-26) */}
            <Text type="micro" color="ink3" align="center" testID="pay-agree" style={{ marginTop: -z(4) }}>
              {t('Төлеу арқылы ')}
              <Text type="micro" color="ink2" style={s.link} onPress={() => openLegal(lang, 'offer')} accessibilityRole="link">{t('оферта')}</Text>
              {t(' мен ')}
              <Text type="micro" color="ink2" style={s.link} onPress={() => openLegal(lang, 'refund')} accessibilityRole="link">{t('қайтару ережесін')}</Text>
              {t(' қабылдайсыз')}
            </Text>
          </>
        )}
      </View>
    </Sheet>
  );
}

/** Жол: сол жақта Duet/Body ink2 атау, оң жақта мән (Figma: аралық 8) */
const s = StyleSheet.create({
  link: { textDecorationLine: 'underline' }, // көксіз түсте сілтеме астын сызумен танылады (4-нұсқа, 2026-12-25)
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  logos: { flexDirection: 'row', gap: 4 },
  logo: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 6, height: 22, flexDirection: 'row', alignItems: 'center', gap: 3 },
});
