// Профильдің төменгі парақтары — Duet (27-блок): 23 «Тіл» (834:16583), 23 «Қала» (834:16615), 22 «Тақырып» (834:15725), 22 «Шығу» (834:15858);
// жою парағы (06 «Аккаунтты жою · растау») бұрынғыдай.
// Ортақ қаңқа: парақ elevated, бұрышы 24, шегініс 10/16/34/16, аралық 14, тұтқа 36×5 (Sheet padX=16).
// Тақырып блогы: H2 + 4 + Caption ink2. Топ — surface, бұрышы 24, жолдар арасы 1 px line.
// Таңдау дөңгелегі 22: таңдалғаны — elevated + 7 px accent сақина; таңдалмағаны — 1.5 px ink3 жиек.
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';

import { useCatalog } from '@/catalog/api';
import { byLang, useT, type Lang } from '@/i18n';
import { useFeature } from '@/lib/features';
import { useLocation } from '@/location/LocationProvider';
import { CITIES, cityKey, isCityOpen, nearestCity, type City } from '@/onboarding/cities';
import { useTheme, type ThemeChoice } from '@/theme/ThemeProvider';
import { HoldButton } from '@/ui/primitives/HoldButton';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { Text } from '@/ui/primitives/Text';
import { fixed } from '@/theme/tokens';

/** Тақырып блогы (Figma «Тақырып»): H2 → 4 → Caption ink2 */
function Head({ title, sub }: { title: string; sub?: string }) {
  const k = usePageScale();
  return (
    <View style={{ gap: sc(4, k) }}>
      <Text type="h2" accessibilityRole="header">{title}</Text>
      {sub ? <Text type="caption" color="ink2">{sub}</Text> : null}
    </View>
  );
}

/** Таңдау дөңгелегі 22 (Figma «Таңдау») */
export function Radio({ on }: { on: boolean }) {
  const { c } = useTheme();
  const k = usePageScale();
  const d = sc(22, k);
  return <View style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: c.elevated, borderWidth: on ? sc(7, k) : 1.5, borderColor: on ? c.accent : c.ink3 }} />;
}

/** Топ (Figma «Тілдер», «Қалалар»): surface, бұрышы 24 */
function Group({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  const k = usePageScale();
  return <View style={{ backgroundColor: c.dSurface, borderRadius: sc(24, k), overflow: 'hidden' }} accessibilityRole="radiogroup">{children}</View>;
}

/** Тіл парағы (Figma 23 «Қосымша тілі»): жол 14/14, аралық 12 — код тақташасы 40 (бұрыш 12) + атауы + екінші тілдегі атауы + дөңгелек.
 *  Тіл атауы әрқашан өз тілінде (Қазақша, Русский, English); астындағы жол: қазақша/орысша бетте бұрынғыдай, ағылшынша бетте ағылшынша (42-құжат, Figma EN). */
export function LangSheet({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: Lang; onPick: (l: Lang) => void }) {
  const { c } = useTheme();
  const { t, lang } = useT();
  const k = usePageScale();
  const items: { key: Lang; code: string; title: string; sub: string }[] = [
    { key: 'kk', code: 'ҚАЗ', title: 'Қазақша', sub: byLang(lang, { kk: 'Казахский', ru: 'Казахский', en: 'Kazakh' }) },
    { key: 'ru', code: 'РУС', title: 'Русский', sub: byLang(lang, { kk: 'Орысша', ru: 'Орысша', en: 'Russian' }) },
    { key: 'en', code: 'ENG', title: 'English', sub: byLang(lang, { kk: 'Ағылшынша', ru: 'Английский', en: 'English' }) },
  ];
  return (
    <Sheet open={open} onClose={onClose} padX={16}>
      <View style={{ gap: sc(14, k) }} testID="lang-sheet">
        <Head title={t('Қосымша тілі')} sub={t('Ұсыныстар, хабарламалар және чектер де осы тілде көрсетіледі')} />
        <Group>
          {items.map((x, i) => {
            const on = value === x.key;
            return (
              <Pressable key={x.key} testID={`lang-${x.key}`} onPress={() => onPick(x.key)} scaleTo={0.99} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={x.title}
                style={[{ flexDirection: 'row', alignItems: 'center', gap: sc(12, k), padding: sc(14, k) }, i < items.length - 1 ? { borderBottomWidth: 1, borderBottomColor: c.line } : null]}>
                <View style={{ width: sc(40, k), height: sc(40, k), borderRadius: sc(12, k), alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accentSoft : c.surface2 }}>
                  <Text type="micro" color={on ? 'accentInk' : 'ink2'}>{x.code}</Text>
                </View>
                <View style={{ flex: 1, gap: sc(2, k) }}>
                  <Text type="bodyStrong">{x.title}</Text>
                  <Text type="caption" color="ink2">{x.sub}</Text>
                </View>
                <Radio on={on} />
              </Pressable>
            );
          })}
        </Group>
      </View>
    </Sheet>
  );
}

/** Қала парағы (Figma 23 «Қала»): «Орнымды анықтау» (accentSoft, бұрыш 16, 12/14) → қалалар тобы.
 *  Ашық қала: жол 14/14, атауы + «Қазір жұмыс істейді» (success) + дөңгелек. Ашылмағаны: 12/14, атауы ink2 + «Жуырда» ink3.
 *  Figma-дағы «Хабарлау» батырмасы әзірге жоқ (хабарлау қызметі бэкендте жоқ).
 *  «Орнымды анықтау» — онбордингтегідей (setup.tsx): координата серверге жіберілмейді; ашық қала табылса — таңдалады,
 *  ашылмаған қала не рұқсат жоқ болса — жауап осы парақтың ішінде жазылады (тост парақтың астында қалып қоюы мүмкін). */
export function CitySheet({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: string | null; onPick: (k: string) => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const cat = useCatalog();
  const { request, coords } = useLocation();
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [found, setFound] = useState<City | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // Координата келген сәтте (рендер кезінде) ең жақын қаланы табамыз; таңдауды эффект жасайды (парақ жабылады)
  if (locating && coords) {
    setLocating(false);
    const near = nearestCity(coords);
    if (isCityOpen(near.key, cat.data?.venues)) setFound(near);
    else setNote(tt('{0} қаласында жуырда ашыламыз. Әзірге басқа қаланы таңдаңыз.', [t(near.label)]));
  }
  if (!open && (note || found || locating)) { setNote(null); setFound(null); setLocating(false); }
  useEffect(() => {
    if (timer.current && !locating) { clearTimeout(timer.current); timer.current = null; }
    if (found) onPick(found.key);
  }, [found, locating, onPick]);
  const fail = t('Орныңызды анықтай алмадық. Қаланы тізімнен таңдаңыз.');
  const locate = async () => {
    if (locating) return;
    setNote(null);
    const ok = await request();
    if (!ok) { setNote(fail); return; }
    setLocating(true);
    timer.current = setTimeout(() => { setLocating(false); setNote(fail); }, 8000);
  };
  const current = cityKey(value ?? 'karaganda');
  return (
    <Sheet open={open} onClose={onClose} padX={16}>
      <View style={{ gap: sc(14, k) }} testID="city-sheet">
        <Head title={t('Қала')} sub={t('Ұсыныстар таңдалған қала бойынша көрсетіледі')} />
        <View style={{ gap: sc(8, k) }}>
          <Pressable testID="city-locate" onPress={() => void locate()} scaleTo={0.98} feedback="selection" accessibilityRole="button" accessibilityState={{ busy: locating }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: sc(10, k), paddingVertical: sc(12, k), paddingHorizontal: sc(14, k), borderRadius: sc(16, k), backgroundColor: c.well, opacity: locating ? 0.6 : 1 }}>
            <Icon name="locate" size={sc(22, k)} color="accentInk" />
            <Text type="bodyStrong" color="accentInk" style={{ flex: 1 }}>{t('Орнымды анықтау')}</Text>
          </Pressable>
          {note ? <Text type="caption" color="ink2" testID="city-locate-note" accessibilityLiveRegion="polite">{note}</Text> : null}
        </View>
        <Group>
          {CITIES.map((x, i) => {
            const isOpen = isCityOpen(x.key, cat.data?.venues);
            const on = isOpen && current === x.key;
            const line = i < CITIES.length - 1 ? { borderBottomWidth: 1, borderBottomColor: c.line } : null;
            return isOpen ? (
              <Pressable key={x.key} testID={`city-${x.key}`} onPress={() => onPick(x.key)} scaleTo={0.99} accessibilityRole="radio" accessibilityState={{ selected: on }}
                style={[u.row, { gap: sc(12, k), padding: sc(14, k) }, line]}>
                <View style={{ flex: 1, gap: sc(2, k) }}>
                  <Text type="bodyStrong">{t(x.label)}</Text>
                  <Text type="caption" color="success">{t('Қазір жұмыс істейді')}</Text>
                </View>
                <Radio on={on} />
              </Pressable>
            ) : (
              <View key={x.key} testID={`city-${x.key}`} accessible accessibilityLabel={`${t(x.label)}, ${t('Жуырда')}`} accessibilityState={{ disabled: true }}
                style={[u.row, { gap: sc(12, k), paddingVertical: sc(12, k), paddingHorizontal: sc(14, k) }, line]}>
                <View style={{ flex: 1, gap: sc(2, k) }}>
                  <Text type="bodyStrong" color="ink2">{t(x.label)}</Text>
                  <Text type="caption" color="ink3">{t('Жуырда')}</Text>
                </View>
              </View>
            );
          })}
        </Group>
      </View>
    </Sheet>
  );
}

/** Тақырыптың кішкене көрінісі (Figma «Көрініс»): 110 биік, бұрышы 12; ішінде 8/14 шегініспен 3 жолақ 14 (бұрышы 5, аралық 8),
 *  12-ден кейін батырма-жолақ 16 (бұрышы 8): жарықта қара, түнде ақ. Түстері — colors.js preview*; жүйе: оң жартысы түнгі, жолақтар ақ 85%. */
function Preview({ mode }: { mode: ThemeChoice }) {
  const k = usePageScale();
  const dark = mode === 'dark';
  const bar = dark ? fixed.previewDarkBar : fixed.previewLightBar;
  return (
    <View style={{ height: sc(110, k), borderRadius: sc(12, k), overflow: 'hidden', backgroundColor: dark ? fixed.previewDark : fixed.previewLight, paddingHorizontal: sc(8, k), paddingTop: sc(14, k) }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {mode === 'system' ? <View style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: '50.5%', backgroundColor: fixed.previewDark }} /> : null}
      {[0, 1, 2].map((i) => <View key={i} style={{ height: sc(14, k), borderRadius: sc(5, k), backgroundColor: bar, opacity: mode === 'system' ? 0.85 : 1, marginBottom: sc(8, k) }} />)}
      <View style={{ flexDirection: 'row', height: sc(16, k), borderRadius: sc(8, k), overflow: 'hidden', marginTop: sc(4, k) }}>
        <View style={{ flex: 1, backgroundColor: dark ? fixed.previewDarkBtn : fixed.previewBtn }} />
        {mode === 'system' ? <View style={{ flex: 1, backgroundColor: fixed.previewDarkBtn }} /> : null}
      </View>
    </View>
  );
}

/** Тақырып парағы (Figma 22 «Тақырып»): бас жолы — H2 + «Дайын» (accentInk, жабады); 3 карта (аралық 8, шегініс 8, бұрышы 16):
 *  таңдалғаны — accentSoft + 2 px accent жиек, атауы accentInk; қалғаны — surface + 1 px line. «Жүйе» астында — «Қазір: …» (Micro ink2).
 *  Таңдау бірден қолданылады, парақ «Дайын» басылғанда не сыртын басқанда жабылады. */
export function ThemeSheet({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: ThemeChoice; onPick: (v: ThemeChoice) => void }) {
  const { c } = useTheme();
  const phone = useColorScheme(); // «Қазір: …» — телефонның өз баптауы (жүйе таңдалса, қосымша соған ереді)
  const { t, tt } = useT();
  const k = usePageScale();
  const items: { k: ThemeChoice; label: string }[] = [{ k: 'system', label: t('Жүйе') }, { k: 'light', label: t('Жарық') }, { k: 'dark', label: t('Түнгі') }];
  return (
    <Sheet open={open} onClose={onClose} padX={16}>
      <View style={{ gap: sc(14, k) }} testID="theme-sheet">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text type="h2" accessibilityRole="header">{t('Тақырып')}</Text>
          <Pressable testID="theme-done" onPress={onClose} hitSlop={10} accessibilityRole="button">
            <Text type="bodyStrong" color="accentInk">{t('Дайын')}</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: sc(8, k) }} accessibilityRole="radiogroup">
          {items.map((x) => {
            const on = value === x.k;
            return (
              <Pressable key={x.k} testID={`theme-${x.k}`} onPress={() => onPick(x.k)} scaleTo={0.97} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={x.label}
                style={{ flex: 1, padding: sc(8, k), gap: sc(8, k), borderRadius: sc(16, k), backgroundColor: on ? c.picked : c.dSurface, borderWidth: on ? 2 : 1, borderColor: on ? c.accent : c.cellLine }}>
                <Preview mode={x.k} />
                <Text type="bodyStrong" color={on ? 'accentInk' : 'ink'} align="center">{x.label}</Text>
                <Text type="micro" color="ink2" align="center">{x.k === 'system' ? tt('Қазір: {0}', [phone === 'dark' ? t('Түнгі') : t('Жарық')]) : ' '}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text type="caption" color="ink2">{t('«Жүйе» телефоныңыздың баптауына қарай кешке өздігінен түнгі режимге ауысады. Таңдағаныңыз бірден қолданылады.')}</Text>
      </View>
    </Sheet>
  );
}

/** Шығу парағы (Figma 22 «Шығу»): ортада dangerSoft дөңгелек 56 + жебе 24 (danger) → H2 → Body ink2 →
 *  «Қайта кіру: …» (surface, бұрышы 16, 12/14, кілт 19.8 + Caption ink2) → «Шығу» (dangerSoft, бұрышы 16, 52) → «Қалу» (мөлдір). */
export function LogoutSheet({ open, onClose, onConfirm, busy, relogin }: { open: boolean; onClose: () => void; onConfirm: () => void; busy?: boolean; relogin?: string | null }) {
  const { c } = useTheme();
  const bonusOn = useFeature('bonus');
  const { t, tt } = useT();
  const k = usePageScale();
  return (
    <Sheet open={open} onClose={onClose} padX={16}>
      <View style={{ gap: sc(14, k) }} testID="logout-sheet">
        <View style={{ alignSelf: 'center', width: sc(56, k), height: sc(56, k), borderRadius: sc(28, k), backgroundColor: c.dangerSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="back" size={sc(24, k)} color="dDanger" />
        </View>
        <Text type="h2" align="center" accessibilityRole="header">{t('Аккаунттан шығасыз ба?')}</Text>
        <Text type="body" color="ink2" align="center">{bonusOn ? t('Пакеттеріңіз бен бонусыңыз сақталады. Қайта кіргенде бәрі орнында болады.') : t('Пакеттеріңіз сақталады. Қайта кіргенде бәрі орнында болады.')}</Text>
        {relogin ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(8, k), paddingVertical: sc(12, k), paddingHorizontal: sc(14, k), borderRadius: sc(16, k), backgroundColor: c.dSurface }}>
            <Icon name="gKeyR" size={sc(19.8, k)} color="ink2" strokePx={1.65 * k} />
            <Text type="caption" color="ink2" style={{ flex: 1 }}>{tt('Қайта кіру: {0}', [relogin])}</Text>
          </View>
        ) : null}
        <Pressable testID="logout-confirm" disabled={busy} onPress={onConfirm} scaleTo={0.98} accessibilityRole="button" accessibilityState={{ busy: Boolean(busy) }}
          style={[u.center, { height: sc(52, k), borderRadius: sc(16, k), backgroundColor: c.dangerSoft, opacity: busy ? 0.6 : 1 }]}>
          <Text type="button" color="dDanger">{t('Шығу')}</Text>
        </Pressable>
        <Pressable testID="logout-stay" disabled={busy} onPress={onClose} scaleTo={0.98} accessibilityRole="button" style={[u.center, { height: sc(52, k), borderRadius: 999 }]}>
          <Text type="button">{t('Қалу')}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

export function DeleteSheet({ open, onClose, onConfirm, busy, lines, blocked, blockerLines }: { open: boolean; onClose: () => void; onConfirm: () => void; busy?: boolean; lines: string[]; blocked?: boolean; blockerLines?: string[] }) {
  const { c } = useTheme();
  const { t } = useT();
  return (
    <Sheet open={open} onClose={() => { if (!busy) onClose(); }}>
      <View style={{ paddingHorizontal: 4, gap: 12 }} testID="delete-sheet">
        <Text size={22} weight="bold" accessibilityRole="header">{t('Аккаунтты жою керек пе?')}</Text>
        <View style={{ backgroundColor: c.redSoft, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, gap: 8 }}>
          {lines.map((x) => <Text key={x} size={14} weight="medium">{`• ${x}`}</Text>)}
        </View>
        {blockerLines?.length ? (
          <View testID="delete-blockers" style={{ backgroundColor: c.warningSoft, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, gap: 6 }}>
            <Text size={14} weight="semibold" color="warning">{t('Жою әзірге мүмкін емес')}</Text>
            {blockerLines.map((x) => <Text key={x} size={13} color="ink">{`• ${x}`}</Text>)}
          </View>
        ) : (
          <Text size={13} color="ink2">{t('Алдымен пакеттерді қолданып немесе ақшасын қайтаруды сұраған дұрыс.')}</Text>
        )}
        {blocked ? null : (
          <HoldButton testID="delete-confirm" title={t('Ұстап тұрып жою')} confirmedTitle={t('Жойылуда…')} busy={busy} onConfirm={onConfirm} duration={2000} />
        )}
        <Pressable disabled={busy} onPress={onClose} style={[u.btn, { backgroundColor: c.dSurface, borderRadius: 16 }]} accessibilityRole="button">
          <Text size={16} weight="semibold">{blocked ? t('Түсінікті') : t('Бас тарту')}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

const u = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  btn: { height: 51, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
