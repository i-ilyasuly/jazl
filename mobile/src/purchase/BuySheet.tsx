// Төлем парағы (Figma 08 «A — Сатып алу · Төлем парағы», «Қате · төлем өтпеді»): ұсыныс бетінің үстінен шығады.
// Пакет → бөлек бағасы / үнем / Medeo бонусы (тек осы мекемеде, қосқыш) → төленеді → тәсіл (Өзгерту) → келісім (белгі) → төлем логотиптері
// (ресми белгілер, Halyk ePay талабы) → «Төлеу · X ₸». Сынақ/ескерту жазулары қойылмайды (Патша, 2026-11-30).
// Medeo бонусы жолы әрқашан көрінеді (Figma 61:2): бонус жоқ болса — 0 ₸, қосқыш өшірулі.
// Тәсілдер: Kaspi Pay (Патша шешімі: Figma-дағыдай; нақты режимде сервер қабылдамаса — түсінікті қате), банк картасы және бөліп төлеу
// (Halyk ePay беті — браузерде), Homebank QR кейін. Банк бетінен оралғанда төлем күйін өзіміз сұраймыз.
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Switch, TextInput, View } from 'react-native';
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
  const [agree, setAgree] = useState(true);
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
    if (!agree) { haptic.error(); return; }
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

  return (
    <Sheet corner={16} trayKey={stage.k === 'busy' ? 'form' : stage.k} open={open} onClose={() => { if ((stage.k === 'busy' && stage.bank) || (stage.k === 'kaspiWait' && kaspiWaiting.current)) cancelWait(); else if (stage.k === 'methods' || stage.k === 'kaspiPhone' || stage.k === 'test3ds') setStage({ k: 'form' }); else if (stage.k !== 'busy' && stage.k !== 'kaspiWait') onClose(); }}>
      <View style={{ paddingHorizontal: 2, gap: 14 }} testID="buy-sheet">
        {stage.k === 'error' ? (
          <View style={{ alignItems: 'center', gap: 12 }} testID="pay-error">
            <View style={[s.errIcon, { backgroundColor: c.redSoft }]}><Text size={28} weight="bold" color="red">!</Text></View>
            <Text size={20} weight="bold" align="center" accessibilityRole="header">{t('Төлем өтпеді')}</Text>
            <Text size={14} color="ink2" align="center">{`${stage.text}. ${t('Ақша алынған жоқ.')}`}</Text>
            <Button title={t('Қайта көру')} onPress={() => void pay()} testID="pay-retry" style={{ height: 48, borderRadius: 12 }} />
            <Button title={t('Басқа тәсілмен төлеу')} variant="secondary" onPress={() => setStage({ k: 'methods' })} style={{ height: 48, borderRadius: 12 }} />
            <Text size={12} color="ink3" align="center">{t('Пакет сатып алынбады. Қайталасаңыз, жаңа төлем жасалады.')}</Text>
          </View>
        ) : stage.k === 'methods' ? (
          <View style={{ gap: 10 }} testID="pay-methods">
            <Text size={20} weight="bold" accessibilityRole="header">{t('Төлем тәсілі')}</Text>
            {ways.map((m) => (
              <Pressable key={m.key} testID={`method-${m.key}`} accessibilityRole="radio" accessibilityState={{ checked: m.key === cur.key }} onPress={() => { setMethod(m.key); setStage({ k: 'form' }); }}
                style={[s.method, { backgroundColor: c.fill }]}>
                <MethodLogo id={m.id} brand={m.cardId ? m.title : undefined} />
                <View style={{ flex: 1 }}><Text size={16} weight="semibold">{m.title}</Text><Text size={13} color="ink2">{m.sub}</Text></View>
                {m.key === cur.key ? <Icon name="check" size={20} color="greenInk" /> : null}
              </Pressable>
            ))}
            {/* «Карта қосу» (mini app-тағыдай): жаңа банк картасы — төлегенде Halyk бетінде енгізіледі және сақталады */}
            <Pressable testID="method-add-card" onPress={() => { if (ways.some((w) => w.key === 'card')) { setMethod('card'); setSaveCard(true); setStage({ k: 'form' }); } else { onClose(); router.push('/cards'); } }}
              style={[s.method, { backgroundColor: c.fill }]}>
              <View style={[s.mLogo, { backgroundColor: c.surface }]}><Text size={22} weight="medium" color="blue">+</Text></View>
              <Text size={16} weight="semibold" color="blue" style={{ flex: 1 }}>{t('Карта қосу')}</Text>
            </Pressable>
            <Button title={t('Дайын')} onPress={() => setStage({ k: 'form' })} testID="pay-methods-done" style={{ height: 48, borderRadius: 12, marginTop: 4 }} />
          </View>
        ) : stage.k === 'kaspiPhone' ? (
          <View style={{ gap: 14 }} testID="kaspi-phone">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Image source={KASPI} style={{ width: 44, height: 44, borderRadius: 22 }} contentFit="contain" />
              <Text size={22} weight="bold" accessibilityRole="header">Kaspi Pay</Text>
            </View>
            <Text size={15} color="ink2">{t('Шот жіберілетін, Kaspi.kz-ке тіркелген нөмірді көрсетіңіз')}</Text>
            <View style={[s.field, { backgroundColor: c.fill }]}>
              <Text size={12} color="ink2">{t('Kaspi.kz нөмірі')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 20, fontFamily: fonts.semibold, color: c.ink }}>+7</Text>
                <TextInput testID="kaspi-input" autoFocus value={fmtNational(phone.slice(1))} keyboardType="phone-pad" placeholder="7__ ___ __ __" placeholderTextColor={c.ink3}
                  onChangeText={(v) => setPhone('7' + nationalDigits(v, phone.slice(1)))}
                  style={{ flex: 1, fontSize: 20, fontFamily: fonts.semibold, color: c.ink, padding: 0 }} accessibilityLabel={t('Kaspi.kz нөмірі')} />
              </View>
            </View>
            <Text size={13} color="ink2">{t('Шот Kaspi.kz қосымшасына келеді, төлемді сол жерде растайсыз.')}</Text>
            <Pressable testID="kaspi-keep" accessibilityRole="checkbox" accessibilityState={{ checked: keep }} onPress={() => setKeep(!keep)} scaleTo={1} style={s.agree}>
              <View style={[s.box, keep ? { backgroundColor: c.ink, borderColor: c.ink } : { borderColor: c.radio }]}>{keep ? <Svg width={14} height={14} viewBox="0 0 24 24"><Path d="M5 12.5L10 17L19 7.5" stroke={c.bg} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg> : null}</View>
              <Text size={14} style={{ flex: 1 }}>{t('Нөмірді келесі төлемдер үшін сақтау')}</Text>
            </Pressable>
            <Button title={t('Шот жіберу')} disabled={phone.length !== 11} onPress={() => void kaspiSend(phone)} testID="kaspi-send" style={{ height: 48, borderRadius: 12, backgroundColor: '#F14635' }} />
          </View>
        ) : stage.k === 'kaspiWait' ? (
          <View style={{ gap: 14, alignItems: 'center' }} testID="kaspi-wait">
            <Image source={KASPI} style={{ width: 64, height: 64, borderRadius: 16 }} contentFit="contain" />
            <Text size={22} weight="bold" align="center" accessibilityRole="header">{t('Kaspi.kz қосымшасын ашыңыз')}</Text>
            <Text size={14} color="ink2" align="center">{tt('{0} шоты {1} нөміріне жіберілді', [money(total), mask(kaspiPhone || phone)])}</Text>
            <View style={[s.steps, { backgroundColor: c.fill }]} accessibilityLiveRegion="polite">
              {[t('Kaspi.kz-ке шот келді'), t('Төлемді растаңыз'), t('Пакет автоматты қосылады')].map((x, i) => {
                const done = i < stage.step, now = i === stage.step;
                return (
                  <View key={x} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={[s.stepDot, { backgroundColor: done ? c.green : now ? c.ink : c.track }]}>
                      {done ? <Icon name="checkBold" size={12} color="onAccent" /> : <Text size={12} weight="bold" style={{ color: now ? c.bg : c.ink3 }}>{String(i + 1)}</Text>}
                    </View>
                    <Text size={15} weight={now ? 'semibold' : 'regular'} color={done || now ? 'ink' : 'ink3'}>{x}</Text>
                  </View>
                );
              })}
            </View>
            <Button title={t('Kaspi.kz ашу')} onPress={() => void Linking.openURL('kaspi://').catch(() => Linking.openURL('https://kaspi.kz/'))} testID="kaspi-open" style={{ height: 48, borderRadius: 12, backgroundColor: '#F14635', alignSelf: 'stretch' }} />
            <Text size={12} color="ink3" align="center">{t('Төлегеннен кейін осында автоматты ораласыз')}</Text>
          </View>
        ) : stage.k === 'test3ds' ? (
          <View style={{ gap: 12 }} testID="pay-3ds">
            <Text size={20} weight="bold" accessibilityRole="header">{t('Банк растауы')}</Text>
            <Button title={t('Растау')} onPress={() => void test3ds(true, stage.paymentId)} testID="pay-3ds-ok" />
            <Button title={t('Бас тарту')} variant="secondary" onPress={() => void test3ds(false, stage.paymentId)} testID="pay-3ds-no" />
          </View>
        ) : (
          <>
            <Text size={20} weight="bold" accessibilityRole="header">{t('Төлем')}</Text>
            <View style={s.packRow}>
              <View style={[s.packPhoto, { backgroundColor: c[photoBg[offer.kind]] }]}>{offer.photo ? <Image source={{ uri: offer.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text size={16} weight="semibold" numberOfLines={1}>{`${offer.name} · ${size.units} ${offer.qtyWord}`}</Text>
                <Text size={13} color="ink2" numberOfLines={1}>{`${offer.venueName} · ${tt('{0} күн', [offer.validDays])}`}</Text>
              </View>
            </View>
            <View style={[s.line, { backgroundColor: c.line }]} />
            <View style={{ gap: 10 }}>
              <Row k={t('Бөлек бағасы')} v={<Strike size={15}>{money(size.old)}</Strike>} />
              {size.old > size.price ? <Row k={t('Үнем')} v={<Text size={15} weight="semibold" color="greenInk">{`−${money(size.old - size.price)}`}</Text>} /> : null}
              <Row k={t('Medeo бонусы · осы мекемеде')} v={
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text size={15} weight="semibold" color={usable > 0 ? 'greenInk' : 'ink3'}>{usable > 0 ? `−${money(usable)}` : money(0)}</Text>
                  <Switch testID="pay-bonus" value={usable > 0 && useBon} disabled={usable <= 0} onValueChange={setUseBon} trackColor={{ true: c.green, false: c.track }} thumbColor="#FFFFFF" />
                </View>} />
            </View>
            <View style={[s.line, { backgroundColor: c.line }]} />
            <Row k={<Text size={15} weight="semibold">{t('Төленеді')}</Text>} v={<RollNumber money value={total} testID="pay-total" textStyle={{ fontFamily: fonts.bold, fontSize: 22, color: c.ink }} />} />
            <Pressable testID="pay-method" onPress={() => setStage({ k: 'methods' })} scaleTo={0.99} style={[s.method, { backgroundColor: c.fill }]}>
              <MethodLogo id={cur.id} brand={cur.cardId ? cur.title : undefined} />
              <View style={{ flex: 1 }}><Text size={16} weight="semibold">{cur.title}</Text><Text size={13} color="ink2" numberOfLines={1}>{cur.sub}</Text></View>
              <Text size={14} weight="medium" color="ink2">{t('Өзгерту')}</Text>
            </Pressable>
            {cur.key === 'card' ? (
              <Pressable testID="pay-save-card" accessibilityRole="checkbox" accessibilityState={{ checked: saveCard }} onPress={() => setSaveCard(!saveCard)} scaleTo={1} style={[s.agree, { minHeight: 32 }]}>
                <View style={[s.box, saveCard ? { backgroundColor: c.ink, borderColor: c.ink } : { borderColor: c.radio }]}>{saveCard ? <Svg width={14} height={14} viewBox="0 0 24 24"><Path d="M5 12.5L10 17L19 7.5" stroke={c.bg} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg> : null}</View>
                <Text size={13} color="ink2" style={{ flex: 1 }}>{t('Картаны келесі төлемдер үшін сақтау')}</Text>
              </Pressable>
            ) : null}
            <Pressable testID="pay-agree" accessibilityRole="checkbox" accessibilityState={{ checked: agree }} onPress={() => setAgree(!agree)} scaleTo={1} style={s.agree}>
              <View style={[s.box, agree ? { backgroundColor: c.ink, borderColor: c.ink } : { borderColor: c.radio }]}>{agree ? <Svg width={14} height={14} viewBox="0 0 24 24"><Path d="M5 12.5L10 17L19 7.5" stroke={c.bg} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg> : null}</View>
              <Text size={13} color="ink2" style={{ flex: 1 }}>
                {t('Төлей отырып, ')}
                <Text size={13} color="blue" onPress={() => openLegal(lang, 'offer')}>{t('жария офертаны')}</Text>
                {t(' және ')}
                <Text size={13} color="blue" onPress={() => openLegal(lang, 'refund')}>{t('қайтару ережесін')}</Text>
                {t(' қабылдаймын')}
              </Text>
            </Pressable>
            <View style={s.logos} accessibilityLabel="Visa, Mastercard, Visa Secure, Mastercard ID Check, Halyk ePay">
              {/* Halyk ePay талабы: төлем жүйелері + 3-D Secure белгілері. Бір қатарда, кішірек (Патша, 2026-12-02) */}
              <Chip><Visa h={8} /></Chip>
              <Chip><Mastercard h={12} /></Chip>
              <Chip><Visa h={6} /><Text size={10} weight="bold" style={{ color: '#1A1F71' }} maxFontSizeMultiplier={1}>Secure</Text></Chip>
              <Chip><Mastercard h={9} /><Text size={10} weight="bold" style={{ color: '#141413' }} maxFontSizeMultiplier={1}>ID Check</Text></Chip>
              <Chip><HalykLogo h={11} /><Text size={10} weight="bold" style={{ color: '#00896B' }} maxFontSizeMultiplier={1}>ePay</Text></Chip>
            </View>
            <Text size={12} color="ink3">{t('Төлемді Halyk Bank (ePay) өңдейді. Карта деректерін Medeo көрмейді және сақтамайды.')}</Text>
            <Button title={stage.k === 'busy' ? stage.text : tt('Төлеу · {0}', [money(total)])} loading={stage.k === 'busy'} disabled={!agree} onPress={() => void pay()} testID="pay-submit" style={{ height: 48, borderRadius: 12 }} />
            {stage.k === 'busy' && stage.bank ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {stage.bank.url ? <Button title={t('Homebank-ті қайта ашу')} variant="secondary" onPress={() => void Linking.openURL(stage.bank!.url).catch(() => undefined)} testID="pay-reopen" style={{ flex: 1, height: 46, borderRadius: 12 }} /> : null}
                <Button title={t('Бас тарту')} variant="secondary" onPress={cancelWait} testID="pay-cancel" style={{ flex: 1, height: 46, borderRadius: 12 }} />
              </View>
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

function Row({ k, v }: { k: React.ReactNode; v: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      {typeof k === 'string' ? <Text size={15} color="ink2" style={{ flexShrink: 1 }}>{k}</Text> : k}
      {v}
    </View>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  return <View style={[s.logo, { borderColor: c.line, backgroundColor: '#FFFFFF' }]} importantForAccessibility="no-hide-descendants">{children}</View>;
}

// Kaspi — ресми иконка; карта / бөліп төлеу — Halyk Bank белгісі
function MethodLogo({ id, brand }: { id: Method; brand?: string }) {
  if (brand) return <View style={[s.mLogo, { backgroundColor: '#FFFFFF' }]}>{/master/i.test(brand) ? <Mastercard h={14} /> : <Visa h={9} />}</View>;
  if (id === 'kaspi') return <Image source={KASPI} style={s.mLogo} contentFit="contain" accessibilityIgnoresInvertColors />;
  return <View style={[s.mLogo, { backgroundColor: '#FFFFFF' }]}><HalykMark size={24} /></View>;
}

const s = StyleSheet.create({
  packRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  packPhoto: { width: 48, height: 48, borderRadius: 12, overflow: 'hidden' },
  line: { height: 1 },
  method: { borderRadius: 12, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 },
  mLogo: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  agree: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  logos: { flexDirection: 'row', gap: 4 },
  logo: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 6, height: 22, flexDirection: 'row', alignItems: 'center', gap: 3 },
  field: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, gap: 4 },
  steps: { alignSelf: 'stretch', borderRadius: 16, padding: 14, gap: 12 },
  stepDot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  errIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
});
