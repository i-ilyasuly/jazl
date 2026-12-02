// 19-C — Хабарландыру баптаулары (Figma 98:193): ақ топ, 4 ауыстырғыш — Мерзім ескертулері, Бағалау сұраулары, Жаңа ұсыныстар, Акциялар;
// әр жолда белгіше-тақта 32 (soft фон), атауы 15 SemiBold, түсініктеме 12 ink2. Астында: төлем, тапсырыс және чек хабарламалары міндетті.
// Мәні серверде (users.notify, PATCH /v1/me) — бот пен push хабарламалары осыған қарайды.
import { StyleSheet, View } from 'react-native';

import { useAuth, type Notify } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { askPush } from '@/lib/push';
import { Card, Note, Page } from '@/profile/ui';
import { Toggle } from '@/profile/Toggle';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { Text } from '@/ui/Text';

const ROWS: { k: keyof Notify; icon: IconName; bg: ColorName; fg: ColorName; title: string; sub: string }[] = [
  { k: 'expiry', icon: 'gClock', bg: 'yellowSoft', fg: 'yellowInk', title: 'Мерзім ескертулері', sub: 'Пакет бітер алдында хабарлау' },
  { k: 'rating', icon: 'gStar', bg: 'violetSoft', fg: 'violetInk', title: 'Бағалау сұраулары', sub: 'Пайдаланғаннан кейін' },
  { k: 'offers', icon: 'gTag', bg: 'greenSoft', fg: 'greenInk', title: 'Жаңа ұсыныстар', sub: 'Таңдаулы мекемелерден' },
  { k: 'promo', icon: 'gGift', bg: 'orangeSoft', fg: 'orangeInk', title: 'Акциялар', sub: 'Арнайы ұсыныстар мен жеңілдіктер' },
];
const DEF: Notify = { expiry: true, rating: true, offers: true, promo: false };

export default function NotifySettings() {
  const { c } = useTheme();
  const { t } = useT();
  const toast = useToast();
  const { user, updateMe } = useAuth();
  const v = { ...DEF, ...(user?.notify ?? {}) };
  const set = (k: keyof Notify, on: boolean) => { if (on) void askPush(); void updateMe({ notify: { [k]: on } }).catch(() => toast(t('Сақталмады. Қайталап көріңіз'), 'error')); };
  return (
    <Page title={t('Баптаулар')} testID="notify-settings">
      <Card style={{ paddingHorizontal: 16 }}>
        {ROWS.map((x, i) => (
          <View key={x.k} style={[s.row, i < ROWS.length - 1 ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line } : null]}>
            <View style={[s.tile, { backgroundColor: c[x.bg] }]}><Icon name={x.icon} size={18} color={x.fg} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={15} weight="semibold">{t(x.title)}</Text>
              <Text size={12} color="ink2">{t(x.sub)}</Text>
            </View>
            <Toggle testID={`notify-${x.k}`} label={t(x.title)} value={v[x.k]} onChange={(on) => set(x.k, on)} />
          </View>
        ))}
      </Card>
      <Note icon="bell" bg="bg">{t('Төлем, тапсырыс және чек туралы хабарламалар әрқашан келеді — оларды өшіруге болмайды.')}</Note>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  tile: { width: 32, height: 32, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
