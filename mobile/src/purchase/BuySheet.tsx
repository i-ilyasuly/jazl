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
import { useRef, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ApiError } from '@/api';
import { photoBg } from '@/catalog/OfferCard';
import type { Kind } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { openLegal } from '@/lib/links';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { HalykLogo, HalykMark, Mastercard, Visa } from './logos';
import { newKey, payError, paymentStatus, startPurchase, testConfirm, useBonus, usePayConfig, type Method, type PayResult } from './api';

type Offer = { slug: string; name: string; venueName: string; kind: Kind; photo: string | null; validDays: number; qtyWord: string; installment: number[] | null };
type Size = { units: number; price: number; old: number };
type Stage = { k: 'form' } | { k: 'methods' } | { k: 'busy'; text: string } | { k: 'test3ds'; paymentId: string } | { k: 'error'; text: string };

const KASPI = require('../../assets/images/kaspi.png');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function BuySheet({ open, onClose, offer, size }: { open: boolean; onClose: () => void; offer: Offer; size: Size }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const qc = useQueryClient();
  const cfg = usePayConfig();
  const bonusQ = useBonus(offer.slug);
  const usable = Math.min(bonusQ.data?.usable ?? 0, size.price);
  const halyk = Boolean(cfg.data?.hosted.some((h) => h.id === 'halyk'));
  const methods: { id: Method; title: string; sub: string }[] = [
    { id: 'kaspi', title: 'Kaspi Pay', sub: t('Kaspi.kz қосымшасында растайсыз') },
    ...(halyk ? [{ id: 'card' as const, title: t('Банк картасы'), sub: 'Halyk ePay · Visa, Mastercard' }] : []),
    ...(halyk && offer.installment?.length ? [{ id: 'installment' as const, title: t('Бөліп төлеу'), sub: tt('{0} айға, үстемесіз', [offer.installment.join(', ')]) }] : []),
    ...(cfg.data && !cfg.data.live && !halyk ? [{ id: 'test' as const, title: t('Банк картасы'), sub: 'Visa, Mastercard' }] : []),
  ];
  const [method, setMethod] = useState<Method>('kaspi');
  const [useBon, setUseBon] = useState(true);
  const [agree, setAgree] = useState(true);
  const [stage, setStage] = useState<Stage>({ k: 'form' });
  const key = useRef(newKey());
  const [shown, setShown] = useState(open);
  if (open !== shown) { setShown(open); if (open) setStage({ k: 'form' }); }

  const bonus = useBon ? usable : 0;
  const total = Math.max(0, size.price - bonus);
  const cur = methods.find((m) => m.id === method) ?? methods[0];

  const finish = (r: PayResult) => {
    if (r.status === 'paid') {
      qc.setQueryData(['payment', r.paymentId], r);
      void qc.invalidateQueries({ queryKey: ['packs'] });
      void qc.invalidateQueries({ queryKey: ['bonus'] });
      key.current = newKey();
      haptic.success();
      onClose();
      router.push({ pathname: '/pay/[id]', params: { id: r.paymentId } });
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
  const poll = async (id: string) => {
    setStage({ k: 'busy', text: t('Төлем тексерілуде…') });
    for (let i = 0; i < 12; i++) {
      try { const r = await paymentStatus(id); if (finish(r)) return; } catch (e) { if (e instanceof ApiError && e.code === 'payment_failed') return fail(e); }
      await sleep(i < 4 ? 1000 : 2000);
    }
    setStage({ k: 'error', text: t('Төлем әлі расталмады. «Пакеттерім»-де тексеріңіз — ақша алынса, пакет сонда пайда болады') });
  };
  const pay = async () => {
    if (!agree) { haptic.error(); return; }
    setStage({ k: 'busy', text: t('Төлем жіберілуде…') });
    try {
      const r = await startPurchase({ offerSlug: offer.slug, units: size.units, method: cur.id, idempotencyKey: key.current, useBonus: bonus > 0 });
      if (finish(r)) return;
      if (r.status === 'action_required') {
        const url = r.confirmUrl ?? '';
        if (url.startsWith('app:/pay/3ds/')) { setStage({ k: 'test3ds', paymentId: r.paymentId }); return; }
        if (url) await WebBrowser.openAuthSessionAsync(url, Linking.createURL('pay'));
        await poll(r.paymentId);
      }
    } catch (e) { fail(e); }
  };
  const test3ds = async (approve: boolean, id: string) => {
    setStage({ k: 'busy', text: t('Банк жауабы…') });
    try { const r = await testConfirm(id, approve); if (!finish(r)) await poll(id); } catch (e) { fail(e); }
  };

  return (
    <Sheet open={open} onClose={() => { if (stage.k !== 'busy') onClose(); }}>
      <View style={{ paddingHorizontal: 20, gap: 14 }} testID="buy-sheet">
        {stage.k === 'error' ? (
          <View style={{ alignItems: 'center', gap: 12 }} testID="pay-error">
            <View style={[s.errIcon, { backgroundColor: c.redSoft }]}><Text size={28} weight="bold" color="red">!</Text></View>
            <Text size={20} weight="bold" align="center" accessibilityRole="header">{t('Төлем өтпеді')}</Text>
            <Text size={14} color="ink2" align="center">{`${stage.text}. ${t('Ақша алынған жоқ.')}`}</Text>
            <Button title={t('Қайта көру')} onPress={() => void pay()} testID="pay-retry" style={{ height: 53, borderRadius: 14 }} />
            <Button title={t('Басқа тәсілмен төлеу')} variant="secondary" onPress={() => setStage({ k: 'methods' })} style={{ height: 53, borderRadius: 14 }} />
            <Text size={12} color="ink3" align="center">{t('Пакет сатып алынбады. Қайталасаңыз, жаңа төлем жасалады.')}</Text>
          </View>
        ) : stage.k === 'methods' ? (
          <View style={{ gap: 10 }} testID="pay-methods">
            <Text size={20} weight="bold" accessibilityRole="header">{t('Төлем тәсілі')}</Text>
            {methods.map((m) => (
              <Pressable key={m.id} testID={`method-${m.id}`} accessibilityRole="radio" accessibilityState={{ checked: m.id === cur.id }} onPress={() => { setMethod(m.id); setStage({ k: 'form' }); }}
                style={[s.method, { backgroundColor: c.fill }]}>
                <MethodLogo id={m.id} />
                <View style={{ flex: 1 }}><Text size={16} weight="semibold">{m.title}</Text><Text size={13} color="ink2">{m.sub}</Text></View>
                {m.id === cur.id ? <Icon name="check" size={20} color="greenInk" /> : null}
              </Pressable>
            ))}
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
              <Row k={t('Бөлек бағасы')} v={<Text size={15} color="ink3" style={{ textDecorationLine: 'line-through' }}>{money(size.old)}</Text>} />
              {size.old > size.price ? <Row k={t('Үнем')} v={<Text size={15} weight="semibold" color="greenInk">{`−${money(size.old - size.price)}`}</Text>} /> : null}
              <Row k={t('Medeo бонусы · осы мекемеде')} v={
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text size={15} weight="semibold" color={usable > 0 ? 'greenInk' : 'ink3'}>{usable > 0 ? `−${money(usable)}` : money(0)}</Text>
                  <Switch testID="pay-bonus" value={usable > 0 && useBon} disabled={usable <= 0} onValueChange={setUseBon} trackColor={{ true: c.green, false: c.track }} thumbColor="#FFFFFF" />
                </View>} />
            </View>
            <View style={[s.line, { backgroundColor: c.line }]} />
            <Row k={<Text size={15} weight="semibold">{t('Төленеді')}</Text>} v={<Text size={22} weight="bold" testID="pay-total">{money(total)}</Text>} />
            <Pressable testID="pay-method" onPress={() => setStage({ k: 'methods' })} scaleTo={0.99} style={[s.method, { backgroundColor: c.fill }]}>
              <MethodLogo id={cur.id} />
              <View style={{ flex: 1 }}><Text size={16} weight="semibold">{cur.title}</Text><Text size={13} color="ink2" numberOfLines={1}>{cur.sub}</Text></View>
              <Text size={14} weight="medium" color="ink2">{t('Өзгерту')}</Text>
            </Pressable>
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
              <Chip><Visa h={11} /></Chip>
              <Chip><Mastercard h={16} /></Chip>
              <Chip><Visa h={8} /><Text size={12} weight="bold" style={{ color: '#1A1F71' }} maxFontSizeMultiplier={1.2}>Secure</Text></Chip>
              <Chip><Mastercard h={12} /><Text size={12} weight="bold" maxFontSizeMultiplier={1.2}>ID Check</Text></Chip>
              <Chip><HalykLogo h={15} /><Text size={12} weight="bold" style={{ color: '#00896B' }} maxFontSizeMultiplier={1.2}>ePay</Text></Chip>
            </View>
            <Text size={12} color="ink3">{t('Төлемді Halyk Bank (ePay) өңдейді. Карта деректерін Medeo көрмейді және сақтамайды.')}</Text>
            <Button title={stage.k === 'busy' ? stage.text : tt('Төлеу · {0}', [money(total)])} loading={stage.k === 'busy'} disabled={!agree} onPress={() => void pay()} testID="pay-submit" style={{ height: 56, borderRadius: 20 }} />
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
function MethodLogo({ id }: { id: Method }) {
  if (id === 'kaspi') return <Image source={KASPI} style={s.mLogo} contentFit="contain" accessibilityIgnoresInvertColors />;
  return <View style={[s.mLogo, { backgroundColor: '#FFFFFF' }]}><HalykMark size={24} /></View>;
}

const s = StyleSheet.create({
  packRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  packPhoto: { width: 48, height: 48, borderRadius: 12, overflow: 'hidden' },
  line: { height: 1 },
  method: { borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 },
  mLogo: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  agree: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  logos: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  logo: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, height: 28, flexDirection: 'row', alignItems: 'center', gap: 4 },
  errIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
});
