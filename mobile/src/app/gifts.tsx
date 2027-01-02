// 20-G4 — Сыйлықтарым (Figma 99:318): «Жіберілген / Алынған» қойындылары, ақ топ — сыйлық белгісі (violetSoft 44, бұрыш 12), кімге/кімнен 15 SemiBold,
// «Тойымды · 26 қараша» 13 ink2, күй белгісі: Қабылданды (жасыл ✓), Күтілуде · N күн (сары), Мерзімі өтті, пакет қайтты (сұр ↩), Болдырылмады (сұр);
// астында ескертпе «7 күн ішінде қабылдамаса, пакет өзіңізге қайтады», төменде «Пакетті сыйлау» (Пакеттерімге апарады — сыйлау пакет бетінде).
// Күтілудегі жіберілген сыйлық басылса — «Сыйлықты қайтарып алу» парағы (ұстап тұрып растау; пакет өзіңізге оралады).
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { nameOf } from '@/catalog/model';
import { useT } from '@/i18n';
import { withFeature } from '@/lib/features';
import { dayWord, useNow } from '@/packs/time';
import { cancelGift, useGifts, type Gift } from '@/profile/api';
import { BigButton, Card, Note, Page, StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Segmented } from '@/ui/primitives/Controls';
import { Skeleton, useToast } from '@/ui/feedback/Feedback';
import { FadeSwap, Halo } from '@/ui/motion/Motion';
import { Sway } from '@/ui/motion/Sway';
import { HoldButton } from '@/ui/primitives/HoldButton';
import { Pressable } from '@/ui/primitives/Pressable';
import { Sheet } from '@/ui/layout/Sheet';
import { Icon } from '@/ui/primitives/Icon';
import { ErrorBlock } from '@/ui/feedback/States';
import { Text } from '@/ui/primitives/Text';

type Tab = 'sent' | 'got';

export default withFeature('gifts', Gifts);

function Gifts() {
  const { c } = useTheme();
  const { t } = useT();
  const q = useGifts();
  const [tab, setTab] = useState<Tab>('sent');
  const list = (q.data ?? []).filter((g) => g.dir === tab);
  const qc = useQueryClient();
  const toast = useToast();
  const [menu, setMenu] = useState<Gift | null>(null);
  const [busy, setBusy] = useState(false);
  const drop = async (g: Gift) => {
    setBusy(true);
    try {
      await cancelGift(g.code);
      await Promise.all([qc.invalidateQueries({ queryKey: ['gifts'] }), qc.invalidateQueries({ queryKey: ['packs'] })]);
      toast(t('Сыйлық қайтарылды, пакет өзіңізде')); setMenu(null);
    } catch { toast(t('Сақталмады. Қайталап көріңіз'), 'error'); } finally { setBusy(false); }
  };
  return (
    <Page title={t('Сыйлықтарым')} gap={10} testID="gifts-page" bottom={<BigButton title={t('Пакетті сыйлау')} onPress={() => router.navigate('/packs')} />}>
      <Segmented<Tab> value={tab} onChange={setTab} items={[{ key: 'sent', label: t('Жіберілген') }, { key: 'got', label: t('Алынған') }]} />
      <FadeSwap k={tab} style={{ gap: 10 }}>
      {q.isLoading && !q.data ? <Skeleton height={300} radius={16} />
        : q.isError && !q.data ? <ErrorBlock onRetry={() => void q.refetch()} />
          : list.length ? (
            <Card style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
              {list.map((g, i) => <Row key={g.id} g={g} last={i === list.length - 1} onPress={g.dir === 'sent' && g.status === 'sent' ? () => setMenu(g) : undefined} />)}
            </Card>
          ) : (
            <View style={{ alignItems: 'center', gap: 8, paddingVertical: 48 }}>
              <Halo size={72} radius={16} color={c.violetSoft} style={{ marginBottom: 4 }}><Sway style={[s.pic, { width: 72, height: 72, borderRadius: 16, backgroundColor: c.violetSoft }]}><Icon name="gGift" size={34} color="violetInk" /></Sway></Halo>
              <Text size={17} weight="bold">{tab === 'sent' ? t('Әзірге сыйлық жібермедіңіз') : t('Әзірге сыйлық алмадыңыз')}</Text>
            </View>
          )}
      </FadeSwap>
      <Note icon="gInfo" bg="bg">{t('Сыйлықты алушы 7 күн ішінде қабылдамаса, пакет өзіңізге қайтады.')}</Note>
      <Sheet open={Boolean(menu)} onClose={() => { if (!busy) setMenu(null); }}>
        {menu ? (
          <View style={{ gap: 12 }} testID="gift-menu">
            <Text size={22} weight="bold">{t('Сыйлықты қайтарып алу')}</Text>
            <Text size={15} color="ink2">{t('Сілтеме жарамсыз болады, пакет Пакеттерімге оралады.')}</Text>
            <HoldButton title={t('Ұстап тұрып қайтару')} confirmedTitle={t('Қайтарылуда…')} busy={busy} onConfirm={() => void drop(menu)} testID="gift-cancel" />
            <Button title={t('Бас тарту')} variant="secondary" onPress={() => setMenu(null)} />
          </View>
        ) : null}
      </Sheet>
    </Page>
  );
}

function Row({ g, last, onPress }: { g: Gift; last: boolean; onPress?: () => void }) {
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
    <Pressable disabled={!onPress} onPress={onPress} scaleTo={0.99} testID={onPress ? `gift-row-${g.code}` : undefined} accessibilityHint={onPress ? t('Сыйлықты қайтарып алу') : undefined}
      style={[s.row, last ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
      <View style={[s.pic, { backgroundColor: c.violetSoft }]}><Icon name="gGift" size={22} color="violetInk" /></View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text size={15} weight="semibold" numberOfLines={1}>{who}</Text>
        <Text size={13} color="ink2" numberOfLines={1}>{`${nameOf(g, lang)} · ${dayWord(g.createdAt, lang, t)}`}</Text>
        {tag}
      </View>
      {onPress ? <Icon name="chev" size={16} color="chev" /> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  pic: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
