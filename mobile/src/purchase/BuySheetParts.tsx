// Төлем парағының ішкі бөліктері: төлем тәсіл белгілері, Kaspi күту/қате және «Төленді» күйлері.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { money, useT } from '@/i18n';
import { maskPhone } from '@/lib/phone';
import { BigButton } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { brands, fixed, type ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { Text } from '@/ui/primitives/Text';
import { HalykLogo, HalykMark, Mastercard, Visa } from './logos';
import type { Method, PayResult } from './api';

type Paid = Extract<PayResult, { status: 'paid' }>;
const KASPI = require('../../assets/images/kaspi.png');
const KASPI_WAIT_MS = 5 * 60_000;

export function Row({ k, v, z }: { k: string; v: React.ReactNode; z: (n: number) => number }) {
  return (
    <View style={[s.row, { justifyContent: 'space-between', gap: z(8) }]}>
      <Text type="body" color="ink2" style={{ flex: 1 }}>{k}</Text>
      {v}
    </View>
  );
}

/** Белгі (сақтау белгісі): 22, бұрышы 8; қосулы — accent фон + ақ құсбелгі (Duet: таңдалған күй — бренд түсі) */
export function Check({ on, set, testID, z, children }: { on: boolean; set: (v: boolean) => void; testID: string; z: (n: number) => number; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => set(!on)} scaleTo={1} style={[s.row, { gap: z(10), minHeight: 32 }]}>
      <View style={[s.center, { width: z(22), height: z(22), borderRadius: z(8), borderWidth: 1.5 }, on ? { backgroundColor: c.accent, borderColor: c.accent } : { borderColor: c.ink3 }]}>
        {on ? <Svg width={z(14)} height={z(14)} viewBox="0 0 24 24"><Path d="M5 12.5L10 17L19 7.5" stroke={c.dOnAccent} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg> : null}
      </View>
      {children}
    </Pressable>
  );
}

export function Chip({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  return <View style={[s.logo, { borderColor: c.line, backgroundColor: fixed.white }]} importantForAccessibility="no-hide-descendants">{children}</View>;
}

/** Kaspi белгісі Duet-тегідей (logo/kaspi): ақ шаршы, жиегі line, ішінде ресми белгі (шетінен 7,5%) */
export function KaspiLogo({ size, radius }: { size: number; radius: number }) {
  const { c } = useTheme();
  return (
    <View style={[s.center, { width: size, height: size, borderRadius: radius, backgroundColor: fixed.white, borderWidth: 1, borderColor: c.line }]}>
      <Image source={KASPI} style={{ width: size * 0.85, height: size * 0.85 }} contentFit="contain" accessibilityIgnoresInvertColors />
    </View>
  );
}

// Kaspi — ресми иконка; карта / бөліп төлеу — Halyk Bank белгісі. Бәрі Duet logo/kaspi қорабында: 36, бұрышы 12, ақ, жиегі line.
export function MethodLogo({ id, brand, z }: { id: Method; brand?: string; z: (n: number) => number }) {
  const { c } = useTheme();
  if (id === 'kaspi' && !brand) return <KaspiLogo size={z(36)} radius={z(12)} />;
  return (
    <View style={[s.center, { width: z(36), height: z(36), borderRadius: z(12), backgroundColor: fixed.white, borderWidth: 1, borderColor: c.line }]}>
      {brand ? (/master/i.test(brand) ? <Mastercard h={z(14)} /> : <Visa h={z(9)} />) : <HalykMark size={z(24)} />}
    </View>
  );
}

/** Белгіше · bang (леп белгісі): жіңішке сызық + нүкте, dDanger түсті (Figma icon/bang) */
export function Bang({ size, color = 'dDanger' }: { size: number; color?: ColorName }) {
  const { c } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M12 5.5V13.5" stroke={c[color]} strokeWidth={2.4} strokeLinecap="round" />
      <Circle cx={12} cy={18.25} r={1.55} fill={c[color]} />
    </Svg>
  );
}

/** Белгіше · check: құсбелгі (түсі — токен) */
export function Tick({ size, color }: { size: number; color: ColorName }) {
  const { c } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M5 12.5L10 17L19 7.5" stroke={c[color]} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/** Duet 2 · 26 v3-b «Төленді» сол парақта (Figma 916:4652; қараңғы 916:4678): аралық 18 · сәтті белгі 56 + «Төленді · X ₸» 22 semibold ·
 *  кассада қолдану кеңесі (accentSoft) · чек жолы · «Кассада қазір қолдану» · «Кейін» */
export function PaidView({ r, name, word, planOnly, z, onReceipt, onUse, onLater }: { r: Paid; name: string; word: string; planOnly?: boolean; z: (n: number) => number; onReceipt: (no: string) => void; onUse: () => void; onLater: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  return (
    <View style={{ gap: z(18), marginTop: z(4) }} testID="pay-paid" accessibilityLiveRegion="polite">
      <View style={[s.row, { gap: z(14) }]}>
        <View style={[s.center, { width: z(56), height: z(56), borderRadius: 999, backgroundColor: c.successSoft }]}><Tick size={z(28)} color="success" /></View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text exact size={22} weight="semibold" tracking={0} accessibilityRole="header" testID="pay-paid-title">{tt('Төленді · {0}', [money(r.pack?.pricePaid ?? r.receipt?.total ?? 0)])}</Text>
          {r.pack ? <Text exact size={14} tracking={0} color="ink2">{tt('{0} пакеті белсенді · {1}', [name, `${r.pack.unitsTotal} ${word}`])}</Text> : null}
        </View>
      </View>
      <View style={[s.row, { gap: z(12), padding: z(14), borderRadius: z(16), backgroundColor: c.well }]}>
        <Icon name={planOnly ? 'calendar' : 'qr'} size={z(24)} color="accentInk" />
        <Text exact size={14} lineHeight={20} weight="medium" tracking={0} color="accentInk" style={{ flex: 1 }}>
          {planOnly ? t('Тек алдын ала жоспар бойынша: күн мен уақытты таңдаңыз — мекеме дәл сол уақытқа дайындайды.') : t('Кассада «Сканер»-ді ашып, кассир көрсеткен QR-ды оқытыңыз. Интернетсіз де ашылады.')}
        </Text>
      </View>
      {r.receipt ? (
        <Pressable testID="pay-paid-receipt" onPress={() => onReceipt(r.receipt!.no)} scaleTo={0.99} accessibilityRole="button" style={[s.row, { gap: z(8), minHeight: z(22) }]}>
          <Text exact size={14} tracking={0} color="ink2" style={{ flex: 1 }}>{tt('Чек және растау № {0}', [r.receipt.no])}</Text>
          <Text exact size={14} weight="semibold" tracking={0} color="accent">{`${t('Ашу')} ›`}</Text>
        </Pressable>
      ) : null}
      <BigButton title={planOnly ? t('Жазылу') : t('Кассада қазір қолдану')} onPress={onUse} testID="pay-paid-use" />
      <Pressable testID="pay-paid-later" onPress={onLater} scaleTo={0.98} accessibilityRole="button">
        <Text exact size={14} weight="medium" tracking={0} color="ink2" align="center">{t('Кейін · пакет «Пакеттерім» бөлімінде тұрады')}</Text>
      </Pressable>
    </View>
  );
}

const mmss = (ms: number) => { const sec = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };

/** Duet 2 · 26 v3-c Kaspi-ді күту (Figma 916:4810; қараңғы 916:4860): сақина 56 (қалған уақыт) + Kaspi 36 · «Kaspi-де растаңыз» 22 semibold ·
 *  3 қадам (surface, бұрышы 20) · кері санақ (warningSoft) · «Kaspi-ді ашу» · «Басқа тәсілмен төлеу» */
export function KaspiWait({ z, step, until, phone, sub, onOpen, onOther }: { z: (n: number) => number; step: number; until?: number; phone: string; sub: string; onOpen: () => void; onOther: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  const left = until ? Math.max(0, until - now) : KASPI_WAIT_MS;
  const frac = left / KASPI_WAIT_MS;
  const R = 26.5, L = 2 * Math.PI * R;
  const steps = [
    { title: t('Kaspi-ге сұрау жіберілді'), sub: tt('{0} нөміріне', [phone]) },
    { title: t('Kaspi қосымшасында растаңыз'), sub: t('«Төлемдер» бөлімінде Medeo сұрауы тұр') },
    { title: t('Осында өзі ораласыз'), sub: t('Пакет бірден белсенді болады') },
  ];
  return (
    <View style={{ gap: z(18), marginTop: z(4) }} testID="kaspi-wait">
      <View style={[s.row, { gap: z(14) }]}>
        <View style={{ width: z(56), height: z(56) }}>
          <Svg width={z(56)} height={z(56)} viewBox="0 0 56 56" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no">
            <Circle cx={28} cy={28} r={R} stroke={c.off} strokeWidth={3} fill="none" />
            <Circle cx={28} cy={28} r={R} stroke={c.accent} strokeWidth={3} fill="none" strokeLinecap="round" strokeDasharray={`${L * frac} ${L}`} transform="rotate(-90 28 28)" />
          </Svg>
          <View style={{ position: 'absolute', left: z(10), top: z(10) }}><KaspiLogo size={z(36)} radius={z(12)} /></View>
        </View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text exact size={22} weight="semibold" tracking={0} accessibilityRole="header">{t('Kaspi-де растаңыз')}</Text>
          <Text exact size={14} tracking={0} color="ink2" numberOfLines={2}>{sub}</Text>
        </View>
      </View>
      <View style={{ backgroundColor: c.dSurface, borderRadius: z(20), padding: z(16), gap: z(14) }} accessibilityLiveRegion="polite">
        {steps.map((x, i) => {
          const done = i < step, cur = i === step;
          return (
            <View key={x.title} style={[s.row, { gap: z(12), alignItems: 'flex-start' }]}>
              <View style={[s.center, { width: z(28), height: z(28), borderRadius: 999, backgroundColor: done ? c.success : cur ? c.accent : c.accentSoft }]}>
                {done ? <Tick size={z(16)} color="dOnAccent" /> : <Text exact size={13} weight="bold" tracking={0} color={cur ? 'dOnAccent' : 'accentInk'}>{String(i + 1)}</Text>}
              </View>
              <View style={{ flex: 1, gap: z(2) }}>
                <Text exact size={15} weight="semibold" tracking={0}>{x.title}</Text>
                <Text exact size={13} lineHeight={18} tracking={0} color="ink2">{x.sub}</Text>
              </View>
            </View>
          );
        })}
      </View>
      {until ? (
        <View style={[s.row, { alignSelf: 'flex-start', gap: z(8), paddingHorizontal: z(12), paddingVertical: z(8), borderRadius: 999, backgroundColor: c.warningSoft }]} testID="kaspi-timer">
          <Icon name="clock" size={z(16)} color="warning" />
          <Text exact size={13} weight="semibold" tracking={0} color="warning" tabular>{tt('Сұрау {0} ішінде жарамды', [mmss(left)])}</Text>
        </View>
      ) : null}
      <BigButton title={t('Kaspi-ді ашу')} onPress={onOpen} testID="kaspi-open" />
      <Pressable testID="kaspi-other" onPress={onOther} scaleTo={0.98} accessibilityRole="button">
        <Text exact size={15} weight="semibold" tracking={0} color="accent" align="center">{t('Басқа тәсілмен төлеу')}</Text>
      </Pressable>
    </View>
  );
}

/** Duet 2 · 26 v3-d «Төлем өтпеді» толық экран (Figma 916:4965; қараңғы 916:5000): жабу 44 · белгі 64 (dangerSoft) · 32 bold тақырып ·
 *  «Не тексеруге болады» тізімі · «Қайта төлеу» / «Басқа тәсіл таңдау» / «Қолдау қызметіне жазу».
 *  «Баға мен пакет 15 минут сақталады» жолы қойылмады: серверде бағаны ұстап тұру жоқ (Патшаның шешімін күтеді). */
export function KaspiFail({ z, total, height, top, timeout, onClose, onRetry, onEditPhone, onOther, onSupport }: { z: (n: number) => number; total: number; height: number; top: number; timeout: boolean; onClose: () => void; onRetry: () => void; onEditPhone: () => void; onOther: () => void; onSupport: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const tips = [tt('Kaspi-дегі сұрауды {0} минут ішінде растадыңыз ба', [KASPI_WAIT_MS / 60_000]), tt('Kaspi Gold-та {0} бар ма', [money(total)]), t('Интернет тұрақты ма (Wi-Fi немесе мобильді)')];
  return (
    <View style={{ height }} testID="kaspi-fail">
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: top + z(71), paddingHorizontal: z(24), paddingBottom: z(16), gap: z(14) }} showsVerticalScrollIndicator={false}>
        <View style={[s.center, { width: z(64), height: z(64), borderRadius: 999, backgroundColor: c.dangerSoft }]}><Bang size={z(30)} /></View>
        <Text exact size={32} weight="bold" tracking={0} accessibilityRole="header">{t('Төлем өтпеді')}</Text>
        {/* Мерзім өтіп кетсе — ақша алынбағанына сенімді емеспіз (клиент соңғы секундта растауы мүмкін), сондықтан басқаша айтамыз */}
        <Text exact size={17} lineHeight={24} tracking={0} color="ink2">{timeout ? t('Kaspi-ден растау келмеді. Төлеген болсаңыз, пакет «Пакеттерім» бөлімінде пайда болады.') : t('Kaspi төлемді растамады. Картаңыздан ақша алынған жоқ.')}</Text>
        <View style={{ backgroundColor: c.dSurface, borderRadius: z(20), padding: z(16), gap: z(12) }}>
          <Text exact size={15} weight="semibold" tracking={0}>{t('Не тексеруге болады')}</Text>
          {tips.map((x) => (
            <View key={x} style={[s.row, { gap: z(10) }]}>
              <View style={{ width: z(6), height: z(6), borderRadius: 999, backgroundColor: c.ink3 }} />
              <Text exact size={14} lineHeight={20} tracking={0} color="ink2" style={{ flex: 1 }}>{x}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: z(16), gap: z(12), marginBottom: -z(12) }}>
        <BigButton title={tt('Қайта төлеу · {0}', [money(total)])} onPress={onRetry} testID="kaspi-fail-retry" />
        <BigButton title={t('Нөмірді өзгерту')} tone="soft" onPress={onEditPhone} testID="kaspi-fail-edit-phone" />
        <BigButton title={t('Басқа тәсіл таңдау')} tone="soft" onPress={onOther} testID="kaspi-fail-other" />
        <Pressable testID="kaspi-fail-support" onPress={onSupport} scaleTo={0.98} accessibilityRole="link">
          <Text exact size={15} weight="semibold" tracking={0} color="ink2" align="center">{t('Қолдау қызметіне жазу')}</Text>
        </Pressable>
      </View>
      <Pressable testID="kaspi-fail-close" onPress={onClose} accessibilityRole="button" accessibilityLabel={t('Жабу')} hitSlop={6}
        style={[s.center, { position: 'absolute', top: top + z(1), right: z(16), width: z(44), height: z(44), borderRadius: 999, backgroundColor: c.fill }]}>
        <Icon name="x" size={z(20)} color="ink" strokePx={1.8} />
      </Pressable>
    </View>
  );
}


const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  center: { alignItems: 'center', justifyContent: 'center' },
  logo: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 6, height: 22, flexDirection: 'row', alignItems: 'center', gap: 3 },
  kaspiLogo: { backgroundColor: brands.kaspi, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
