// Duet 2 · 27 Сканер (Figma «27 · Таңдалған нұсқалар (кодқа)», 15.12; қараңғысы — сол токендермен):
//  v3-f 916:5396 — камераға рұқсат (сканер ішінде, толық экран): дөңгелек 84 (ақ 12%) + камера 40, «Камераға рұқсат беріңіз» 24 Bold,
//        түсіндірме 15/22 ақ 72%, 8 бос, «Рұқсат беру» (accent 52), «Кодты қолмен енгізу» 15 Semibold ақ;
//  v3-g 916:5450 — камера өшірулі: сол үлгі + жол «Баптаулар › Medeo › Камера» (чиптер ақ 12%, 13 Semibold), «Баптауларды ашу»;
//  v3-h 916:5522 — кодты қолмен енгізу: 22 Semibold, 14/20 ink2, 4 ұяшық 50×58 (dSurface, 1 px line, бұрыш 12; белсендісі 2 px accent +
//        2×24 курсор), пакет жолы (dSurface, бұрыш 14), «Растау» (4 таңба толғанша 45%);
//  v3-i 916:5606 — QR оқылмады: тақырып жолы (warningSoft 52 + «!» 26) + 3 кеңес (dSurface 18, белгіше 36 surface2) + 2 батырма;
//  v3-j 916:5712 — басқа мекеменің QR-ы: accentSoft 52 + дүкен, сол мекеменің ұсынысы (карточка), «{мекеме} ұсыныстары», «Қайта сканерлеу»;
//  v3-k 916:5798 — пакет таусылды: successSoft 52 + ✓, «Сол пакетті қайта алу» (accentSoft 18), «Қайта алу · баға», «Бүгін бөлек төлеймін».
// Барлық парақ: фон var(--bg) (dBg), бұрыш 28, ішкі шегініс 20, аралық 16.
import { Image } from 'expo-image';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useCatalog, useCatalogModel } from '@/catalog/api';
import { isOfferSaleExpired, isOfferSoldOut } from '@/catalog/model';
import { photoBg } from '@/catalog/OfferCard';
import { money, useT } from '@/i18n';
import { useFeature } from '@/lib/features';
import { haptic } from '@/lib/haptics';
import { sizesOf, type OfferSize } from '@/offer/sizes';
import { BigButton } from '@/profile/ui';
import { Bang, Tick } from '@/purchase/BuySheet';
import { useBonus } from '@/purchase/api';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/primitives/Icon';
import type { IconName } from '@/ui/primitives/iconData';
import { useShake } from '@/ui/motion/motionHooks';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';
import type { PackVM } from './view';
import { alpha, fixed } from '@/theme/tokens';

const WHITE = fixed.white;
/** v3-f/g фоны (Figma #0F0F12 — жарықта да, қараңғыда да камера экраны) */
export const PERM_BG = fixed.cameraBg;
const KIND_ICON = { food: 'burger', coffee: 'cup', hair: 'scissors' } as const;

/** Қазақша ілік септік жалғауы (Figma «Бұл Tasty-дің QR-ы»): соңғы дыбыс пен соңғы дауысты бойынша -ның/-нің/-дың/-дің/-тың/-тің */
export function genKk(word: string): string {
  const w = word.trim().toLowerCase();
  const last = w.slice(-1);
  const vowels = `аәеиоөұүыіэюяaeiouyäöü`;
  const back = `аоұыуяюaou`;
  let soft = false;
  for (let i = w.length - 1; i >= 0; i--) {
    if (vowels.includes(w[i])) { soft = !back.includes(w[i]); break; }
  }
  const ing = soft ? `ің` : `ың`;
  if (vowels.includes(last)) return `н${ing}`;
  if (`лрмнңжзйуwlrmnjz`.includes(last)) return `д${ing}`;
  return `т${ing}`;
}

/** v3-f / v3-g: камерасыз сканер (толық экран #0F0F12, ✕ және ? жоғарыда қалады — оларды сканер өзі салады) */
export function PermBody({ denied, onAllow, onSettings, onCode }: { denied: boolean; onAllow: () => void; onSettings: () => void; onCode: () => void }) {
  const { t } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  return (
    <View style={{ paddingHorizontal: z(32), gap: z(16), alignItems: 'center' }} testID={denied ? 'perm-off' : 'perm-ask'}>
      <View style={{ width: z(84), height: z(84), borderRadius: 999, backgroundColor: alpha(fixed.white, 0.12), alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="gCamera" size={z(40)} color="onAccent" />
      </View>
      <Text exact size={24} weight="bold" tracking={0} align="center" accessibilityRole="header" style={{ color: WHITE }}>{denied ? t('Камера өшірулі тұр') : t('Камераға рұқсат беріңіз')}</Text>
      <Text exact size={15} lineHeight={22} tracking={0} align="center" style={{ color: alpha(fixed.white, 0.72) }}>
        {denied ? t('Medeo-ға камера рұқсаты берілмеген. Баптаулардан бір қосқышты қосыңыз да, осында ораласыз.') : t('Кассадағы QR-ды оқу үшін ғана керек. Суретке түсірмейміз, ештеңе сақтамаймыз.')}
      </Text>
      {denied ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(6), flexWrap: 'wrap', justifyContent: 'center' }} testID="perm-path">
          {[t('Баптаулар'), 'Medeo', t('Камера')].map((x, i) => (
            <View key={x} style={{ flexDirection: 'row', alignItems: 'center', gap: z(6) }}>
              {i > 0 ? <Text exact size={15} weight="semibold" tracking={0} style={{ color: alpha(fixed.white, 0.72) }}>›</Text> : null}
              <View style={{ backgroundColor: alpha(fixed.white, 0.12), borderRadius: 999, paddingHorizontal: z(10), paddingVertical: z(6) }}>
                <Text exact size={13} weight="semibold" tracking={0} style={{ color: WHITE }}>{x}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ height: z(8) }} />
      <View style={{ alignSelf: 'stretch' }}>
        <BigButton testID="perm-main" tone="stage" title={denied ? t('Баптауларды ашу') : t('Рұқсат беру')} onPress={denied ? onSettings : onAllow} />
      </View>
      <Pressable testID="perm-code" accessibilityRole="button" onPress={onCode} hitSlop={8}>
        <Text exact size={15} weight="semibold" tracking={0} style={{ color: WHITE }}>{t('Кодты қолмен енгізу')}</Text>
      </Pressable>
    </View>
  );
}

/** Парақ тақырыбы (v3-i/j/k): дөңгелек 52 + белгіше 26, аралық 14; 20 Semibold + 14/20 ink2 */
export function Head({ bg, icon, title, sub }: { bg: ColorName; icon: ReactNode; title: string; sub?: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(14) }}>
      <View style={{ width: z(52), height: z(52), borderRadius: 999, backgroundColor: c[bg], alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <View style={{ flex: 1, gap: z(2) }}>
        <Text exact size={20} weight="semibold" tracking={0} accessibilityRole="header">{title}</Text>
        {sub ? <Text exact size={14} lineHeight={20} tracking={0} color="ink2">{sub}</Text> : null}
      </View>
    </View>
  );
}

/** Мәтінді сілтеме-батырма (Figma: 15 Semibold, ортада) */
function Link({ title, onPress, color = 'accent', testID }: { title: string; onPress: () => void; color?: ColorName; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} hitSlop={8} style={{ alignSelf: 'center' }}>
      <Text exact size={15} weight="semibold" tracking={0} color={color} align="center">{title}</Text>
    </Pressable>
  );
}

/** v3-i және басқа қателер: тақырып жолы, керек болса 3 кеңес, «Қайта сканерлеу» + «Кодты қолмен енгізу» */
export function FailBody({ title, text, icon, tone, tips, hideCode, onScan, onCode }: { title: string; text: string; icon?: IconName; tone: 'warning' | 'info'; tips?: boolean; hideCode?: boolean; onScan: () => void; onCode: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const fg: ColorName = tone === 'info' ? 'accent' : 'warning';
  const TIPS: [IconName, string][] = [
    ['gSun', t('Фонарьды қосыңыз немесе жарыққа жақындаңыз')],
    ['phone', t('Телефонды QR-ға 15–20 см жақындатыңыз')],
    ['gRenew', t('Кассирден QR-ды жаңартуын сұраңыз')],
  ];
  return (
    <View style={{ gap: z(16) }} testID={tips ? 'scan-fail' : 'scan-msg'}>
      <Head bg={tone === 'info' ? 'well' : 'warningSoft'} title={title} sub={text}
        icon={icon ? <Icon name={icon} size={z(26)} color={fg} /> : <Bang size={z(26)} color={fg} />} />
      {tips ? (
        <View style={{ backgroundColor: c.dSurface, borderRadius: z(18), padding: z(14), gap: z(12) }} testID="scan-tips">
          {TIPS.map(([ic, x]) => (
            <View key={ic} style={{ flexDirection: 'row', alignItems: 'center', gap: z(12) }}>
              <View style={{ width: z(36), height: z(36), borderRadius: 999, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}><Icon name={ic} size={z(18)} color="ink" /></View>
              <Text exact size={14} lineHeight={20} weight="medium" tracking={0} style={{ flex: 1 }}>{x}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ gap: z(10) }}>
        <BigButton testID="msg-main" title={t('Қайта сканерлеу')} onPress={onScan} />
        {hideCode ? null : <BigButton testID="msg-second" tone="soft" title={t('Кодты қолмен енгізу')} onPress={onCode} />}
      </View>
    </View>
  );
}

/** v3-j: басқа мекеменің QR-ы, ол мекемеде пакет жоқ. mine — таңдалған пакет басқа мекемеде болса («{пакет} тек {мекеме}-де жарайды») */
export function OtherBody({ venue, mine, onOffer, onVenue, onScan }: { venue: { slug: string; name: string }; mine: PackVM | null; onOffer: (slug: string) => void; onVenue: () => void; onScan: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { model } = useCatalogModel();
  const offer = model?.offers.find((o) => o.venueSlug === venue.slug) ?? null;
  const sub = [t('Бұл мекемеде белсенді пакетіңіз жоқ.'), mine?.venueName ? tt('{0} тек {1}-де жарайды.', [mine.name, mine.venueName]) : null].filter(Boolean).join(' ');
  return (
    <View style={{ gap: z(16) }} testID="scan-other">
      <Head bg="well" icon={<Icon name="gStore" size={z(26)} color="accent" />} title={tt('Бұл {0}-{1} QR-ы', [venue.name, genKk(venue.name)])} sub={sub} />
      {offer ? (
        <Pressable testID="other-offer" accessibilityRole="button" onPress={() => onOffer(offer.slug)} scaleTo={0.98}
          style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), backgroundColor: c.dSurface, borderRadius: z(18), padding: z(12) }}>
          <View style={{ width: z(52), height: z(52), borderRadius: z(12), overflow: 'hidden', backgroundColor: c[photoBg[offer.kind]], alignItems: 'center', justifyContent: 'center' }}>
            {offer.photo ? <Image source={{ uri: offer.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Icon name={KIND_ICON[offer.kind]} size={z(26)} color="ink" />}
          </View>
          <View style={{ flex: 1, gap: z(2) }}>
            <Text exact size={15} weight="semibold" tracking={0} numberOfLines={1}>{`${offer.name} · ${offer.unitsText}`}</Text>
            <Text exact size={13} tracking={0} color="ink2" numberOfLines={1}>{offer.oldPrice > offer.price ? tt('{0} · бөлек алсаңыз {1}', [money(offer.price), money(offer.oldPrice)]) : money(offer.price)}</Text>
          </View>
          <Text exact size={14} weight="semibold" tracking={0} color="accent">{`${t('Көру')} ›`}</Text>
        </Pressable>
      ) : null}
      <BigButton testID="other-venue" title={tt('{0} ұсыныстары', [venue.name])} onPress={onVenue} />
      <Link testID="other-scan" title={t('Қайта сканерлеу')} onPress={onScan} />
    </View>
  );
}

/** Таңдалған пакет басқа мекемеде, ал осы мекемеде де пакет бар: сол пакетпен төлеуді ұсынамыз (v3-j үлгісімен) */
export function AltBody({ venue, alt, onPay, onScan }: { venue: string; alt: PackVM; onPay: () => void; onScan: () => void }) {
  const { t, tt } = useT();
  const k = usePageScale();
  return (
    <View style={{ gap: sc(16, k) }} testID="scan-alt">
      <Head bg="warningSoft" icon={<Icon name="gStore" size={sc(26, k)} color="warning" />} title={t('Бұл QR басқа мекеменікі')}
        sub={tt('Бұл QR {0} кассасынан. Сізде {0}-та «{1}» пакеті бар — сол пакетпен төлейсіз бе?', [venue, alt.name])} />
      <BigButton testID="alt-pay" title={tt('{0}мен төлеу', [alt.name])} onPress={onPay} />
      <Link testID="alt-scan" title={t('Қайта сканерлеу')} onPress={onScan} />
    </View>
  );
}

/** v3-k: осы мекемедегі пакет таусылды → сол пакетті қайта алу (төлем парағы) немесе бүгін бөлек төлеу */
export function EmptyBody({ vm, onBuy, onSkip }: { vm: PackVM; onBuy: (size: OfferSize, validDays: number) => void; onSkip: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const cat = useCatalog();
  const raw = cat.data?.offers.find((o) => o.slug === vm.pack.offerSlug);
  const sizes = sizesOf(raw);
  const bought = Math.max(1, vm.pack.unitsTotal - (vm.pack.carriedIn ?? 0));
  const size = sizes.find((x) => x.units === bought) ?? sizes.find((x) => x.units === vm.pack.unitsTotal) ?? sizes[0];
  const bonusOn = useFeature('bonus');
  const bonus = useBonus(vm.pack.offerSlug);
  const usable = bonusOn && size ? Math.min(bonus.data?.usable ?? 0, size.price) : 0;
  const total = vm.pack.unitsTotal;
  const saved = raw ? Math.max(0, raw.regularUnitPrice * total - (vm.pack.valueTotal ?? vm.pack.pricePaid)) : 0;
  const can = Boolean(raw && raw.status === 'active' && !isOfferSaleExpired(raw) && !isOfferSoldOut(raw) && size);
  const sub = [tt('{0} {1} бәрін алдыңыз.', [total, vm.unitWord(total)]), saved > 0 ? tt('Бөлек алғаннан {0} үнемдедіңіз.', [money(saved)]) : null].filter(Boolean).join(' ');
  return (
    <View style={{ gap: z(16) }} testID="scan-empty">
      <Head bg="successSoft" icon={<Tick size={z(26)} color="success" />} title={tt('{0} пакеті таусылды', [vm.name])} sub={sub} />
      {can && size && raw ? (
        <>
          <View style={{ backgroundColor: c.well, borderRadius: z(18), padding: z(16), gap: z(10) }} testID="empty-rebuy">
            <View style={{ flexDirection: 'row', gap: z(8) }}>
              <Text exact size={15} weight="semibold" tracking={0} color="accentInk" style={{ flex: 1 }}>{t('Сол пакетті қайта алу')}</Text>
              <Text exact size={15} weight="semibold" tracking={0} color="accentInk">{money(size.price)}</Text>
            </View>
            <Text exact size={13} lineHeight={18} tracking={0} color="accentInk">
              {[`${size.units} ${vm.unitWord(size.units)}`, tt('{0} күн', [raw.validDays]), usable > 0 ? tt('Medeo бонусы {0} бірден қолданылады', [money(usable)]) : null].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <BigButton testID="empty-buy" title={`${t('Қайта алу')} · ${money(size.price)}`} onPress={() => onBuy(size, raw.validDays)} />
        </>
      ) : null}
      <Link testID="empty-skip" title={t('Бүгін бөлек төлеймін')} color="ink2" onPress={onSkip} />
    </View>
  );
}

/** v3-h: 4 таңбалы код. Ұяшыққа басқанда жасырын өріс фокусталады; «Растау» 4 таңба толғанда ғана белсенді */
export function CodeBody({ pack, onCode }: { pack: PackVM | null; onCode: (code: string) => Promise<string | null> }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shake = useShake();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const submit = async () => {
    if (code.length !== 4 || busy) return;
    setBusy(true); setErr(null);
    const e = await onCode(code);
    setBusy(false);
    if (e) { haptic.error(); shake.run(); setErr(e); setCode(''); input.current?.focus(); }
  };
  return (
    <View style={{ gap: z(16) }} testID="code-sheet">
      <View style={{ gap: z(6) }}>
        <Text exact size={22} weight="semibold" tracking={0} accessibilityRole="header">{t('Кассадағы кодты енгізіңіз')}</Text>
        <Text exact size={14} lineHeight={20} tracking={0} color="ink2">{t('QR-дың астында 4 таңбалы код жазылған. Оны кассир де айтып бере алады.')}</Text>
      </View>
      <Animated.View style={shake.style}>
        <Pressable accessible={false} onPress={() => input.current?.focus()} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {[0, 1, 2, 3].map((i) => {
            const on = i === Math.min(code.length, 3) && code.length < 4;
            return (
              <View key={i} testID={`code-cell-${i}`} style={{ width: z(50), height: z(58), borderRadius: z(12), backgroundColor: c.dSurface, borderWidth: on ? 2 : 1, borderColor: on ? c.accent : err ? c.dDanger : c.cellLine, alignItems: 'center', justifyContent: 'center' }}>
                {code[i] ? <Text exact size={24} weight="semibold" tracking={0}>{code[i]}</Text> : on ? <View style={{ width: 2, height: z(24), borderRadius: 1, backgroundColor: c.accent }} /> : null}
              </View>
            );
          })}
          <TextInput ref={input} testID="code-input" autoFocus value={code} editable={!busy} keyboardType="number-pad" maxLength={4} caretHidden
            accessibilityLabel={t('Кассадағы кодты енгізіңіз')} textContentType="oneTimeCode"
            onChangeText={(v) => { setErr(null); setCode(v.replace(/\D/g, '').slice(0, 4)); }} onSubmitEditing={() => void submit()}
            style={[StyleSheet.absoluteFill, { opacity: 0.011, color: 'transparent' }]} />
        </Pressable>
      </Animated.View>
      {err ? <Text exact size={14} lineHeight={20} tracking={0} color="dDanger" testID="code-err">{err}</Text> : null}
      {pack ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(10), backgroundColor: c.dSurface, borderRadius: z(14), padding: z(12) }} testID="code-pack">
          <Text exact size={14} weight="semibold" tracking={0} numberOfLines={1} style={{ flex: 1 }}>{[pack.name, pack.venueName].filter(Boolean).join(' · ')}</Text>
          <Text exact size={14} weight="medium" tracking={0} color="ink2">{tt('{0} / {1} қалды', [pack.pack.unitsLeft, pack.pack.unitsTotal])}</Text>
        </View>
      ) : null}
      <BigButton testID="code-ok" title={t('Растау')} disabled={code.length !== 4} busy={busy} onPress={() => void submit()} />
    </View>
  );
}
