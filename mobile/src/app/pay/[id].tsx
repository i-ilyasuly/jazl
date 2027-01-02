// Төлем нәтижесі: уақытша қатеде құламау, шығу батырмасы, кэш жаңарту, сыйлық (/gift-sent) және ұзарту күйлері (#19).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useCatalogModel } from '@/catalog/api';
import { money, useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { askPush } from '@/lib/push';
import { dayTo } from '@/packs/time';
import { paymentStatus, payError, type PayResult } from '@/purchase/api';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Confetti } from '@/ui/motion/Confetti';
import { Flower } from '@/ui/motion/Flower';
import { ShimmerText, StaggerTitle } from '@/ui/motion/Motion';
import { Text } from '@/ui/primitives/Text';

const isTerminalError = (e: unknown): e is ApiError =>
  e instanceof ApiError && (e.code === 'payment_failed' || e.status === 404 || e.status === 401);

export default function PayResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const { status, requireAuth } = useAuth();
  const ins = useSafeAreaInsets();
  const qc = useQueryClient();
  const { model } = useCatalogModel();
  const q = useQuery<PayResult, Error>({
    queryKey: ['payment', id],
    queryFn: () => paymentStatus(id),
    enabled: status === 'signedIn' && Boolean(id),
    refetchInterval: (query) => {
      if (query.state.data?.status === 'paid') return false;
      if (isTerminalError(query.state.error)) return false;
      return query.state.error ? 3000 : 1500;
    },
    retry: false,
  });
  const r = q.data;
  const paid = r?.status === 'paid' ? r : null;
  const isPaid = Boolean(paid);
  const terminal = isTerminalError(q.error) ? q.error : null;
  const transient = Boolean(q.error && !terminal);
  const [waited, setWaited] = useState(false);
  const handled = useRef(false);

  useEffect(() => {
    if (isPaid || terminal) return;
    const tm = setTimeout(() => setWaited(true), 600);
    return () => clearTimeout(tm);
  }, [isPaid, terminal]);

  useEffect(() => {
    if (!paid || handled.current) return;
    handled.current = true;
    for (const k of ['packs', 'bonus', 'bonus-full', 'gifts', 'purchases', 'cards', 'pack-events', 'catalog', 'savings']) {
      void qc.invalidateQueries({ queryKey: [k] });
    }
    const pushTm = setTimeout(() => void askPush(), 1200);
    // Сыйлық төлемі → /gift-sent бетіне (пакет статус 'gifted' болғандықтан /pack/[id]-те табылмайды)
    const codes = paid.gifts?.length ? paid.gifts.map((x) => x.code) : paid.gift ? [paid.gift.code] : [];
    if (codes.length) {
      const offer = paid.pack ? model?.offers.find((o) => o.slug === paid.pack!.offerSlug) : undefined;
      router.replace({ pathname: '/gift-sent', params: { codes: codes.join(','), title: offer?.name ?? t('Сыйлық'), to: 'link' } });
    }
    return () => clearTimeout(pushTm);
  }, [paid, qc, model, t]);

  const offer = paid?.pack ? model?.offers.find((o) => o.slug === paid.pack!.offerSlug) : undefined;

  if (status !== 'signedIn') {
    return (
      <View style={[s.wrap, { backgroundColor: c.bg, paddingTop: ins.top + 80 }]} testID="pay-guest">
        <Text size={24} weight="bold" align="center">{t('Көру үшін кіріңіз')}</Text>
        <Button title={t('Кіру')} onPress={() => requireAuth(`/pay/${encodeURIComponent(id ?? '')}`)} style={{ marginTop: 12 }} />
      </View>
    );
  }
  if (terminal) {
    const reason = (terminal.data as { reason?: string } | undefined)?.reason;
    return (
      <View style={[s.wrap, { backgroundColor: c.bg, paddingTop: ins.top + 80 }]} testID="pay-failed">
        <Flower scene="fail" size={168} style={s.flower} />
        <Text size={28} weight="bold" align="center">{t('Төлем өтпеді')}</Text>
        <Text size={15} color="ink2" align="center">{`${t(payError(terminal.code, reason))}. ${t('Ақша алынған жоқ.')}`}</Text>
        <Button title={t('Артқа')} onPress={() => goBack()} style={{ marginTop: 12 }} />
      </View>
    );
  }
  if (!paid) {
    return (
      <View style={[s.wrap, { backgroundColor: c.bg, paddingTop: ins.top + 80, paddingBottom: ins.bottom + 24 }]} testID="pay-pending">
        <Flower scene="wait" size={168} style={s.flower} />
        <ShimmerText size={20} weight="semibold" align="center" text={t('Төлем тексерілуде…')} />
        <Text size={15} color="ink2" align="center">
          {transient ? t('Байланыс үзілді — қайта тексеріп жатырмыз.') : t('Банктен жауап күтудеміз. Бетті жаппасаңыз болады.')}
        </Text>
        {transient ? <Button title={t('Қайта тексеру')} variant="secondary" onPress={() => void q.refetch()} testID="pay-retry" /> : null}
        <Button title={t('Басты бетке')} variant="ghost" onPress={() => router.replace('/')} testID="pay-leave" />
      </View>
    );
  }

  const receipt = async () => {
    if (!paid.receipt) return;
    router.push({ pathname: '/receipt/[no]', params: { no: paid.receipt.no } });
  };

  if (paid.kind === 'extend') {
    const extPrice = paid.extend?.price ?? paid.receipt?.total ?? 0;
    const extDays = paid.extend?.days ?? 0;
    const until = paid.pack ? new Date(paid.pack.validUntil) : null;
    return (
      <View style={[s.wrap, { backgroundColor: c.dBg, paddingTop: ins.top + 80, paddingBottom: ins.bottom + 24 }]} testID="pay-extend-success">
        <Flower scene={waited ? 'packAfterWait' : 'pack'} size={168} style={s.flower} />
        <StaggerTitle size={30} weight="bold" delay={260} text={t('Мерзімі ұзартылды')} />
        {extDays > 0 ? <Text size={15} color="ink2" align="center" style={{ marginTop: -8 }}>{tt('+{0} күн қосылды', [extDays])}</Text> : null}
        <View style={[s.card, { backgroundColor: c.dSurface }]}>
          <Row k={t('Төленді')} v={money(extPrice)} />
          {until ? <Row k={t('Жарамды')} v={tt('{0} дейін', [dayTo(until, lang)])} /> : null}
          {paid.receipt ? <Row k={t('Чек')} v={paid.receipt.no} /> : null}
        </View>
        {paid.pack ? <Button title={t('Пакетке өту')} onPress={() => router.replace({ pathname: '/pack/[id]', params: { id: paid.pack!.id } })} testID="pay-to-pack" /> : <Button title={t('Басты бетке')} onPress={() => router.replace('/')} />}
        {paid.receipt ? <Button title={t('Чекті жүктеу')} variant="secondary" onPress={() => void receipt()} testID="pay-receipt" /> : null}
        <Confetti />
      </View>
    );
  }

  const pk = paid.pack;
  const units = pk?.unitsTotal ?? 0;
  const until = pk ? new Date(pk.validUntil) : null;
  const untilText = until ? tt('{0} дейін', [dayTo(until, lang)]) : '';
  const name = offer && units ? `${offer.name} · ${units} ${offer.qty.replace(/^\d+ /, '')}` : t('Пакет');
  const boughtUnits = Math.max(0, units - (paid.carried ?? paid.receipt?.item?.carried ?? 0));
  const saved = paid.receipt?.item?.saving != null
    ? Math.max(0, Math.round(paid.receipt.item.saving))
    : offer && pk && boughtUnits > 0
      ? Math.max(0, Math.round((offer.oldPrice / offer.units) * boughtUnits) - pk.pricePaid)
      : 0;

  return (
    <View style={[s.wrap, { backgroundColor: c.dBg, paddingTop: ins.top + 80, paddingBottom: ins.bottom + 24 }]} testID="pay-success">
      <Flower scene={waited ? 'packAfterWait' : 'pack'} size={168} style={s.flower} />
      <StaggerTitle size={30} weight="bold" delay={260} text={t('Пакет сіздікі!')} />
      <Text size={15} color="ink2" align="center" style={{ marginTop: -8 }}>{tt('{0} «Пакеттерім» бөліміне қосылды', [name])}</Text>
      <View style={[s.card, { backgroundColor: c.dSurface }]}>
        {pk ? <Row k={t('Төленді')} v={money(pk.pricePaid)} /> : null}
        {saved > 0 ? <Row k={t('Үнем')} v={money(saved)} /> : null}
        {untilText ? <Row k={t('Жарамды')} v={untilText} /> : null}
        {paid.receipt ? <Row k={t('Чек')} v={paid.receipt.no} /> : null}
      </View>
      {pk ? <Button title={t('Пакетке өту')} onPress={() => router.replace({ pathname: '/pack/[id]', params: { id: pk.id } })} testID="pay-to-pack" /> : <Button title={t('Пакеттерім')} onPress={() => router.replace('/packs')} />}
      {paid.receipt ? <Button title={t('Чекті жүктеу')} variant="secondary" onPress={() => void receipt()} testID="pay-receipt" /> : null}
      <Confetti />
    </View>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text size={14} color="ink2">{k}</Text>
      <Text size={14} weight="semibold">{v}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 24, gap: 16 },
  flower: { marginBottom: 8 },
  card: { borderRadius: 12, padding: 16, gap: 10 },
});
