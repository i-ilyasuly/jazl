// Профильдің төменгі парақтары (Figma 23 P6 «Тіл», P7 «Қала», P8 «Тақырып», P11 «Шығу»; 06 «Аккаунтты жою · растау»).
// P6–P11: парақ фоны bg (сұр), шегініс 16, аралық 12; тақырып 22 Bold, түсініктеме 14 ink2 (сол жақтан 4); топ — ақ, бұрыш 16,
// жол 53 (шегініс 14), атауы 16 SemiBold; таңдалғаны — қара дөңгелек 24 + ақ ✓, таңдалмағаны — 2 px line жиегі.
// Жою: ақ парақ, шегініс 20; қызыл ескерту (redSoft, бұрыш 14) — не жоғалатыны; «Иә, жоямын» (danger) / «Бас тарту» (fill), 51 биік, бұрыш 16.
import { StyleSheet, View } from 'react-native';

import { useT, type Lang } from '@/i18n';
import { CITIES } from '@/onboarding/cities';
import { useTheme, type ThemeChoice } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';

function Head({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ gap: 3, paddingLeft: 4 }}>
      <Text size={22} weight="bold" accessibilityRole="header">{title}</Text>
      {sub ? <Text size={14} color="ink2">{sub}</Text> : null}
    </View>
  );
}

export function Tick({ on }: { on: boolean }) {
  const { c } = useTheme();
  return on
    ? <View style={[u.tick, { backgroundColor: c.ink }]}><Icon name="checkBold" size={14} color="bg" /></View>
    : <View style={[u.tick, { borderWidth: 2, borderColor: c.line }]} />;
}

function Option({ title, sub, on, onPress, right, last, disabled, testID }: { title: string; sub?: string; on?: boolean; onPress?: () => void; right?: React.ReactNode; last?: boolean; disabled?: boolean; testID?: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} disabled={disabled} onPress={onPress} scaleTo={0.99} accessibilityRole="radio" accessibilityState={{ selected: Boolean(on), disabled }}
      style={[u.opt, last ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={16} weight="semibold" color={disabled ? 'ink3' : 'ink'}>{title}</Text>
        {sub ? <Text size={13} color="greenInk">{sub}</Text> : null}
      </View>
      {right ?? <Tick on={Boolean(on)} />}
    </Pressable>
  );
}

export function LangSheet({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: Lang; onPick: (l: Lang) => void }) {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} bg="bg">
      <View style={u.body} testID="lang-sheet">
        <Head title={t('Тіл')} sub={t('Қолданба тілі бірден ауысады')} />
        <View style={[u.group, { backgroundColor: c.surface }]}>
          <Option testID="lang-kk" title="Қазақша" on={value === 'kk'} onPress={() => onPick('kk')} />
          <Option testID="lang-ru" title="Русский" on={value === 'ru'} onPress={() => onPick('ru')} last />
        </View>
      </View>
    </Sheet>
  );
}

export function CitySheet({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: string | null; onPick: (k: string) => void }) {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} bg="bg">
      <View style={u.body} testID="city-sheet">
        <Head title={t('Қала')} sub={t('Ұсыныстар таңдалған қала бойынша көрсетіледі')} />
        <View style={[u.group, { backgroundColor: c.surface }]}>
          {CITIES.map((x, i) => (
            <Option key={x.key} testID={`city-${x.key}`} title={t(x.label)} sub={x.open ? t('Ашық') : undefined} disabled={!x.open} last={i === CITIES.length - 1}
              on={(value ?? 'karaganda') === x.key} onPress={() => onPick(x.key)}
              right={x.open ? undefined : <View style={[u.soon, { backgroundColor: c.fill }]}><Text size={12} weight="semibold" color="ink2">{t('жуырда')}</Text></View>} />
          ))}
        </View>
        <Text size={13} color="ink3" style={{ paddingLeft: 6 }}>{t('Басқа қалалар ашылғанда хабарлаймыз.')}</Text>
      </View>
    </Sheet>
  );
}

/** Кішкене алдын ала көрініс (Figma P8): 84×120, бұрыш 14; жолақтар 22 биік (бұрыш 6) + сызық 5; астында батырма 14 */
function Preview({ mode }: { mode: ThemeChoice }) {
  const L = { bg: '#F4F4F2', card: '#FFFFFF', ink: '#121212' };
  const D = { bg: '#0E0E0F', card: '#1C1C1F', ink: '#F2F2F2' };
  const half = (p: typeof L, w: number) => (
    <View style={{ width: w, height: 120, backgroundColor: p.bg, paddingHorizontal: 6, paddingTop: 8, gap: 6 }}>
      {[0, 1, 2].map((k) => <View key={k} style={{ height: 22, borderRadius: 6, backgroundColor: p.card, justifyContent: 'center', paddingLeft: 6 }}><View style={{ width: w / 2.3, height: 5, borderRadius: 3, backgroundColor: p.ink }} /></View>)}
      <View style={{ height: 14, borderRadius: 5, backgroundColor: p.ink, marginTop: 2 }} />
    </View>
  );
  return (
    <View style={{ width: 84, height: 120, borderRadius: 14, overflow: 'hidden', flexDirection: 'row' }} accessibilityElementsHidden>
      {mode === 'system' ? <>{half(L, 42)}{half(D, 42)}</> : half(mode === 'dark' ? D : L, 84)}
    </View>
  );
}

export function ThemeSheet({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: ThemeChoice; onPick: (v: ThemeChoice) => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const items: { k: ThemeChoice; label: string; icon: 'gPhone' | 'gSun' | 'gMoon' }[] = [
    { k: 'system', label: t('Жүйе'), icon: 'gPhone' }, { k: 'light', label: t('Жарық'), icon: 'gSun' }, { k: 'dark', label: t('Қараңғы'), icon: 'gMoon' },
  ];
  return (
    <Sheet open={open} onClose={onClose} bg="bg">
      <View style={u.body} testID="theme-sheet">
        <Head title={t('Тақырып')} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {items.map((x) => {
            const on = value === x.k;
            return (
              <Pressable key={x.k} testID={`theme-${x.k}`} onPress={() => onPick(x.k)} scaleTo={0.97} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={x.label}
                style={[u.themeCard, { backgroundColor: c.surface, borderColor: on ? c.ink : 'transparent' }]}>
                <Preview mode={x.k} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name={x.icon} size={16} />
                  <Text size={13} weight="semibold">{x.label}</Text>
                </View>
                <Tick on={on} />
              </Pressable>
            );
          })}
        </View>
      </View>
    </Sheet>
  );
}

export function LogoutSheet({ open, onClose, onConfirm, busy }: { open: boolean; onClose: () => void; onConfirm: () => void; busy?: boolean }) {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} bg="bg">
      <View style={u.body} testID="logout-sheet">
        <Head title={t('Шығасыз ба?')} />
        <Text size={15} color="ink2" lineHeight={21}>{t('Пакеттеріңіз бен бонусыңыз аккаунтта сақталады. Қайта кіргенде бәрі орнында болады.')}</Text>
        <Pressable testID="logout-confirm" disabled={busy} onPress={onConfirm} style={[u.btn, { backgroundColor: c.ink, borderRadius: 18 }]} accessibilityRole="button">
          <Icon name="gOut" size={18} color="bg" />
          <Text size={16} weight="semibold" color="bg">{t('Шығу')}</Text>
        </Pressable>
        <Pressable onPress={onClose} style={[u.btn, { backgroundColor: c.surface, borderRadius: 18 }]} accessibilityRole="button">
          <Text size={16} weight="semibold">{t('Бас тарту')}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

export function DeleteSheet({ open, onClose, onConfirm, busy, lines }: { open: boolean; onClose: () => void; onConfirm: () => void; busy?: boolean; lines: string[] }) {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <Sheet open={open} onClose={() => { if (!busy) onClose(); }}>
      <View style={{ paddingHorizontal: 4, gap: 12 }} testID="delete-sheet">
        <Text size={22} weight="bold" accessibilityRole="header">{t('Аккаунтты жою керек пе?')}</Text>
        <View style={{ backgroundColor: c.redSoft, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, gap: 8 }}>
          {lines.map((x) => <Text key={x} size={14} weight="medium">{`• ${x}`}</Text>)}
        </View>
        <Text size={13} color="ink2">{t('Алдымен пакеттерді қолданып немесе ақшасын қайтаруды сұраған дұрыс.')}</Text>
        <Pressable testID="delete-confirm" disabled={busy} onPress={onConfirm} style={[u.btn, { backgroundColor: c.danger, borderRadius: 16 }]} accessibilityRole="button">
          <Text size={16} weight="semibold" color="onAccent">{busy ? '…' : t('Иә, жоямын')}</Text>
        </Pressable>
        <Pressable disabled={busy} onPress={onClose} style={[u.btn, { backgroundColor: c.fill, borderRadius: 16 }]} accessibilityRole="button">
          <Text size={16} weight="semibold">{t('Бас тарту')}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

const u = StyleSheet.create({
  body: { gap: 12 },
  group: { borderRadius: 16, paddingHorizontal: 16 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, minHeight: 53 },
  tick: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  soon: { borderRadius: 10, paddingVertical: 5, paddingHorizontal: 10 },
  themeCard: { flex: 1, borderRadius: 18, borderWidth: 2, paddingTop: 10, paddingHorizontal: 10, paddingBottom: 12, gap: 8, alignItems: 'center' },
  btn: { height: 51, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
