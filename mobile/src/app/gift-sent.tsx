// Duet 2 · 18 «Сыйлық дайын» (Figma 883:16728, түнгі 883:16950): жасыл белгі (56), «Сыйлық дайын» (H1), «Әсем хабарлама алады. Сілтемені өзіңіз де жібере аласыз.»,
// көк сыйлық карточкасы «Әсемге · сізден», «Мәртебе · 21.12 дейін» — үш қадам: Жіберілді → Ашылды → Қабылданды (сервер: opened_at, status),
// бөлісу қатары: WhatsApp · Telegram · SMS · Көшіру · Тағы; төменде «Дайын» және «Сыйлықтарым».
// Бірнеше адамға — мәртебенің орнында әр сілтеме жеке жолда («Көшіру»).
import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking, Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, API_BASE } from '@/api';
import { useCatalog, useCatalogModel } from '@/catalog/api';
import { photoBg } from '@/catalog/OfferCard';
import { nameOf, unitWord } from '@/catalog/model';
import { useT } from '@/i18n';
import { withFeature } from '@/lib/features';
import { dativeKk } from '@/lib/kk';
import { ddmm } from '@/packs/time';
import { BigButton } from '@/profile/ui';
import { GiftCard, type GiftInfo } from '@/purchase/GiftCard';
import { useTheme } from '@/theme/ThemeProvider';
import { Confetti } from '@/ui/motion/Confetti';
import { useToast } from '@/ui/feedback/Feedback';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';

/** Сыйлық беті: суреті мен атауы көрінеді, «Сыйлықты ашу» қосымшаны ашады (backend routes/share.ts) */
export const giftLink = (code: string) => `${API_BASE}/gift/${code}`;

export default withFeature('gifts', GiftSent);

function GiftSent() {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const toast = useToast();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { codes = '', title = '' } = useLocalSearchParams<{ codes?: string; title?: string; to?: string }>();
  const list = codes.split(',').filter(Boolean);
  const many = list.length > 1;
  const q = useQuery({ queryKey: ['gift', list[0]], enabled: Boolean(list[0]), retry: false,
    queryFn: () => api.get<{ gift: GiftInfo }>(`/v1/gifts/${encodeURIComponent(list[0])}`).then((r) => r.gift),
    refetchInterval: (qq) => (qq.state.data?.status === 'sent' ? 20_000 : false) });
  const g = q.data;
  const { model } = useCatalogModel();
  const cat = useCatalog();
  const vm = g ? model?.offers.find((o) => o.slug === g.offerSlug) : undefined;
  const raw = g ? cat.data?.offers.find((o) => o.slug === g.offerSlug) : undefined;

  const who = !many && g?.toName ? g.toName.split(' ')[0] : null;
  const dat = who && lang === 'kk' ? dativeKk(who) : null; // барыс септігі тек қазақшада
  const text = many ? tt('{0} сілтеме дайын. Әрқайсысын бөлек адамға жіберіңіз.', [list.length])
    : who ? tt('{0} хабарлама алады. Сілтемені өзіңіз де жібере аласыз.', [who])
    : t('Сілтемені алушыға жіберіңіз — ол ашып, қабылдайды.');
  const top = many ? tt('{0} адамға · сізден', [list.length]) : who ? (dat ? tt('{0} · сізден', [dat]) : tt('{0} үшін · сізден', [who])) : t('Сілтеме арқылы · сізден');
  const name = vm?.name ?? nameOf({ title: g?.title ?? title, titleRu: g?.titleRu, titleEn: g?.titleEn }, lang);
  const cardTitle = g ? `${name} · ${g.units} ${raw ? unitWord(raw.unitName, g.units, lang) : ''}`.trim() : title;
  const sub = g ? `${g.venue} · ${tt('{0} күн', [g.validDays])}` : '';

  const msg = `${t('Сізге Medeo-да сыйлық бар!')} ${list.map(giftLink).join('\n')}`;
  const copy = (code: string) => { void Clipboard.setStringAsync(giftLink(code)); toast(t('Сілтеме көшірілді')); };
  const open = (url: string) => void Linking.openURL(url).catch(() => void Share.share({ message: msg }).catch(() => undefined));
  const share = [
    { key: 'wa', label: 'WhatsApp', mark: 'W', run: () => open(`https://wa.me/?text=${encodeURIComponent(msg)}`) },
    { key: 'tg', label: 'Telegram', mark: 'T', run: () => open(`https://t.me/share/url?url=${encodeURIComponent(list.map(giftLink).join('\n'))}&text=${encodeURIComponent(t('Сізге Medeo-да сыйлық бар!'))}`) },
    { key: 'sms', label: 'SMS', mark: 'S', run: () => open(`sms:${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(msg)}`) },
    { key: 'copy', label: t('Көшіру'), icon: 'copy' as const, run: () => { void Clipboard.setStringAsync(list.map(giftLink).join('\n')); toast(t('Сілтеме көшірілді')); } },
    { key: 'more', label: t('Тағы'), icon: 'more' as const, run: () => void Share.share({ message: msg }).catch(() => undefined) },
  ];
  const opened = Boolean(g && (g.openedAt || g.status === 'accepted'));
  const steps = [
    { label: t('Жіберілді'), done: true },
    { label: t('Ашылды'), done: opened },
    { label: t('Қабылданды'), done: g?.status === 'accepted' },
  ];
  const back = g && (g.status === 'returned' || g.status === 'cancelled');

  return (
    <View style={{ flex: 1, backgroundColor: c.dBg }} testID="gift-sent">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: ins.top + z(18), paddingHorizontal: z(16), gap: z(16), paddingBottom: z(24) }}>
        <View style={{ alignItems: 'center', gap: z(6) }}>
          <View style={{ width: z(56), height: z(56), borderRadius: z(28), backgroundColor: c.successSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name="gCheck" size={z(18)} color="success" /></View>
          <Text type="h1" align="center">{t('Сыйлық дайын')}</Text>
          <Text type="body" color="ink2" align="center" testID="gift-sent-text">{text}</Text>
        </View>
        <GiftCard testID="gift-sent-card" top={top} title={cardTitle} sub={sub} photo={g?.photo ?? vm?.photo ?? null} photoBg={vm ? photoBg[vm.kind] : 'surface2'} message={g?.message ?? null} />
        {many ? (
          <View style={{ backgroundColor: c.dSurface, borderRadius: z(24), paddingHorizontal: z(16) }}>
            {list.map((code, i) => (
              <View key={code} style={[s.row, { paddingVertical: z(12), gap: z(10) }, i < list.length - 1 ? { borderBottomWidth: 1, borderBottomColor: c.line } : null]}>
                <Text type="body" style={{ flex: 1 }} numberOfLines={1}>{`${t('Сыйлық сілтемесі')} · ${i + 1}`}</Text>
                <Pressable testID={`gift-copy-${i}`} onPress={() => copy(code)} accessibilityRole="button"
                  style={[s.row, { gap: z(6), backgroundColor: c.surface2, borderRadius: 999, paddingHorizontal: z(12), paddingVertical: z(6) }]}>
                  <Icon name="copy" size={z(15)} />
                  <Text type="caption">{t('Көшіру')}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : (
          <View style={{ backgroundColor: c.dSurface, borderRadius: z(24), paddingHorizontal: z(16), paddingVertical: z(14), gap: z(12) }} testID="gift-status">
            <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
              <Text type="bodyStrong">{t('Мәртебе')}</Text>
              {g ? <Text type="caption" color={back ? 'warning' : 'ink2'}>{back ? t('Сізге қайтты') : g.status === 'accepted' ? t('Қабылданды') : tt('{0} дейін', [ddmm(new Date(g.expiresAt))])}</Text> : null}
            </View>
            <View style={[s.row, { gap: z(6), alignItems: 'flex-start' }]}>
              {steps.map((x, i) => (
                <View key={i} style={{ flex: 1, gap: z(6) }} testID={`gift-step-${i}${x.done ? '-done' : ''}`}>
                  <View style={{ height: z(4), borderRadius: z(2), backgroundColor: x.done ? c.success : c.off }} />
                  <Text type="caption" color={x.done ? 'success' : 'ink3'} numberOfLines={1}>{x.label}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
        <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
          {share.map((x) => (
            <Pressable key={x.key} testID={`gift-share-${x.key}`} onPress={x.run} accessibilityRole="button" accessibilityLabel={x.label} style={{ alignItems: 'center', gap: z(6) }}>
              <View style={{ width: z(52), height: z(52), borderRadius: z(26), backgroundColor: c.dSurface, alignItems: 'center', justifyContent: 'center' }}>
                {'icon' in x && x.icon ? <Icon name={x.icon} size={z(20)} /> : <Text type="h3">{'mark' in x ? x.mark : ''}</Text>}
              </View>
              <Text type="caption" color="ink2">{x.label}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
      <View style={{ paddingTop: z(12), paddingHorizontal: z(16), paddingBottom: Math.max(ins.bottom, z(34)), gap: z(10), backgroundColor: c.sheet, borderTopWidth: 1, borderTopColor: c.line }}>
        <BigButton testID="gift-done" title={t('Дайын')} onPress={() => router.navigate('/')} />
        <Pressable testID="gift-close" onPress={() => router.navigate('/gifts')} accessibilityRole="button" style={{ height: z(52), borderRadius: 999, alignItems: 'center', justifyContent: 'center' }}>
          <Text type="button">{t('Сыйлықтарым')}</Text>
        </Pressable>
      </View>
      <Confetti />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
