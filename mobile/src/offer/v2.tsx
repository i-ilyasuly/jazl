// Ұсыныс беті — Duet 2 · 05 v2-a «толық скролл» (Figma 900:4490, түнгі 900:4740; 15.12): бас карточкадан кейінгі бөлімдер.
// Реті: «Пакетке не кіреді» → «Қалай қолданылады» → үнем карточкасы → «Орын» → «Пікірлер» (Reviews.tsx) → «Шарттар» (аккордеон) →
// «<мекеме>-нің басқа пакеттері» → «Сұрағыңыз бар ма?». Әр бөлім: жоғары шегінісі 20, тақырып 20 bold, аралық 12 (Figma «Бөлім тақырыбы»).
// Карточкалар: $surface + 1px $line, бұрышы 16 (radius/lg), шегінісі 16. Өлшемдер 393 ені бойынша × k.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { photoBg } from '@/catalog/OfferCard';
import { fmtKm, type OfferVM } from '@/catalog/model';
import type { Seg } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { Segs } from '@/offer/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { cardShadow } from '@/theme/tokens';
import { Collapse } from '@/ui/Motion';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text } from '@/ui/Text';

const useZ = () => { const k = usePageScale(); return (n: number) => sc(n, k); };

/** Бөлім: жоғары 20, тақырып 20 bold (+ оң жақта қосымша), аралық 12 */
export function Section({ title, right, children, testID }: { title?: string; right?: ReactNode; children: ReactNode; testID?: string }) {
  const z = useZ();
  return (
    <View style={{ paddingTop: z(20), gap: z(12) }} testID={testID}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text exact size={20} weight="bold" tracking={0} style={{ flex: 1 }} accessibilityRole="header">{title}</Text>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

function Card({ children, style, testID }: { children: ReactNode; style?: object; testID?: string }) {
  const { c } = useTheme();
  const z = useZ();
  return <View testID={testID} style={[{ backgroundColor: c.dSurface, borderWidth: 1, borderColor: c.cellLine, borderRadius: z(16) }, style]}>{children}</View>;
}

/** «Пакетке не кіреді» (900:4534): даналар — accentSoft тақталар (r12, жол 10, сан 18 bold + сөз 11 medium, accentInk; 6-дан көп болса 5 тақта + «+N»),
 *  құрамы 15 semibold, «•» accentInk 14 bold + мәтін 14/20 ink2 */
export function Contents({ units, word, title, includes, bullets, extra }: { units: number; word: (n: number) => string; title: string; includes: Seg[]; bullets: string[]; extra?: ReactNode }) {
  const { c } = useTheme();
  const z = useZ();
  const many = units > 6;
  const tiles = many ? [1, 2, 3, 4, 5] : Array.from({ length: units }, (_, i) => i + 1);
  const dot = (key: string | number, body: ReactNode) => (
    <View key={key} style={{ flexDirection: 'row', gap: z(8), alignItems: 'flex-start' }}>
      <Text exact size={14} weight="bold" tracking={0} color="accentInk">•</Text>
      <View style={{ flex: 1 }}>{body}</View>
    </View>
  );
  return (
    <Card style={{ padding: z(16), gap: z(12) }} testID="offer-contents">
      <View style={{ flexDirection: 'row', gap: z(8) }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {tiles.map((n) => (
          <View key={n} style={{ flex: 1, alignItems: 'center', gap: z(2), paddingVertical: z(10), borderRadius: z(12), backgroundColor: c.accentSoft }}>
            <Text exact size={18} weight="bold" tracking={0} color="accentInk">{n}</Text>
            <Text exact size={11} weight="medium" tracking={0} color="accentInk" numberOfLines={1}>{word(1)}</Text>
          </View>
        ))}
        {many ? (
          <View style={{ flex: 1, alignItems: 'center', gap: z(2), paddingVertical: z(10), borderRadius: z(12), backgroundColor: c.accentSoft }}>
            <Text exact size={18} weight="bold" tracking={0} color="accentInk">{`+${units - 5}`}</Text>
            <Text exact size={11} weight="medium" tracking={0} color="accentInk" numberOfLines={1}>{word(units - 5)}</Text>
          </View>
        ) : null}
      </View>
      <Text exact size={15} weight="semibold" tracking={0}>{title}</Text>
      {includes.map((x, i) => dot(`i${i}`, <Segs list={[x]} base={{ size: 14, lineHeight: 20, color: 'ink2' }} />))}
      {bullets.map((b, i) => dot(`b${i}`, <Text exact size={14} lineHeight={20} tracking={0} color="ink2">{b}</Text>))}
      {extra}
    </Card>
  );
}

/** «Қалай қолданылады» (900:4561): 3 қадам, нөмір 28 accent + 13 bold onAccent, атауы 15 semibold, түсіндірме 13/18 ink2; аралық 16 */
export function Steps({ steps }: { steps: [string, string][] }) {
  const { c } = useTheme();
  const z = useZ();
  return (
    <Card style={{ padding: z(16), gap: z(16) }} testID="offer-steps">
      {steps.map(([a, b], i) => (
        <View key={a} style={{ flexDirection: 'row', gap: z(12), alignItems: 'flex-start' }}>
          <View style={{ width: z(28), height: z(28), borderRadius: 999, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Text exact size={13} weight="bold" tracking={0} style={{ color: c.dOnAccent }}>{i + 1}</Text>
          </View>
          <View style={{ flex: 1, gap: z(2) }}>
            <Text exact size={15} weight="semibold" tracking={0}>{a}</Text>
            <Text exact size={13} lineHeight={18} tracking={0} color="ink2">{b}</Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

/** Үнем карточкасы (900:4583): successSoft, r16, p16, аралық 10; «Пакетпен X үнемдейсіз» 17 bold; екі жолақ 8 (line толық / success — баға үлесі);
 *  «Әр келгенде Y үнем · Z%» 12 medium success */
export function SaveCard({ price, old, units }: { price: number; old: number; units: number }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const z = useZ();
  if (!(old > price)) return null;
  const pct = Math.round((1 - price / old) * 100);
  const row = (label: string, value: number, frac: number, color: string, id: string) => (
    <View style={{ gap: z(6) }}>
      <View style={{ flexDirection: 'row' }}>
        <Text exact size={13} weight="medium" tracking={0} color="ink2" style={{ flex: 1 }}>{label}</Text>
        <Text exact size={13} weight="semibold" tracking={0}>{money(value)}</Text>
      </View>
      <View style={{ height: z(8) }}>
        <View testID={id} style={{ width: `${frac * 100}%`, height: '100%', borderRadius: 999, backgroundColor: color }} />
      </View>
    </View>
  );
  return (
    <View style={{ paddingTop: z(20) }}>
      <View testID="offer-save" style={{ backgroundColor: c.successSoft, borderRadius: z(16), padding: z(16), gap: z(10) }}>
        <Text exact size={17} weight="bold" tracking={0}>{tt('Пакетпен {0} үнемдейсіз', [money(old - price)])}</Text>
        {row(t('Әдеттегі баға'), old, 1, c.off, 'save-old')}
        {row(t('Пакетпен'), price, price / old, c.success, 'save-new')}
        <Text exact size={12} weight="medium" tracking={0} color="success">{tt('Әр келгенде {0} үнем · {1}%', [money(Math.round((old - price) / Math.max(1, units))), pct])}</Text>
      </View>
    </View>
  );
}

/** «Орын» (900:4597): карта суреті 140 (surface2, жолдар $line, белгі accent), сол жақ жоғарыда «1,2 км · 15 мин жаяу» (elevated капсула 12 semibold);
 *  астында «Мекеме · мекенжай» 15 semibold, «Ашық» 13 semibold success + «· бүгін 22:00-ге дейін» 13 ink2; «Бағыт» / «Қоңырау шалу» (52, surface2, 16 semibold) */
export function Place({ km, line, open, openText, onMap, onDirections, onCall, onVenue, canGo }: {
  km: number | null; line: string; open: boolean | null; openText: string | null; onMap: () => void; onDirections: () => void; onCall: () => void; onVenue: () => void; canGo: boolean;
}) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const z = useZ();
  const walk = km != null ? Math.max(1, Math.round(km * 12.5)) : null; // жаяу ~80 м/мин
  const btn = (label: string, onPress: () => void, id: string, disabled?: boolean) => (
    <Pressable testID={id} accessibilityRole="button" onPress={onPress} disabled={disabled} scaleTo={0.97}
      style={{ flex: 1, height: z(52), borderRadius: 999, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}>
      <Text exact size={16} lineHeight={20} weight="semibold" tracking={-0.2}>{label}</Text>
    </Pressable>
  );
  return (
    <Card style={{ overflow: 'hidden' }} testID="offer-venue">
      <Pressable testID="offer-map" accessibilityLabel={t('Бағыт')} onPress={onMap} disabled={!canGo} feedback="none" scaleTo={1}
        style={{ height: z(140), backgroundColor: c.surface2, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', left: -z(34), top: z(110), width: z(460), height: z(10), backgroundColor: c.line, transform: [{ rotate: '10deg' }] }} />
        <View style={{ position: 'absolute', left: z(252), top: -z(40), width: z(10), height: z(220), backgroundColor: c.line, transform: [{ rotate: '-12deg' }] }} />
        <View style={{ position: 'absolute', left: -z(10), top: z(30), width: z(300), height: z(6), backgroundColor: c.line }} />
        <View style={{ position: 'absolute', left: z(162), top: z(52), width: z(30), height: z(30), borderRadius: 999, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: z(10), height: z(10), borderRadius: 999, backgroundColor: c.dOnAccent }} />
        </View>
        {km != null ? (
          <View style={{ position: 'absolute', left: z(12), top: z(12), backgroundColor: c.elevated, borderRadius: 999, paddingHorizontal: z(10), paddingVertical: z(6) }}>
            <Text exact size={12} weight="semibold" tracking={0} testID="offer-walk">{`${fmtKm(km)} · ${tt('{0} мин жаяу', [walk])}`}</Text>
          </View>
        ) : null}
      </Pressable>
      <View style={{ padding: z(16), gap: z(6) }}>
        <Pressable onPress={onVenue} accessibilityRole="link" scaleTo={0.99} testID="offer-venue-open">
          <Text exact size={15} weight="semibold" tracking={0}>{line}</Text>
        </Pressable>
        {open != null ? (
          <View style={{ flexDirection: 'row', gap: z(4), flexWrap: 'wrap' }}>
            <Text exact size={13} weight="semibold" tracking={0} color={open ? 'success' : 'dDanger'}>{open ? t('Ашық') : t('Жабық')}</Text>
            {openText ? <Text exact size={13} tracking={0} color="ink2">{`· ${openText}`}</Text> : null}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: z(8), paddingTop: z(8) }}>
          {btn(t('Бағыт'), onDirections, 'offer-directions', !canGo)}
          {btn(t('Қоңырау шалу'), onCall, 'offer-contact')}
        </View>
      </View>
    </Card>
  );
}

/** «Шарттар» (900:4673): аккордеон — бөлік тақырыбы 15 semibold, p16, оң жақта «−/+» 20 semibold ink3; ашылғаны 14/20 ink2 (px16 pb16); арасы 1px line.
 *  Бірінші бөлік ашық тұрады. */
export function Accordion({ items }: { items: { title: string; body: ReactNode }[] }) {
  const { c } = useTheme();
  const z = useZ();
  const [open, setOpen] = useState(0);
  return (
    <Card testID="offer-terms">
      {items.map((it, i) => (
        <View key={it.title}>
          {i ? <View style={{ height: 1, backgroundColor: c.line }} /> : null}
          <Pressable testID={`terms-${i}`} accessibilityRole="button" accessibilityState={{ expanded: open === i }} onPress={() => setOpen(open === i ? -1 : i)} scaleTo={1} feedback="selection"
            style={{ flexDirection: 'row', alignItems: 'center', padding: z(16) }}>
            <Text exact size={15} weight="semibold" tracking={0} style={{ flex: 1 }}>{it.title}</Text>
            <Text exact size={20} weight="semibold" tracking={0} color="ink3">{open === i ? '−' : '+'}</Text>
          </Pressable>
          <Collapse open={open === i}>
            <View style={{ paddingHorizontal: z(16), paddingBottom: z(16), gap: z(8) }}>{it.body}</View>
          </Collapse>
        </View>
      ))}
    </Card>
  );
}

/** «<мекеме>-нің басқа пакеттері»: 200 ені, жазылым карточкасының шағын түрі (Патша, 2026-12-26) — ақ, бұрышы 16, фото 120 шетіне дейін, астыңғы бұрыштары тік;
 *  атауы 15 semibold, «3 500 ₸ · 5 дана» 13 medium ink2 + жеңілдік (successSoft, 12). Жолақтың шегінісі — көлеңке қиылмауы үшін. */
export function VenuePacks({ list, qty }: { list: OfferVM[]; qty: (o: OfferVM) => string }) {
  const { c, scheme } = useTheme();
  const z = useZ();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -z(20), marginTop: -z(12), marginBottom: -z(24) }} contentContainerStyle={{ gap: z(12), paddingHorizontal: z(20), paddingTop: z(12), paddingBottom: z(24) }}>
      {list.map((o) => (
        <Pressable key={o.slug} testID={`mini-${o.slug}`} accessibilityLabel={`${o.name}. ${money(o.price)}`} scaleTo={0.98}
          onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } })} style={{ width: z(200), borderRadius: z(16), backgroundColor: c.dSurface, boxShadow: cardShadow(scheme) }}>
          <View style={{ height: z(120), borderTopLeftRadius: z(16), borderTopRightRadius: z(16), overflow: 'hidden', backgroundColor: c[photoBg[o.kind]] }}>
            {o.photo ? <Image source={{ uri: o.photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
          </View>
          <View style={{ paddingHorizontal: z(12), paddingVertical: z(10), gap: z(4) }}>
            <Text exact size={15} weight="semibold" tracking={0} numberOfLines={1}>{o.name}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: z(6) }}>
              <Text exact size={13} weight="medium" tracking={0} color="ink2" numberOfLines={1} style={{ flexShrink: 1 }}>{`${money(o.price)} · ${qty(o)}`}</Text>
              {o.discount > 0 ? (
                <View style={{ backgroundColor: c.successSoft, borderRadius: z(8), paddingHorizontal: z(6), paddingVertical: z(2) }}>
                  <Text exact size={12} weight="semibold" tracking={0} color="success">{`−${o.discount}%`}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** «Сұрағыңыз бар ма?» (900:4723): surface + line, r16, p16, биіктігі 100; 15 semibold + 13 ink2, «›» 20 semibold ink3 */
export function HelpCard({ onPress }: { onPress: () => void }) {
  const { t } = useT();
  const z = useZ();
  return (
    <View style={{ paddingTop: z(20) }}>
      <Pressable testID="offer-help" accessibilityRole="button" onPress={onPress} scaleTo={0.98}>
        <Card style={{ minHeight: z(100), padding: z(16), flexDirection: 'row', alignItems: 'center', gap: z(12) }}>
          <View style={{ flex: 1, gap: z(2) }}>
            <Text exact size={15} weight="semibold" tracking={0}>{t('Сұрағыңыз бар ма?')}</Text>
            <Text exact size={13} tracking={0} color="ink2">{t('Чатқа жазыңыз, көмектесеміз')}</Text>
          </View>
          <Text exact size={20} weight="semibold" tracking={0} color="ink3">›</Text>
        </Card>
      </Pressable>
    </View>
  );
}

// Қазақша ілік септігі (мекеме атауына): дауысты, м н ң → -ның/-нің; р л й у з ж → -дың/-дің; қалғаны (қатаң, б в г д) → -тың/-тің.
// Жуан/жіңішке — соңғы дауыстыға қарай. Латын әріпті атауға сызықшамен («Dämdi-нің»), кириллге тікелей («Тойымдының»).
const BACK = `аоұыяёуaouyı`;
const FRONT = `әөүіеэиюeiäöüé`;
export function genitive(name: string): string {
  const w = name.trim();
  const low = w.toLowerCase();
  const last = low[low.length - 1] ?? '';
  if (!/[\p{L}\d]/u.test(last)) return w;
  // «и»/«i» бейтарап: алдыңғы дауыстыға қараймыз (Point → -тың, Dämdi → -нің); басқа дауысты болмаса — жіңішке
  let back: boolean | null = null;
  for (let i = low.length - 1; i >= 0 && back == null; i--) {
    if (`иi`.includes(low[i])) continue;
    if (BACK.includes(low[i])) back = true;
    else if (FRONT.includes(low[i])) back = false;
  }
  if (back == null) back = !/[иi]/.test(low);
  const vowel = (BACK + FRONT).includes(last) && last !== `у`; // «у» — дауыссыз сияқты: Ару → Арудың
  const head = vowel || `мнңmn`.includes(last) ? `н` : `рлйузжrlwzj`.includes(last) ? `д` : `т`;
  const suf = `${head}${back ? `ың` : `ің`}`;
  return /[a-zäöüé\d]/.test(last) ? `${w}-${suf}` : `${w}${suf}`;
}
