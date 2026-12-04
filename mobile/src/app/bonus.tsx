// 17-C — Medeo бонусы (Figma 94:176): ақ баланс карточкасы (теңге суреті 120, «Қолжетімді» 14 Medium ink2, сома 44 ExtraBold,
// сары белгі «Ең жақын мерзімі: 28.02»); «Бонустар» тізімі — мекеме, белгі «28.02 дейін · тек Coffee Lab» (жақыны — сары, қалғаны — жасыл),
// оң жақта сома 16 Bold; жұмсалғаны — сұр «· толық жұмсалды»; «Бонус қалай түседі» ережесі (fill фон).
// 17-E2 — бос: сурет + «Әзірге бонус жоқ» (бос бет — жақсы белгі).
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { money, useT } from '@/i18n';
import { ddmm, useNow } from '@/packs/time';
import { useBonus, type BonusItem } from '@/profile/api';
import { Card, Page, StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Skeleton } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { ErrorBlock } from '@/ui/States';
import { Text } from '@/ui/Text';
import { RollNumber } from '@/ui/RollNumber';
import { fonts } from '@/theme/tokens';

const COIN = require('../../assets/tiles/b_coins.webp');
const SOON_MS = 14 * 86_400_000;

export default function BonusScreen() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const q = useBonus();
  const d = q.data;
  const now = useNow();
  const items = (d?.items ?? []).filter((x) => !x.expired || x.left === 0).slice(0, 30);
  return (
    <Page title={t('Medeo бонусы')} gap={8} testID="bonus-page">
      {q.isLoading && !d ? <><Skeleton height={294} radius={16} /><Skeleton height={200} radius={16} /></>
        : q.isError && !d ? <ErrorBlock onRetry={() => void q.refetch()} />
          : d ? (
            <>
              <Card style={{ paddingTop: 22, paddingBottom: 20, paddingHorizontal: 16, gap: 12, alignItems: 'center' }}>
                <Image source={COIN} style={{ width: 120, height: 120 }} contentFit="contain" />
                <Text size={14} weight="medium" color="ink2">{t('Қолжетімді')}</Text>
                <RollNumber money from0 value={d.balance} testID="bonus-balance" textStyle={{ fontFamily: fonts.bold, fontSize: 44, color: c.ink }} />
                {d.nextExpiry && d.balance > 0 ? <StatusTag tone="yellow" icon="gClock" text={tt('Ең жақын мерзімі: {0}', [ddmm(new Date(d.nextExpiry))])} />
                  : d.balance === 0 ? <Text size={14} color="ink2" style={{ textAlign: 'center' }}>{t('Әзірге бонус жоқ. Бұл жақсы белгі — бірліктеріңіз күймей жатыр.')}</Text> : null}
              </Card>
              {items.length ? (
                <Card style={{ padding: 16 }}>
                  <Text size={17} weight="bold">{t('Бонустар')}</Text>
                  {items.map((x, i) => <Row key={x.id} x={x} last={i === items.length - 1} soon={new Date(x.expiresAt).getTime() - now < SOON_MS} />)}
                </Card>
              ) : null}
              <View style={[s.rule, { backgroundColor: c.fill }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Icon name="gInfo" size={18} color="ink" />
                  <Text size={15} weight="bold">{t('Бонус қалай түседі')}</Text>
                </View>
                <Text size={13} color="ink2" lineHeight={19}>{t('Пакет мерзімі өтіп, бірліктер пайдаланылмай қалса, ақшаңыз күймейді: күту кезеңі (3 күн) біткен соң қалған бірліктің құны осында бонус болып түседі. Бонус сол мекемеде 3 ай жарамды, келесі сатып алуда бағадан шегеріледі.')}</Text>
              </View>
            </>
          ) : null}
    </Page>
  );
}

function Row({ x, last, soon }: { x: BonusItem; last: boolean; soon: boolean }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const done = x.left === 0;
  const where = x.onlyAt ? tt('тек {0}', [x.onlyAt]) : t('кез келген мекемеде');
  return (
    <View style={[s.row, last ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
      <View style={[s.pic, { backgroundColor: c.fill }]}><Icon name="gSpark" size={20} color="amber" /></View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text size={15} weight="semibold" color={done ? 'ink3' : 'ink'} numberOfLines={1}>{done ? `${x.venue ?? x.onlyAt ?? 'Medeo'} · ${t('толық жұмсалды')}` : (x.venue ?? x.onlyAt ?? 'Medeo')}</Text>
        {!done ? <StatusTag tone={soon ? 'yellow' : 'green'} icon="gClock" text={`${tt('{0} дейін', [ddmm(new Date(x.expiresAt))])} · ${where}`} /> : null}
      </View>
      <Text size={16} weight="bold" color={done ? 'ink3' : 'ink'}>{money(x.left)}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  pic: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rule: { borderRadius: 16, padding: 14, gap: 8 },
});
