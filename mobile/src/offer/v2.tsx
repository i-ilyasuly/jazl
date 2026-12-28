// Ұсыныс бетінің бөлімдері. Негізі — Duet 2 · 05 v2-a «толық скролл» (15.12); 2026-12-28-де Патша он түзетуді бекітті (Figma 04-бет):
// Реті: «Пакетке не кіреді» (✓ / ✕) → «Қалай қолданылады» → «Орын» → «Пікірлер» (Reviews.tsx) → «Шарттар» (аккордеон) →
// «<мекеме>-нің басқа пакеттері» → «Сұрағыңыз бар ма?». Әр бөлім: жоғары шегінісі 20, тақырып 20 bold, аралық 12.
// Карточкалар: ақ, жиексіз, бұрышы 18 (жазылым карточкасымен бірдей, TILE_R), шегінісі 16. Өлшемдер 393 ені бойынша × k.
// Алынғаны: 1-2-3-4-5 тақталары (басылатын сияқты көрінетін), салынған карта, жасыл үнем карточкасы (үнем төлеу батырмасының үстінде тұр).
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { photoBg } from '@/catalog/OfferCard';
import { fmtKm, type OfferVM } from '@/catalog/model';
import { money, useT } from '@/i18n';
import type { OfferContents } from '@/offer/contents';
import { useTheme } from '@/theme/ThemeProvider';
import { cardShadow, TILE_R } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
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
  return <View testID={testID} style={[{ backgroundColor: c.dSurface, borderRadius: z(TILE_R) }, style]}>{children}</View>;
}

/** ★ 4,9 · 212 бағалау · Ашық 22:00-ге дейін. Сыймаса келесі жолға түседі: бөлгіш нүкте әр бөліктің алдында тұр, жол басындағысы
 *  қорабтың сол шетінен қиылып қалады — жол ешқашан «·»-мен басталмайды. */
export function Facts({ avg, count, status }: { avg: string | null; count: string | null; status: { open: boolean; label: string; rest: string | null } | null }) {
  const z = useZ();
  const { t } = useT();
  const DOT = z(16);
  const part = (key: string, body: ReactNode, testID?: string) => (
    <View key={key} style={{ flexDirection: 'row', alignItems: 'center' }} testID={testID}>
      <View style={{ width: DOT, alignItems: 'center' }}><Text exact size={14} lineHeight={20} tracking={0} color="ink2" accessibilityElementsHidden importantForAccessibility="no">·</Text></View>
      {body}
    </View>
  );
  if (!avg && !status) return null;
  return (
    <View style={{ overflow: 'hidden' }} testID="offer-facts">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginLeft: -DOT }}>
        {avg ? part('avg', (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(5) }} accessible accessibilityLabel={`${t('Рейтинг')} ${avg}`}>
            <Icon name="starFill" size={z(16)} color="star" />
            <Text exact size={14} lineHeight={20} tracking={0} weight="semibold">{avg}</Text>
          </View>
        ), 'offer-rating') : null}
        {avg && count ? part('count', <Text exact size={14} lineHeight={20} tracking={0} color="ink2">{count}</Text>) : null}
        {status ? part('status', (
          <Text exact size={14} lineHeight={20} tracking={0} color="ink2">
            <Text exact size={14} lineHeight={20} tracking={0} weight="semibold" color={status.open ? 'success' : 'dDanger'}>{status.label}</Text>
            {status.rest ? ` ${status.rest}` : ''}
          </Text>
        ), 'offer-open') : null}
      </View>
    </View>
  );
}

/** Сатып алар алдындағы екі дерек, бірінші экранда: мерзімі және 14 күндік қайтару. Екіншісі басылса — «Шарттардағы» толық ереже ашылады */
export function KeyTerms({ days, onRefund }: { days: string; onRefund: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const z = useZ();
  const row = { flexDirection: 'row', alignItems: 'center', gap: z(10), paddingVertical: z(9), paddingHorizontal: z(14) } as const;
  return (
    <Card style={{ paddingVertical: z(4) }} testID="offer-promise">
      <View style={row} testID="offer-days">
        <Icon name="calendar" size={z(20)} color="ink" />
        <Text exact size={14} lineHeight={19} tracking={0} style={{ flex: 1 }}>{days}</Text>
      </View>
      <View style={{ height: 1, marginLeft: z(44), marginRight: z(14), backgroundColor: c.cellLine }} />
      <Pressable testID="offer-refund" accessibilityRole="button" onPress={onRefund} scaleTo={0.99} style={row}>
        <Icon name="gReturn" size={z(20)} color="ink" />
        <Text exact size={14} lineHeight={19} tracking={0} style={{ flex: 1 }}>{t('Қолданбаған пакетті 14 күн ішінде қайтара аласыз')}</Text>
        <Icon name="chev" size={z(16)} color="ink3" />
      </Pressable>
    </Card>
  );
}

/** «Пакетке не кіреді»: тақырыбы 16 semibold («10 кесе · Латте 300 мл»), ✓ жасыл — кіретіні (15/20 ink), ✕ сұр — кірмейтіні (15/20 ink2).
 *  Сипаттама «Толығырақ» астында; тізім бос болса (мекеме тек сипаттама жазған) — бірден ашық тұрады. */
export function Contents({ data, about }: { data: OfferContents; about?: ReactNode }) {
  const { t } = useT();
  const z = useZ();
  const [open, setOpen] = useState(false);
  const bare = !data.yes.length && !data.no.length;
  const line = (s: string, ok: boolean, i: number) => (
    <View key={`${ok}${i}`} style={{ flexDirection: 'row', gap: z(10), alignItems: 'flex-start' }} accessible accessibilityLabel={ok ? s : `${t('Кірмейді')}: ${s}`} testID={ok ? 'contents-yes' : 'contents-no'}>
      {/* Белгі 20-лық орыннан сәл үлкен; ішкі View-дің ені бекітулі — әйтпесе вебте 20-ға дейін қысылып, телефондағыдан кіші шығады */}
      <View style={{ width: z(20), height: z(20), alignItems: 'center', justifyContent: 'center' }}><View style={{ width: z(23), height: z(23), alignItems: 'center', justifyContent: 'center' }}><Icon name={ok ? 'gTick' : 'x'} size={z(ok ? 23 : 22)} color={ok ? 'success' : 'ink3'} strokePx={z(1.9)} /></View></View>
      <Text exact size={15} lineHeight={20} tracking={0} color={ok ? 'ink' : 'ink2'} style={{ flex: 1 }}>{s}</Text>
    </View>
  );
  return (
    <Card style={{ padding: z(16) }} testID="offer-contents">
      <View style={{ gap: z(12) }}>
        <Text exact size={16} lineHeight={21} weight="semibold" tracking={0} testID="contents-title">{data.title}</Text>
        {data.yes.map((s, i) => line(s, true, i))}
        {data.no.map((s, i) => line(s, false, i))}
      </View>
      {about ? bare ? <View style={{ paddingTop: z(8) }}>{about}</View> : (
        <>
          <Collapse open={open}><View style={{ paddingTop: z(12) }}>{about}</View></Collapse>
          <Pressable testID="about-more" accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} scaleTo={0.98} hitSlop={12} style={{ alignSelf: 'flex-start', marginTop: z(12) }}>
            <Text exact size={14} lineHeight={18} weight="semibold" tracking={0}>{open ? t('Жасыру') : `${t('Толығырақ')} ›`}</Text>
          </Pressable>
        </>
      ) : null}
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

/** «Орын»: белгі 40 (surface2, r12) + мекеме 15 semibold + мекенжай 13 ink2; орналасу рұқсаты болса — «1,2 км · 15 мин жаяу»;
 *  «Бағыт» / «Қоңырау шалу» (48, surface2, 15 semibold). Салынған карта алынды: барлық мекемеде бірдей сурет еді (Патша, 2026-12-28).
 *  «Ашық / Жабық» беттің жоғарысында, рейтингтің қасында. */
export function Place({ km, name, address, onDirections, onCall, onVenue, canGo }: {
  km: number | null; name: string; address: string | null; onDirections: () => void; onCall: () => void; onVenue: () => void; canGo: boolean;
}) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const z = useZ();
  const walk = km != null ? Math.max(1, Math.round(km * 12.5)) : null; // жаяу ~80 м/мин
  const btn = (label: string, onPress: () => void, id: string, disabled?: boolean) => (
    <Pressable testID={id} accessibilityRole="button" onPress={onPress} disabled={disabled} scaleTo={0.97}
      style={{ flex: 1, height: z(48), borderRadius: 999, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}>
      <Text exact size={15} lineHeight={20} weight="semibold" tracking={0} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
  return (
    <Card style={{ padding: z(16), gap: z(14) }} testID="offer-venue">
      <Pressable onPress={onVenue} accessibilityRole="link" scaleTo={0.99} testID="offer-venue-open" style={{ flexDirection: 'row', alignItems: 'center', gap: z(12) }}>
        <View style={{ width: z(40), height: z(40), borderRadius: z(12), backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="gPin20" size={z(22)} color="ink" strokePx={z(1.8)} />
        </View>
        <View style={{ flex: 1 }}>
          <Text exact size={15} lineHeight={20} weight="semibold" tracking={0}>{name}</Text>
          {address ? <Text exact size={13} lineHeight={18} tracking={0} color="ink2">{address}</Text> : null}
          {km != null ? <Text exact size={13} lineHeight={18} tracking={0} color="ink2" testID="offer-walk">{`${fmtKm(km)} · ${tt('{0} мин жаяу', [walk])}`}</Text> : null}
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: z(8) }}>
        {btn(t('Бағыт'), onDirections, 'offer-directions', !canGo)}
        {btn(t('Қоңырау шалу'), onCall, 'offer-contact')}
      </View>
    </Card>
  );
}

/** «Шарттар» (900:4673): аккордеон — бөлік тақырыбы 15 semibold, p16, оң жақта «−/+» 20 semibold ink3; ашылғаны 14/20 ink2 (px16 pb16); арасы 1px line.
 *  Бәрі жабық тұрады; жоғарыдағы «14 күн ішінде қайтара аласыз» жолы басылса, бет біріншісін ашады (open / onOpen). */
export function Accordion({ items, open, onOpen }: { items: { title: string; body: ReactNode }[]; open: number; onOpen: (i: number) => void }) {
  const { c } = useTheme();
  const z = useZ();
  return (
    <Card testID="offer-terms">
      {items.map((it, i) => (
        <View key={it.title}>
          {i ? <View style={{ height: 1, marginHorizontal: z(16), backgroundColor: c.cellLine }} /> : null}
          <Pressable testID={`terms-${i}`} accessibilityRole="button" accessibilityState={{ expanded: open === i }} onPress={() => onOpen(open === i ? -1 : i)} scaleTo={1} feedback="selection"
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: z(56), paddingHorizontal: z(16) }}>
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

/** «<мекеме>-нің басқа пакеттері»: 200 ені, жазылым карточкасының шағын түрі — ақ, бұрышы 18, фото 120 шетіне дейін, астыңғы бұрыштары тік;
 *  атауы 15 semibold, бағасы 15 bold + жеңілдік (successSoft, 12). Тауар аты алынды: сыймай, «Латте +…» болып қиылатын (Патша, 2026-12-28). */
export function VenuePacks({ list }: { list: OfferVM[] }) {
  const { c, scheme } = useTheme();
  const z = useZ();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -z(20), marginTop: -z(12), marginBottom: -z(24) }} contentContainerStyle={{ gap: z(12), paddingHorizontal: z(20), paddingTop: z(12), paddingBottom: z(24) }}>
      {list.map((o) => (
        <Pressable key={o.slug} testID={`mini-${o.slug}`} accessibilityLabel={`${o.name}. ${money(o.price)}`} scaleTo={0.98}
          onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } })} style={{ width: z(200), borderRadius: z(TILE_R), backgroundColor: c.dSurface, boxShadow: cardShadow(scheme) }}>
          <View style={{ height: z(120), borderTopLeftRadius: z(TILE_R), borderTopRightRadius: z(TILE_R), overflow: 'hidden', backgroundColor: c[photoBg[o.kind]] }}>
            {o.photo ? <Image source={{ uri: o.photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
          </View>
          <View style={{ paddingHorizontal: z(12), paddingTop: z(10), paddingBottom: z(12), gap: z(3) }}>
            <Text exact size={15} weight="semibold" tracking={0} numberOfLines={1}>{o.name}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: z(6) }}>
              <Text exact size={15} lineHeight={20} weight="bold" tracking={0} numberOfLines={1} style={{ flexShrink: 1 }}>{money(o.price)}</Text>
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

/** «Сұрағыңыз бар ма?» (900:4723): ақ, r18, биіктігі 64; 15 semibold + 13 ink2, «›» 20 semibold ink3 */
export function HelpCard({ onPress }: { onPress: () => void }) {
  const { t } = useT();
  const z = useZ();
  return (
    <View style={{ paddingTop: z(20) }}>
      <Pressable testID="offer-help" accessibilityRole="button" onPress={onPress} scaleTo={0.98}>
        <Card style={{ minHeight: z(64), paddingHorizontal: z(16), paddingVertical: z(12), flexDirection: 'row', alignItems: 'center', gap: z(12) }}>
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
