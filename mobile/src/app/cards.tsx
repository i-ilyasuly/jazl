// Төлем тәсілдері — Duet + сақталған Kaspi нөмірін көру, өзгерту және өшіру (#17).
import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { useT } from '@/i18n';
import { fmtFull, fmtNational, nationalDigits } from '@/lib/phone';
import { prefs } from '@/lib/prefs';
import { removeCard } from '@/profile/api';
import { Card, Note, Page, Sep } from '@/profile/ui';
import { useCards, type SavedCard } from '@/purchase/api';
import { useTheme } from '@/theme/ThemeProvider';
import { brands, fonts, type ColorName } from '@/theme/tokens';
import { Button } from '@/ui/primitives/Button';
import { useToast } from '@/ui/feedback/Feedback';
import { HoldButton } from '@/ui/primitives/HoldButton';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { Text } from '@/ui/primitives/Text';

function Brand({ label, bg, fg = 'onAccent' }: { label: string; bg?: ColorName; fg?: ColorName }) {
  const { c } = useTheme();
  const k = usePageScale();
  return <View style={[s.brand, { width: sc(48, k), height: sc(32, k), borderRadius: sc(8, k), backgroundColor: bg ? c[bg] : brands.kaspi }]}><Text type="micro" color={fg}>{label}</Text></View>;
}
const brandOf = (b: string): string => (/master/i.test(b) ? 'MC' : /visa/i.test(b) ? 'VISA' : b.slice(0, 4).toUpperCase());

export default function Cards() {
  const { c } = useTheme();
  const { t, tt } = useT();
  const toast = useToast();
  const qc = useQueryClient();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const cards = useCards();
  const [menu, setMenu] = useState<SavedCard | null>(null);
  const [add, setAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kaspiPhone, setKaspiPhone] = useState('');
  const [kaspiSheet, setKaspiSheet] = useState(false);
  const [phoneInput, setPhoneInput] = useState('7');
  const list = cards.data ?? [];

  useFocusEffect(useCallback(() => {
    void prefs.get('kaspiPhone').then((v) => { setKaspiPhone(v ?? ''); setPhoneInput(v || '7'); });
  }, []));

  const saveKaspi = async () => {
    if (phoneInput.length !== 11) return;
    await prefs.set('kaspiPhone', phoneInput);
    setKaspiPhone(phoneInput);
    setKaspiSheet(false);
    toast(t('Kaspi нөмірі сақталды'));
  };
  const dropKaspi = async () => {
    await prefs.remove('kaspiPhone');
    setKaspiPhone('');
    setPhoneInput('7');
    setKaspiSheet(false);
    toast(t('Kaspi нөмірі өшірілді'));
  };

  const drop = async (card: SavedCard) => {
    setBusy(true);
    try {
      await removeCard(card.id);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['cards'] }),
        qc.invalidateQueries({ queryKey: ['packs'] }),
        qc.invalidateQueries({ queryKey: ['pack-events'] }),
      ]);
      toast(t('Карта жойылды'));
      setMenu(null);
    }
    catch { toast(t('Жойылмады. Қайталап көріңіз'), 'error'); }
    finally { setBusy(false); }
  };

  const row = { flexDirection: 'row', alignItems: 'center', padding: z(14), gap: z(12) } as const;
  const chip = (label: string) => <View key={label} style={{ backgroundColor: c.surface2, borderRadius: z(6), paddingVertical: z(4), paddingHorizontal: z(8) }}><Text type="micro" color="ink2">{label}</Text></View>;

  return (
    <Page title={t('Төлем тәсілдері')} gap={16} testID="cards-page">
      <Card style={{ overflow: 'hidden' }}>
        <View style={row} testID="kaspi-row">
          <Brand label="Kaspi" />
          <View style={{ flex: 1, gap: z(2) }}>
            <Text type="bodyStrong">Kaspi Pay</Text>
            <Text type="caption" color="ink2">{kaspiPhone ? tt('Шот {0} нөміріне', [fmtFull(kaspiPhone)]) : t('Kaspi қосымшасында растайсыз')}</Text>
          </View>
          <Pressable testID="kaspi-phone-edit" hitSlop={12} onPress={() => { setPhoneInput(kaspiPhone || '7'); setKaspiSheet(true); }} accessibilityRole="button" accessibilityLabel={t('Нөмірді өзгерту')}>
            <Icon name="more" size={z(22)} color="ink3" />
          </Pressable>
        </View>
        {list.map((x, i) => (
          <View key={x.id}>
            <Sep />
            <View testID={`card-${x.id}`} style={row}>
              <Brand label={brandOf(x.brand)} bg="ink" fg="dBg" />
              <View style={{ flex: 1, gap: z(2) }}>
                <Text type="bodyStrong" numberOfLines={1}>{`${x.brand} •• ${x.last4}`}</Text>
                <Text type="caption" color={i === 0 ? 'accentInk' : 'ink2'} numberOfLines={1}>{[i === 0 ? t('Әдепкі') : null, x.exp ? tt('Мерзімі {0}', [x.exp]) : null].filter(Boolean).join(' · ')}</Text>
              </View>
              <Pressable testID={`card-more-${x.id}`} hitSlop={12} onPress={() => setMenu(x)} accessibilityRole="button" accessibilityLabel={t('Тағы')}><Icon name="more" size={z(22)} color="ink3" /></Pressable>
            </View>
          </View>
        ))}
        <Sep />
        <Pressable testID="card-add" onPress={() => setAdd(true)} scaleTo={0.99} accessibilityRole="button" style={row}>
          <View style={[s.brand, { width: z(48), height: z(32), borderRadius: z(8), backgroundColor: c.accentSoft }]}><Icon name="plus" size={z(18)} color="accentInk" /></View>
          <Text type="bodyStrong" color="accentInk">{t('Карта қосу')}</Text>
        </Pressable>
      </Card>
      <Card r={16} style={{ padding: z(14), gap: z(10) }}>
        <View style={{ flexDirection: 'row', gap: z(10) }}>
          <Icon name="gLock" size={z(19.8)} color="ink2" strokePx={1.65} />
          <Text type="caption" color="ink2" style={{ flex: 1 }}>{t('Карта деректерін Halyk ePay сақтайды. Medeo карта нөмірін көрмейді.')}</Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: z(6) }}>
          {['VISA', 'Mastercard', '3-D Secure', 'Halyk ePay'].map(chip)}
        </View>
      </Card>

      <Sheet open={kaspiSheet} onClose={() => setKaspiSheet(false)}>
        <View style={{ gap: z(14) }} testID="kaspi-phone-sheet">
          <Text type="h2" accessibilityRole="header">{t('Kaspi.kz нөмірі')}</Text>
          <View style={{ backgroundColor: c.dSurface, borderRadius: z(16), paddingHorizontal: z(16), paddingVertical: z(10), gap: z(4) }}>
            <Text type="caption" color="ink2">{t('Шот жіберілетін, Kaspi.kz-ке тіркелген нөмірді көрсетіңіз')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(6) }}>
              <Text style={{ fontSize: z(20), fontFamily: fonts.semibold, color: c.ink }}>+7</Text>
              <TextInput testID="cards-kaspi-input" value={fmtNational(phoneInput.slice(1))} keyboardType="phone-pad" placeholder="7__ ___ __ __" placeholderTextColor={c.ink3}
                onChangeText={(v) => setPhoneInput('7' + nationalDigits(v, phoneInput.slice(1)))}
                style={{ flex: 1, fontSize: z(20), fontFamily: fonts.semibold, color: c.ink, padding: 0 }} accessibilityLabel={t('Kaspi.kz нөмірі')} />
            </View>
          </View>
          <Button title={t('Сақтау')} disabled={phoneInput.length !== 11} onPress={() => void saveKaspi()} testID="cards-kaspi-save" />
          {kaspiPhone ? <Button title={t('Өшіру')} variant="secondary" onPress={() => void dropKaspi()} testID="cards-kaspi-remove" /> : null}
          <Button title={t('Бас тарту')} variant="ghost" onPress={() => setKaspiSheet(false)} />
        </View>
      </Sheet>
      <Sheet open={Boolean(menu)} onClose={() => { if (!busy) setMenu(null); }}>
        {menu ? (
          <View style={{ gap: z(14) }} testID="card-menu">
            <Text type="h2" accessibilityRole="header">{`${menu.brand} •• ${menu.last4}`}</Text>
            <HoldButton title={t('Ұстап тұрып жою')} confirmedTitle={t('Жойылуда…')} busy={busy} onConfirm={() => void drop(menu)} testID="card-remove" />
            <Button title={t('Бас тарту')} variant="ghost" onPress={() => setMenu(null)} />
          </View>
        ) : null}
      </Sheet>
      <Sheet open={add} onClose={() => setAdd(false)}>
        <View style={{ gap: z(14) }} testID="card-add-sheet">
          <Text type="h2" accessibilityRole="header">{t('Карта қосу')}</Text>
          <Note icon="gLock">{t('Карта алғашқы төлемде банк бетінде қосылады: «Картаны келесі төлемдер үшін сақтау» белгісін қойыңыз.')}</Note>
          <Button title={t('Ұсыныстарды көру')} onPress={() => { setAdd(false); router.navigate('/'); }} />
        </View>
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  brand: { alignItems: 'center', justifyContent: 'center' },
});
