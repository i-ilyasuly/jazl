// 20-G4 — Сыйлықтарым (Figma 99:318): «Жіберілген / Алынған» қойындылары, ақ топ — сыйлық белгісі (violetSoft 44, бұрыш 12), кімге/кімнен 15 SemiBold,
// «Тойымды · 26 қараша» 13 ink2, күй белгісі: Қабылданды (жасыл ✓), Күтілуде · N күн (сары), Мерзімі өтті, пакет қайтты (сұр ↩), Болдырылмады (сұр);
// астында ескертпе «7 күн ішінде қабылдамаса, пакет өзіңізге қайтады», төменде «Пакетті сыйлау» (Пакеттерімге апарады — сыйлау пакет бетінде).
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { dayWord, useNow } from '@/packs/time';
import { useGifts, type Gift } from '@/profile/api';
import { BigButton, Card, Note, Page, StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Segmented } from '@/ui/Controls';
import { Skeleton } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { ErrorBlock } from '@/ui/States';
import { Text } from '@/ui/Text';

type Tab = 'sent' | 'got';

export default function Gifts() {
  const { c } = useTheme();
  const { t } = useT();
  const q = useGifts();
  const [tab, setTab] = useState<Tab>('sent');
  const list = (q.data ?? []).filter((g) => g.dir === tab);
  return (
    <Page title={t('Сыйлықтарым')} gap={10} testID="gifts-page" bottom={<BigButton title={t('Пакетті сыйлау')} onPress={() => router.navigate('/packs')} />}>
      <Segmented<Tab> value={tab} onChange={setTab} items={[{ key: 'sent', label: t('Жіберілген') }, { key: 'got', label: t('Алынған') }]} />
      {q.isLoading && !q.data ? <Skeleton height={300} radius={16} />
        : q.isError && !q.data ? <ErrorBlock onRetry={() => void q.refetch()} />
          : list.length ? (
            <Card style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
              {list.map((g, i) => <Row key={g.id} g={g} last={i === list.length - 1} />)}
            </Card>
          ) : (
            <View style={{ alignItems: 'center', gap: 8, paddingVertical: 48 }}>
              <View style={[s.pic, { width: 72, height: 72, borderRadius: 20, backgroundColor: c.violetSoft }]}><Icon name="gGift" size={34} color="violetInk" /></View>
              <Text size={17} weight="bold">{tab === 'sent' ? t('Әзірге сыйлық жібермедіңіз') : t('Әзірге сыйлық алмадыңыз')}</Text>
            </View>
          )}
      <Note icon="gInfo" bg="bg">{t('Сыйлықты алушы 7 күн ішінде қабылдамаса, пакет өзіңізге қайтады.')}</Note>
    </Page>
  );
}

function Row({ g, last }: { g: Gift; last: boolean }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const now = useNow();
  const days = Math.max(0, Math.ceil((Date.parse(g.expiresAt) - now) / 86_400_000));
  const who = g.dir === 'sent' ? (g.message?.split('\n')[0]?.slice(0, 30) || t('Сыйлық')) : (g.from ?? t('Аноним'));
  const tag = g.status === 'accepted' ? <StatusTag tone="green" icon="checkBold" text={t('Қабылданды')} />
    : g.status === 'sent' ? <StatusTag tone="yellow" icon="gClock" text={`${t('Күтілуде')} · ${tt('{0} күн', [days])}`} />
      : g.status === 'returned' ? <StatusTag tone="grey" icon="gReturn" text={t('Мерзімі өтті, пакет қайтты')} />
        : <StatusTag tone="grey" text={t('Болдырылмады')} />;
  return (
    <View style={[s.row, last ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
      <View style={[s.pic, { backgroundColor: c.violetSoft }]}><Icon name="gGift" size={22} color="violetInk" /></View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text size={15} weight="semibold" numberOfLines={1}>{who}</Text>
        <Text size={13} color="ink2" numberOfLines={1}>{`${g.title.split(' · ')[0]} · ${dayWord(g.createdAt, lang, t)}`}</Text>
        {tag}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  pic: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
