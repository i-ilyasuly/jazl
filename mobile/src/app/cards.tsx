// P2 — Төлем тәсілдері (Figma 23, 107:59): ақ топ — Kaspi Pay (қызыл белгі 44×32) және сақталған карталар (VISA белгісі, «•• 4417»,
// бірінші карта — «Әдепкі», ⋯ → «Картаны жою»); «Карта қосу» (жиекті, бұрыш 16); Halyk ePay талабы — «Medeo карта деректерін көрмейді» + логотиптер.
// Карта Medeo-ға енгізілмейді: ол төлем кезінде банк бетінде «Картаны келесі төлемдер үшін сақтау» арқылы қосылады.
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { removeCard } from '@/profile/api';
import { Card, Note, Page, StatusTag } from '@/profile/ui';
import { useCards, type SavedCard } from '@/purchase/api';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { HoldButton } from '@/ui/HoldButton';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';

function Brand({ label, bg }: { label: string; bg: ColorName }) {
  const { c } = useTheme();
  return <View style={[s.brand, { backgroundColor: c[bg] }]}><Text size={11} weight="bold" color="onAccent">{label}</Text></View>;
}
const brandOf = (b: string): [string, ColorName] => (/master/i.test(b) ? ['MC', 'orangeInk'] : /visa/i.test(b) ? ['VISA', 'visa'] : [b.slice(0, 4).toUpperCase(), 'ink2']);

export default function Cards() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const toast = useToast();
  const qc = useQueryClient();
  const cards = useCards();
  const [menu, setMenu] = useState<SavedCard | null>(null);
  const [add, setAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = cards.data ?? [];

  const drop = async (card: SavedCard) => {
    setBusy(true);
    try { await removeCard(card.id); await qc.invalidateQueries({ queryKey: ['cards'] }); toast(t('Карта жойылды')); setMenu(null); }
    catch { toast(t('Жойылмады. Қайталап көріңіз'), 'error'); }
    finally { setBusy(false); }
  };

  const chip = (label: string, bg: string, fg: string) => <View key={label} style={[s.chip, { backgroundColor: bg }]}><Text size={11} weight="bold" style={{ color: fg }}>{label}</Text></View>;

  return (
    <Page title={t('Төлем тәсілдері')} gap={8} testID="cards-page">
      <Card style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        <View style={[s.row, list.length ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line } : null]}>
          <Brand label="Kaspi" bg="danger" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text size={15} weight="semibold">Kaspi Pay</Text>
            <Text size={13} color="ink2">{t('Kaspi қосымшасында растайсыз')}</Text>
          </View>
        </View>
        {list.map((x, i) => {
          const [label, bg] = brandOf(x.brand);
          return (
            <View key={x.id} testID={`card-${x.id}`} style={[s.row, i < list.length - 1 ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line } : null]}>
              <Brand label={label} bg={bg} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text size={15} weight="semibold">{`${x.brand} •• ${x.last4}`}</Text>
                  {i === 0 ? <StatusTag tone="green" text={t('Әдепкі')} /> : null}
                </View>
                {x.exp ? <Text size={13} color="ink2">{tt('Мерзімі {0}', [x.exp])}</Text> : null}
              </View>
              <Pressable testID={`card-more-${x.id}`} hitSlop={12} onPress={() => setMenu(x)} accessibilityLabel={t('Тағы')}><Icon name="more" size={20} color="ink3" /></Pressable>
            </View>
          );
        })}
      </Card>
      <Pressable testID="card-add" onPress={() => setAdd(true)} style={[s.add, { backgroundColor: c.surface, borderColor: c.line }]} accessibilityRole="button">
        <Icon name="plus" size={18} />
        <Text size={15} weight="semibold">{t('Карта қосу')}</Text>
      </Pressable>
      <Card style={{ padding: 14, gap: 10 }}>
        <Note>{t('Карта деректері төлем провайдеріне (Halyk ePay) қауіпсіз жіберіледі. Medeo карта деректерін көрмейді.')}</Note>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingLeft: 26 }}>
          {chip('VISA', c.visa, c.onAccent)}{chip('Mastercard', c.orangeInk, c.onAccent)}{chip('Visa Secure', c.bg, c.ink2)}{chip('ID Check', c.bg, c.ink2)}{chip('Halyk ePay', c.greenInk, c.onAccent)}
        </View>
      </Card>

      <Sheet open={Boolean(menu)} onClose={() => { if (!busy) setMenu(null); }}>
        {menu ? (
          <View style={{ gap: 12 }} testID="card-menu">
            <Text size={22} weight="bold">{`${menu.brand} •• ${menu.last4}`}</Text>
            <HoldButton title={t('Ұстап тұрып жою')} confirmedTitle={t('Жойылуда…')} busy={busy} onConfirm={() => void drop(menu)} testID="card-remove" />
            <Button title={t('Бас тарту')} variant="secondary" onPress={() => setMenu(null)} />
          </View>
        ) : null}
      </Sheet>
      <Sheet open={add} onClose={() => setAdd(false)}>
        <View style={{ gap: 12 }} testID="card-add-sheet">
          <Text size={22} weight="bold">{t('Карта қосу')}</Text>
          <Text size={15} color="ink2">{t('Карта алғашқы төлемде банк бетінде қосылады: «Картаны келесі төлемдер үшін сақтау» белгісін қойыңыз.')}</Text>
          <Button title={t('Ұсыныстарды көру')} onPress={() => { setAdd(false); router.navigate('/'); }} />
        </View>
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  brand: { width: 44, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  add: { height: 51, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  chip: { borderRadius: 5, paddingVertical: 3, paddingHorizontal: 6 },
});
