// Төлем парағы (Figma 08 «A — Сатып алу · Төлем парағы», «Қате · төлем өтпеді»): ұсыныс бетінің үстінен шығады.
// Duet (27-блок, 05 «Төлем парағы» 832:6425): пакет → «Бөлек алсаңыз» / «Пакет үнемі» / Medeo бонусы (тек осы мекемеде, қосқыш) →
// «Төленеді» → тәсіл (Өзгерту) → келісім мәтіні (белгісіз: «Төлей отырып, … қабылдайсыз») → қорғау жолы + төлем логотиптері
// (ресми белгілер, Halyk ePay талабы — Duet-те жоқ, бірақ банк талабы болғандықтан қалды) → «Төлеу · X ₸». Бәрі бет масштабымен k.
// Сынақ/ескерту жазулары қойылмайды (Патша, 2026-11-30).
// Medeo бонусы жолы әрқашан көрінеді (Figma 61:2): бонус жоқ болса — 0 ₸, қосқыш өшірулі.
// Тәсілдер: Kaspi Pay (Патша шешімі: Figma-дағыдай; нақты режимде сервер қабылдамаса — түсінікті қате), банк картасы және бөліп төлеу
// (Halyk ePay беті — браузерде), Homebank QR кейін. Банк бетінен оралғанда төлем күйін өзіміз сұраймыз.
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ApiError } from '@/api';
import { photoBg } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { track } from '@/lib/track';
import { openLegal } from '@/lib/links';
import { prefs } from '@/lib/prefs';
import { fonts } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { Strike } from '@/ui/Strike';
import { Toggle } from '@/ui/Toggle';
import { sc, usePageScale } from '@/ui/scale';
import { HalykLogo, HalykMark, Mastercard, Visa } from './logos';
import { newKey, payError, paymentStatus, startPurchase, testConfirm, useBonus, useCards, usePayConfig, type GiftReq, type Method, type PayResult } from './api';
import { RollNumber } from '@/ui/RollNumber';
import { isSafeUrl } from '@/lib/safeUrl';
import { fmtFull, fmtNational, nationalDigits } from '@/lib/phone';

type Offer = { slug: string; name: string; venueName: string; kind: Kind; photo: string | null; validDays: number; qtyWord: string; installment: number[] | null };
type Size = { units: number; price: number; old: number };
type Stage = { k: 'form' } | { k: 'methods' } | { k: 'busy'; text: string; bank?: { url: string } } | { k: 'test3ds'; paymentId: string } | { k: 'error'; text: string }
  | { k: 'kaspiPhone' } | { k: 'kaspiWait'; step: number };
type PayWay = { key: string; id: Method; cardId?: string; title: string; sub: string };
const mask = fmtFull;

const KASPI = require('../../assets/images/kaspi.png');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** gift — сыйлыққа алу (Figma 20 G1): төленген соң «Сілтеме дайын» (G2) беті ашылады; count > 1 — бағасы × адам саны */
/** fromPackId — қайта алу (Figma 20 R1): ескі пакеттің қалған бірлігі жаңасына көшеді, төленген соң R2 беті */
export function BuySheet({ open, onClose, offer, size, gift, fromPackId }: { open: boolean; onClose: () => void; offer: Offer; size: Size; gift?: GiftReq; fromPackId?: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  const { t, tt, lang } = useT();
  const qc = useQueryClient();
  const cfg = usePayConfig();
  const bonusQ = useBonus(offer.slug);
  const usable = Math.min(bonusQ.data?.usable ?? 0, size.price);
  const halyk = Boolean(cfg.data?.hosted.some((h) => h.id === 'halyk'));
  const cards = useCards();
  const [kaspiPhone, setKaspiPhone] = useState('');
  const [phone, setPhone] = useState('7');
  const [keep, setKeep] = useState(true);
  useEffect(() => { void prefs.get('kaspiPhone').then((v) => { if (v) { setKaspiPhone(v); setPhone(v); } }); }, []);
  // Тәсілдер: Kaspi Pay (нөмірге шот), сақталған карталар (Halyk-та сақталған), жаңа банк картасы, Halyk бөліп төлеу (Патша, 2026-11-30)
  const ways: PayWay[] = [
    { key: 'kaspi', id: 'kaspi', title: 'Kaspi Pay', sub: kaspiPhone ? tt('Шот {0} нөміріне', [mask(kaspiPhone)]) : t('Kaspi.kz қосымшасында растайсыз') },
    ...(cards.data ?? []).map((x) => ({ key: `saved:${x.id}`, id: 'card' as const, cardId: x.id, title: `${x.brand} •• ${x.last4}`, sub: t('Сақталған карта') })),
    // «Halyk арқылы төлеу» (mini app-тағыдай, 2026-11-24): Homebank қосымшасы ашылады, клиент сонда растайды — карта енгізілмейді
    ...(cfg.data?.hosted.some((h) => h.id === 'halyk' && h.qr) ? [{ key: 'homebank', id: 'homebank' as const, title: 'Halyk · Homebank', sub: t('Homebank қосымшасында растайсыз') }] : []),
    ...(halyk ? [{ key: 'card', id: 'card' as const, title: t('Банк картасы'), sub: 'Halyk ePay · Visa, Mastercard' }] : []),
    ...(halyk && offer.installment?.length ? [{ key: 'installment', id: 'installment' as const, title: t('Бөліп төлеу'), sub: tt('Halyk · {0} айға, үстемесіз', [offer.installment.join(', ')]) }] : []),
    ...(cfg.data && !cfg.data.live && !halyk ? [{ key: 'test', id: 'test' as const, title: t('Банк картасы'), sub: 'Visa, Mastercard' }] : []),
  ];
  const [method, setMethod] = useState<string>('kaspi');
  const [useBon, setUseBon] = useState(true);
  const [stage, setStage] = useState<Stage>({ k: 'form' });
  const [saveCard, setSaveCard] = useState(true);
  const key = useRef(newKey());
  const [shown, setShown] = useState(open);
  if (open !== shown) { setShown(open); if (open) setStage({ k: 'form' }); }
  useEffect(() => { if (open) track(gift ? 'gift_start' : 'buy_start', offer.slug); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const bonus = useBon ? usable : 0;
  const total = Math.max(0, size.price - bonus);
  const cur = ways.find((m) => m.key === method) ?? ways[0];

  const finish = (r: PayResult) => {
    if (r.status === 'paid') {
      qc.setQueryData(['payment', r.paymentId], r);
      void qc.invalidateQueries({ queryKey: ['packs'] });
      void qc.invalidateQueries({ queryKey: ['bonus'] });
      key.current = newKey();
      haptic.success();
      onClose();
      if (gift) {
        void qc.invalidateQueries({ queryKey: ['gifts'] });
        const codes = r.gifts?.length ? r.gifts.map((x) => x.code) : r.gift ? [r.gift.code] : [];
        router.replace({ pathname: '/gift-sent', params: { codes: codes.join(','), title: offer.name, to: gift.toPhone ? 'phone' : 'link' } });
      } else if (fromPackId) {
        router.replace({ pathname: '/rebuy-done', params: { id: r.pack.id, total: String(r.pack.unitsTotal), until: r.pack.validUntil, paid: String(r.pack.pricePaid), word: offer.qtyWord } });
      } else router.push({ pathname: '/pay/[id]', params: { id: r.paymentId } });
      return true;
    }
    return false;
  };
  const fail = (e: unknown) => {
    key.current = newKey(); // өтпеді — келесі әрекет жаңа төлем
    haptic.error();
    const code = e instanceof ApiError ? e.code : undefined;
    const reason = e instanceof ApiError ? (e.data as { reason?: string } | undefined)?.reason : undefined;
    setStage({ k: 'error', text: t(payError(code, reason)) });
  };
  /** Банк бетінен оралғанда: күйді бірнеше рет сұраймыз (хабар кешігуі мүмкін) */
  // Банкте күту кезінде клиент бас тарта алады (Патша, 2026-12-01: «Halyk-ке лақтырғаннан кейін төленбейінше артқа қайтпай жатыр»):
  // «Бас тарту» не парақты жабу — сұрау тоқтайды, келесі әрекет жаңа төлем болады (төленбеген төлем серверде өз мерзімімен жабылады).
  const run = useRef(0);
  const kaspiWaiting = useRef(false); // шот Kaspi-ге кетті, клиент растауын күтеміз — осы кезде парақты жабуға болады
  const cancelWait = () => { run.current++; key.current = newKey(); setStage({ k: 'form' }); onClose(); };
  const poll = async (id: string, tries = 12, text = t('Төлем тексерілуде…'), bank?: { url: string }, keepStage = false) => {
    const me = ++run.current;
    if (!keepStage) setStage({ k: 'busy', text, bank });
    for (let i = 0; i < tries; i++) {
      if (me !== run.current) return;
      try { const r = await paymentStatus(id); if (me !== run.current) return; if (finish(r)) return; } catch (e) { if (e instanceof ApiError && e.code === 'payment_failed') return fail(e); }
      await sleep(i < 4 ? 1000 : 2000);
    }
    if (me !== run.current) return;
    setStage({ k: 'error', text: t('Төлем әлі расталмады. «Пакеттерім»-де тексеріңіз — ақша алынса, пакет сонда пайда болады') });
  };
  // Kaspi (mini app ағыны, Figma 08 «Kaspi · шот күтілуде»): нөмір (бір рет, сақталады) → шот жіберіледі → 3 қадам → пакет қосылады
  const kaspiSend = async (num: string) => {
    if (num.length !== 11) { haptic.error(); return; }
    if (keep) { setKaspiPhone(num); void prefs.set('kaspiPhone', num); }
    setStage({ k: 'kaspiWait', step: 0 });
    try {
      const r = await startPurchase({ offerSlug: offer.slug, units: size.units, method: 'kaspi', idempotencyKey: key.current, useBonus: bonus > 0, gift, fromPackId, kaspiPhone: num });
      if (r.status === 'paid') {
        setStage({ k: 'kaspiWait', step: 1 }); await sleep(900);
        setStage({ k: 'kaspiWait', step: 2 }); await sleep(700);
        finish(r); return;
      }
      // Шот Kaspi-ге жіберілді: клиент қосымшаны ашып растағанша (шамамен 2 минут) «күту» экранында қаламыз
      setStage({ k: 'kaspiWait', step: 1 });
      kaspiWaiting.current = true;
      await poll(r.paymentId, 60, undefined, undefined, true);
    } catch (e) { fail(e); } finally { kaspiWaiting.current = false; }
  };
  const pay = async () => {
    if (cur.id === 'kaspi' && total > 0) { if (kaspiPhone) void kaspiSend(kaspiPhone); else setStage({ k: 'kaspiPhone' }); return; }
    setStage({ k: 'busy', text: t('Төлем жіберілуде…') });
    try {
      const r = await startPurchase({ offerSlug: offer.slug, units: size.units, method: cur.id, cardId: cur.cardId, save: cur.key === 'card' ? saveCard : undefined, idempotencyKey: key.current, useBonus: bonus > 0, gift, fromPackId });
      if (finish(r)) return;
      if (r.status === 'action_required') {
        const url = isSafeUrl(r.confirmUrl) || r.confirmUrl?.startsWith('app:/pay/3ds/') ? r.confirmUrl ?? '' : ''; // H5 · P4
        if (url.startsWith('app:/pay/3ds/')) { setStage({ k: 'test3ds', paymentId: r.paymentId }); return; }
        if (cur.id === 'homebank' && url) {
          // Homebank қосымшасы (homebankLink): ашылмаса — банк беті браузерде; оралғанда күйді ұзағырақ күтеміз (клиент қосымшада растайды)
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

  return (
    <Sheet trayKey={stage.k === 'busy' ? 'form' : stage.k} open={open} onClose={() => { if ((stage.k === 'busy' && stage.bank) || (stage.k === 'kaspiWait' && kaspiWaiting.current)) cancelWait(); else if (stage.k === 'methods' || stage.k === 'kaspiPhone' || stage.k === 'test3ds') setStage({ k: 'form' }); else if (stage.k !== 'busy' && stage.k !== 'kaspiWait') onClose(); }}>
      <View style={{ gap: z(14) }} testID="buy-sheet">
        {stage.k === 'error' ? (
          <View style={{ alignItems: 'center', gap: z(12) }} testID="pay-error">
            <View style={[s.center, { width: z(64), height: z(64), borderRadius: 999, marginTop: z(8), backgroundColor: c.dangerSoft }]}><Text type="h1" color="dDanger">!</Text></View>
            <Text type="h2" align="center" accessibilityRole="header">{t('Төлем өтпеді')}</Text>
            <Text type="body" color="ink2" align="center">{`${stage.text}. ${t('Ақша алынған жоқ.')}`}</Text>
            <Button title={t('Қайта көру')} onPress={() => void pay()} testID="pay-retry" />
            <Button title={t('Басқа тәсілмен төлеу')} variant="secondary" onPress={() => setStage({ k: 'methods' })} />
            <Text type="caption" color="ink3" align="center">{t('Пакет сатып алынбады. Қайталасаңыз, жаңа төлем жасалады.')}</Text>
          </View>
        ) : stage.k === 'methods' ? (
          <View style={{ gap: z(10) }} testID="pay-methods">
            <Text type="h2" accessibilityRole="header">{t('Төлем тәсілі')}</Text>
            {ways.map((m) => {
              const on = m.key === cur.key;
              return (
                <Pressable key={m.key} testID={`method-${m.key}`} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { setMethod(m.key); setStage({ k: 'form' }); }}
                  style={[s.row, card, on ? { backgroundColor: c.accentSoft } : null]}>
                  <MethodLogo id={m.id} brand={m.cardId ? m.title : undefined} z={z} />
                  <View style={{ flex: 1 }}><Text type="bodyStrong" color={on ? 'accentInk' : 'ink'} numberOfLines={1}>{m.title}</Text><Text type="caption" color={on ? 'accentInk' : 'ink3'} numberOfLines={1}>{m.sub}</Text></View>
                  {on ? <Icon name="checkBold" size={z(20)} color="accent" /> : null}
                </Pressable>
              );
            })}
            {/* «Карта қосу» (mini app-тағыдай): жаңа банк картасы — төлегенде Halyk бетінде енгізіледі және сақталады */}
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
                  style={{ flex: 1, fontSize: z(20), fontFamily: fonts.semibold, color: c.ink, padding: 0 }} accessibilityLabel={t('Kaspi.kz нөмірі')} />
              </View>
            </View>
            <Text type="caption" color="ink2">{t('Шот Kaspi.kz қосымшасына келеді, төлемді сол жерде растайсыз.')}</Text>
            <Check testID="kaspi-keep" on={keep} set={setKeep} z={z}>
              <Text type="body" style={{ flex: 1 }}>{t('Нөмірді келесі төлемдер үшін сақтау')}</Text>
            </Check>
            <Button title={t('Шот жіберу')} variant="kaspi" disabled={phone.length !== 11} onPress={() => void kaspiSend(phone)} testID="kaspi-send" />
          </View>
        ) : stage.k === 'kaspiWait' ? (
          <View style={{ gap: z(14), alignItems: 'center' }} testID="kaspi-wait">
            <KaspiLogo size={z(64)} radius={z(18)} />
            <Text type="h2" align="center" accessibilityRole="header">{t('Kaspi.kz қосымшасын ашыңыз')}</Text>
            <Text type="body" color="ink2" align="center">{tt('{0} шоты {1} нөміріне жіберілді', [money(total), mask(kaspiPhone || phone)])}</Text>
            <View style={{ alignSelf: 'stretch', backgroundColor: c.dSurface, borderRadius: z(16), padding: z(14), gap: z(12) }} accessibilityLiveRegion="polite">
              {[t('Kaspi.kz-ке шот келді'), t('Төлемді растаңыз'), t('Пакет автоматты қосылады')].map((x, i) => {
                const done = i < stage.step, now = i === stage.step;
                return (
                  <View key={x} style={[s.row, { gap: z(10) }]}>
                    <View style={[s.center, { width: z(24), height: z(24), borderRadius: 999, backgroundColor: done ? c.success : now ? c.accent : c.line }]}>
                      {done ? <Icon name="checkBold" size={z(12)} color="dOnAccent" /> : <Text type="micro" color={now ? 'dOnAccent' : 'ink3'}>{String(i + 1)}</Text>}
                    </View>
                    <Text type={now ? 'bodyStrong' : 'body'} color={done || now ? 'ink' : 'ink3'}>{x}</Text>
                  </View>
                );
              })}
            </View>
            <Button title={t('Kaspi.kz ашу')} variant="kaspi" onPress={() => void Linking.openURL('kaspi://').catch(() => Linking.openURL('https://kaspi.kz/'))} testID="kaspi-open" />
            <Text type="caption" color="ink3" align="center">{t('Төлегеннен кейін осында автоматты ораласыз')}</Text>
          </View>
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
            <View style={[s.row, { gap: z(10) }]}>
              <View style={{ flex: 1 }}>
                <Text type="body" color="ink2">{t('Medeo бонусы')}</Text>
                <Text type="micro" color="ink3">{t('Тек осы мекемеде')}</Text>
              </View>
              <Text type="body" color={usable > 0 ? 'success' : 'ink3'}>{usable > 0 ? `−${money(usable)}` : money(0)}</Text>
              <Toggle testID="pay-bonus" label={t('Medeo бонусы')} value={usable > 0 && useBon} disabled={usable <= 0} onChange={setUseBon} />
            </View>
            {line}
            <View style={[s.row, { gap: z(8) }]}>
              <Text type="h3" style={{ flex: 1 }}>{t('Төленеді')}</Text>
              <RollNumber money value={total} testID="pay-total" textStyle={totalStyle} />
            </View>
            <Pressable testID="pay-method" onPress={() => setStage({ k: 'methods' })} scaleTo={0.99} style={[s.row, card]}>
              <MethodLogo id={cur.id} brand={cur.cardId ? cur.title : undefined} z={z} />
              <View style={{ flex: 1 }}><Text type="bodyStrong" numberOfLines={1}>{cur.title}</Text><Text type="caption" color="ink3" numberOfLines={1}>{cur.sub}</Text></View>
              <Text type="bodyStrong" color="accentInk">{t('Өзгерту')}</Text>
            </Pressable>
            {cur.key === 'card' ? (
              <Check testID="pay-save-card" on={saveCard} set={setSaveCard} z={z}>
                <Text type="caption" color="ink2" style={{ flex: 1 }}>{t('Картаны келесі төлемдер үшін сақтау')}</Text>
              </Check>
            ) : null}
            {/* Келісім — белгісіз мәтін (Duet): «Төлеу»-ді басу — оферта мен қайтару ережесін қабылдау */}
            <Text type="caption" color="ink3" testID="pay-agree">
              {t('Төлей отырып, ')}
              <Text type="caption" color="accentInk" onPress={() => openLegal(lang, 'offer')} accessibilityRole="link">{t('жария оферта')}</Text>
              {t(' мен ')}
              <Text type="caption" color="accentInk" onPress={() => openLegal(lang, 'refund')} accessibilityRole="link">{t('қайтару ережесін')}</Text>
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
                <Chip><Visa h={6} /><Text size={10} weight="bold" style={{ color: '#1A1F71' }} maxFontSizeMultiplier={1}>Secure</Text></Chip>
                <Chip><Mastercard h={9} /><Text size={10} weight="bold" style={{ color: '#141413' }} maxFontSizeMultiplier={1}>ID Check</Text></Chip>
                <Chip><HalykLogo h={11} /><Text size={10} weight="bold" style={{ color: '#00896B' }} maxFontSizeMultiplier={1}>ePay</Text></Chip>
              </View>
            </View>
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
  return <View style={[s.logo, { borderColor: c.line, backgroundColor: '#FFFFFF' }]} importantForAccessibility="no-hide-descendants">{children}</View>;
}

/** Kaspi белгісі Duet-тегідей (logo/kaspi): ақ шаршы, жиегі line, ішінде ресми белгі (шетінен 7,5%) */
function KaspiLogo({ size, radius }: { size: number; radius: number }) {
  const { c } = useTheme();
  return (
    <View style={[s.center, { width: size, height: size, borderRadius: radius, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: c.line }]}>
      <Image source={KASPI} style={{ width: size * 0.85, height: size * 0.85 }} contentFit="contain" accessibilityIgnoresInvertColors />
    </View>
  );
}

// Kaspi — ресми иконка; карта / бөліп төлеу — Halyk Bank белгісі. Бәрі Duet logo/kaspi қорабында: 36, бұрышы 12, ақ, жиегі line.
function MethodLogo({ id, brand, z }: { id: Method; brand?: string; z: (n: number) => number }) {
  const { c } = useTheme();
  if (id === 'kaspi' && !brand) return <KaspiLogo size={z(36)} radius={z(12)} />;
  return (
    <View style={[s.center, { width: z(36), height: z(36), borderRadius: z(12), backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: c.line }]}>
      {brand ? (/master/i.test(brand) ? <Mastercard h={z(14)} /> : <Visa h={z(9)} />) : <HalykMark size={z(24)} />}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  logos: { flexDirection: 'row', gap: 4 },
  logo: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 6, height: 22, flexDirection: 'row', alignItems: 'center', gap: 3 },
});
