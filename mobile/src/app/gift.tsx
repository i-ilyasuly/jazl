// Duet 2 · 18 «Сыйлық жасау» (Figma 883:16658, түнгі 883:16880): көк сыйлық карточкасы (фото 52, «Тойымды · 4 донер», «мекеме · 30 күн», баға,
// ішінде ақ құттықтау өрісі), «Кімге» — «Нөмір / Telegram / Сілтеме» қойындылары, нөмір өрісі (көк жиек), табылса — жасыл «Әсем Т. · Medeo-да бар ·
// хабарлама барады» ✓; «Құттықтау» + «34 / 120» және дайын жазулар (чиптер); баптаулар: «Атымды жасыру», «Бірнеше адамға сыйлау ›» (1–50);
// төменде «Әсемге сыйлау · 6 000 ₸» және «Әсем 25 желтоқсанға дейін қабылдамаса, пакет сізге қайтады».
// Figma-дағы «Контактілер» қойындысы — телефон кітабына рұқсат пен жаңа APK керек (Патша шешеді), сондықтан орнында Telegram (@username) тұр.
// Ұсыныссыз ашылса (басты беттегі жарнамадан) — алдымен сыйлайтын ұсынысты таңдау тізімі.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';

import { api } from '@/api';
import { useCatalog, useCatalogModel } from '@/catalog/api';
import { isOfferSaleExpired, isOfferSoldOut, unitWord } from '@/catalog/model';
import { photoBg } from '@/catalog/OfferCard';
import { money, useT } from '@/i18n';
import { withFeature } from '@/lib/features';
import { dativeKk } from '@/lib/kk';
import { fmtNational, nationalDigits } from '@/lib/phone';
import { sizesOf } from '@/offer/sizes';
import { dayTo } from '@/packs/time';
import { Toggle } from '@/profile/Toggle';
import { BigButton, Card, Page, st } from '@/profile/ui';
import { BuySheet } from '@/purchase/BuySheet';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Segmented } from '@/ui/primitives/Controls';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';

type Mode = 'phone' | 'user' | 'link';
type Look = { state: 'idle' | 'busy' } | { state: 'found'; name: string | null; phone: string } | { state: 'none'; phone: string } | { state: 'error' };
const web = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;
/** «+7» өрістің сыртында: 11 таңба (7/8 басталған) болса — ел коды алынады; 7xx… жергілікті нөмір өзгеріссіз */
const fmt = fmtNational;
/** Сыйлық қабылданбаса қайтатын күн (сервер: GIFT_DAYS = 7, бірнеше адамға — 30) */
const GIFT_DAYS = 7, BULK_GIFT_DAYS = 30;
/** Дайын құттықтаулар (чиптер) */
const PRESETS = ['Туған күніңмен!', 'Рақмет!', 'Жай ғана 🙂'];

export default withFeature('gifts', Gift);

function Gift() {
  const { slug, units } = useLocalSearchParams<{ slug?: string; units?: string }>();
  return slug ? <GiftForm slug={slug} units={Number(units) || 0} /> : <PickOffer />;
}

function PickOffer() {
  const { c } = useTheme();
  const { t } = useT();
  const { model } = useCatalogModel();
  return (
    <Page title={t('Сыйлық жасау')} testID="gift-pick">
      <Text size={15} color="ink2" style={{ paddingHorizontal: 8 }}>{t('Қай ұсынысты сыйлайсыз?')}</Text>
      <Card style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
        {(model?.offers ?? []).slice(0, 40).map((o, i, a) => (
          <Pressable key={o.slug} testID={`gift-pick-${o.slug}`} onPress={() => router.setParams({ slug: o.slug, units: String(o.units) })} scaleTo={0.99}
            style={[s.pickRow, i < a.length - 1 ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line } : null]}>
            <View style={[s.pic, { backgroundColor: c[photoBg[o.kind]] }]}>{o.photo ? <Image source={{ uri: o.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={15} weight="semibold" numberOfLines={1}>{o.name}</Text>
              <Text size={13} color="ink2" numberOfLines={1}>{o.venueName}</Text>
            </View>
            <Text size={15} weight="bold">{money(o.price)}</Text>
          </Pressable>
        ))}
      </Card>
    </Page>
  );
}

function GiftForm({ slug, units }: { slug: string; units: number }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const cat = useCatalog();
  const { model } = useCatalogModel();
  const raw = cat.data?.offers.find((o) => o.slug === slug);
  const vm = model?.offers.find((o) => o.slug === slug);
  const sizes = useMemo(() => sizesOf(raw), [raw]);
  const size = sizes.find((x) => x.units === units) ?? sizes[0];
  const [mode, setMode] = useState<Mode>('phone');
  const [phone, setPhone] = useState('');
  const [user, setUser] = useState('');
  const [msg, setMsg] = useState('');
  const [anon, setAnon] = useState(false);
  const [count, setCount] = useState(1);
  const [focus, setFocus] = useState(false);
  const [res, setRes] = useState<{ phone: string; look: Look } | null>(null);
  const [buy, setBuy] = useState(false);
  const [now] = useState(() => Date.now());

  // Нөмір толық терілгенде — Medeo-дан іздеу (тек аты мен тегінің бас әрпі; тәулігіне 30 іздеу — серверде)
  const want = mode === 'phone' && phone.length === 10 && count === 1;
  useEffect(() => {
    if (!want) return;
    let alive = true;
    const id = setTimeout(() => {
      api.post<{ found: boolean; name?: string | null; phone: string }>('/v1/gifts/lookup', { phone: `+7${phone}` })
        .then((r) => { if (alive) setRes({ phone, look: r.found ? { state: 'found', name: r.name ?? null, phone: r.phone } : { state: 'none', phone: r.phone } }); })
        .catch(() => { if (alive) setRes({ phone, look: { state: 'error' } }); });
    }, 300);
    return () => { alive = false; clearTimeout(id); };
  }, [phone, want]);
  const look: Look = !want ? { state: 'idle' } : res?.phone === phone ? res.look : { state: 'busy' };

  if (!raw || !vm || !size || raw.status !== 'active' || isOfferSaleExpired(raw) || isOfferSoldOut(raw)) {
    return (
      <Page title={t('Сыйлық жасау')}>
        <View style={{ paddingVertical: z(32), gap: z(8), alignItems: 'center' }} testID="gift-unavailable">
          <Text type="h3" align="center">{t('Ұсыныс уақытша қолжетімсіз')}</Text>
          <Text type="body" color="ink2" align="center">{t('Бұл пакетті дәл қазір сыйлау мүмкін емес.')}</Text>
        </View>
      </Page>
    );
  }
  const many = count > 1;
  const userOk = /^@?[A-Za-z0-9_]{4,32}$/.test(user);
  const toPhone = mode === 'phone' && !many && phone.length === 10 ? `+7${phone}` : undefined;
  const toUsername = mode === 'user' && !many && userOk ? user.replace(/^@/, '') : undefined;
  const ready = many || mode === 'link' || (mode === 'phone' ? phone.length === 0 || look.state === 'found' || look.state === 'none' || look.state === 'error' : user.length === 0 || userOk);
  const total = size.price * count;
  const who = !many && mode === 'phone' && look.state === 'found' && look.name ? look.name.split(' ')[0] : null;
  const dat = who && lang === 'kk' ? dativeKk(who) : null; // барыс септігі тек қазақшада
  const cta = many ? tt('{0} адамға сыйлау · {1}', [count, money(total)])
    : dat ? `${tt('{0} сыйлау', [dat])} · ${money(total)}`
    : who ? `${tt('{0} — сыйлау', [who])} · ${money(total)}`
    : `${t('Сілтеме жасау')} · ${money(total)}`;
  const until = dayTo(new Date(now + (many ? BULK_GIFT_DAYS : GIFT_DAYS) * 86_400_000), lang);
  const note = many ? tt('Сілтемелер {0} дейін қабылданбаса, пакеттер сізге қайтады', [until])
    : tt('{0} {1} дейін қабылдамаса, пакет сізге қайтады', [who ?? t('Алушы'), until]);
  const head = `${vm.name} · ${size.units} ${unitWord(raw.unitName, size.units, lang)}`;
  const onAccent = { color: c.dOnAccent };

  return (
    <Page title={t('Сыйлық жасау')} top={8} gap={14} testID="gift-page" bottom={<>
      <BigButton testID="gift-submit" title={cta} disabled={!ready} onPress={() => setBuy(true)} />
      <Text type="caption" color="ink2" align="center" testID="gift-note">{note}</Text>
    </>}>
      {/* Сыйлық карточкасы: көк, ішінде құттықтау өрісі */}
      <View style={[s.card, { backgroundColor: c.accent, borderRadius: z(24), paddingHorizontal: z(18), paddingVertical: z(14), gap: z(12) }]} testID="gift-card">
        <View style={[st.nav, { gap: z(12) }]}>
          <View style={[s.pic, { width: z(52), height: z(52), borderRadius: z(14), backgroundColor: c[photoBg[vm.kind]] }]}>{vm.photo ? <Image source={{ uri: vm.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
          <View style={{ flex: 1, gap: z(2) }}>
            <Text type="bodyStrong" style={onAccent} numberOfLines={1}>{head}</Text>
            <Text type="caption" style={[onAccent, { opacity: 0.8 }]} numberOfLines={1}>{`${vm.venueName} · ${tt('{0} күн', [raw.validDays])}`}</Text>
          </View>
          <Text type="price" style={onAccent}>{money(size.price)}</Text>
        </View>
        <View style={{ backgroundColor: c.elevated, borderRadius: z(16), paddingHorizontal: z(14), paddingVertical: z(12) }}>
          <TextInput testID="gift-msg" value={msg} onChangeText={setMsg} maxLength={120} multiline placeholder={t('Құттықтау жазыңыз')} placeholderTextColor={c.ink3}
            accessibilityLabel={t('Құттықтау')} style={[s.msg, { color: c.ink, fontSize: z(15), lineHeight: z(22) }, web]} />
        </View>
      </View>

      {!many ? (
        <View style={{ gap: z(10) }}>
          <Text type="bodyStrong">{t('Кімге')}</Text>
          <Segmented<Mode> variant="box" value={mode} onChange={setMode}
            items={[{ key: 'phone', label: t('Нөмір') }, { key: 'user', label: 'Telegram' }, { key: 'link', label: t('Сілтеме') }]} />
          {mode === 'link' ? (
            <View style={[s.info, { backgroundColor: c.dSurface, borderRadius: z(16), paddingHorizontal: z(14), paddingVertical: z(12) }]} testID="gift-link-info">
              <Icon name="share" size={z(18)} color="ink2" />
              <Text type="caption" color="ink2" style={{ flex: 1 }}>{t('Төлегеннен кейін сілтеме жасалады — оны кез келген адамға жібере аласыз.')}</Text>
            </View>
          ) : (
            <View style={[s.field, { backgroundColor: c.dSurface, borderRadius: z(16), paddingHorizontal: z(16), paddingVertical: z(14), gap: z(8), borderColor: focus || (mode === 'phone' ? phone : user) ? c.accent : 'transparent' }]}>
              {mode === 'phone' ? (
                <>
                  <Text type="bodyL" color="ink2">+7</Text>
                  <TextInput testID="gift-phone" value={fmt(phone)} onChangeText={(v) => setPhone(nationalDigits(v, phone))} keyboardType="phone-pad" placeholder="7__ ___ __ __" placeholderTextColor={c.ink3}
                    onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} accessibilityLabel={t('Телефон нөмірі')} style={[s.input, { color: c.ink, fontSize: z(17), lineHeight: z(24) }, web]} />
                </>
              ) : (
                <TextInput testID="gift-user" value={user} onChangeText={(v) => setUser(v.trim())} autoCapitalize="none" autoCorrect={false} placeholder="@username" placeholderTextColor={c.ink3}
                  onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} accessibilityLabel="Telegram username" style={[s.input, { color: c.ink, fontSize: z(17), lineHeight: z(24) }, web]} maxLength={33} />
              )}
              {(mode === 'phone' ? phone : user) ? (
                <Pressable accessibilityLabel={t('Тазалау')} hitSlop={12} onPress={() => (mode === 'phone' ? setPhone('') : setUser(''))}><Icon name="clear" size={z(14)} color="ink3" /></Pressable>
              ) : null}
            </View>
          )}
          {mode === 'phone' && look.state === 'found' ? (
            <View style={[s.found, { backgroundColor: c.successSoft, borderRadius: z(16), paddingHorizontal: z(14), paddingVertical: z(12), gap: z(12) }]} testID="gift-found">
              <View style={[s.ava, { width: z(40), height: z(40), borderRadius: z(20), backgroundColor: c.success }]}>
                <Text type="bodyStrong" color="dOnAccent">{(look.name ?? 'M').slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1, gap: z(2) }}>
                <Text type="bodyStrong" numberOfLines={1}>{look.name ?? t('Medeo клиенті')}</Text>
                <Text type="caption" color="ink2" numberOfLines={1}>{t('Medeo-да бар · хабарлама барады')}</Text>
              </View>
              <Icon name="gCheck" size={z(18)} color="success" />
            </View>
          ) : mode === 'phone' && look.state === 'none' ? (
            <View style={[s.found, { backgroundColor: c.dSurface, borderRadius: z(16), paddingHorizontal: z(14), paddingVertical: z(12), gap: z(12) }]} testID="gift-none">
              <View style={[s.ava, { width: z(40), height: z(40), borderRadius: z(20), backgroundColor: c.surface2 }]}><Icon name="search" size={z(18)} color="ink2" /></View>
              <View style={{ flex: 1, gap: z(2) }}>
                <Text type="bodyStrong">{t('Medeo-да табылмады')}</Text>
                <Text type="caption" color="ink2">{t('Сыйлықты сілтемемен жібересіз — алушы оны ашып, тіркеліп қабылдайды.')}</Text>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={{ gap: z(10) }}>
        <View style={[st.nav, { justifyContent: 'space-between' }]}>
          <Text type="bodyStrong">{t('Құттықтау')}</Text>
          <Text type="caption" color="ink3" testID="gift-msg-count">{`${msg.length} / 120`}</Text>
        </View>
        <View style={[st.nav, { gap: z(8), flexWrap: 'wrap' }]}>
          {PRESETS.map((p, i) => {
            const on = msg.trim().startsWith(t(p));
            return (
              <Pressable key={p} testID={`gift-preset-${i}`} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setMsg(t(p))}
                style={{ backgroundColor: on ? c.accent : c.dSurface, borderRadius: 999, paddingHorizontal: z(12), paddingVertical: z(7) }}>
                <Text type="caption" color={on ? 'dOnAccent' : 'ink2'}>{t(p)}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ backgroundColor: c.dSurface, borderRadius: z(24), overflow: 'hidden' }}>
        <View style={[st.nav, { paddingHorizontal: z(16), paddingVertical: z(12), gap: z(12), borderBottomWidth: 1, borderBottomColor: c.line }]}>
          <View style={{ flex: 1, gap: z(2) }}>
            <Text type="body">{t('Атымды жасыру')}</Text>
            <Text type="caption" color="ink2">{t('Алушы кімнен екенін көрмейді')}</Text>
          </View>
          <Toggle testID="gift-anon" label={t('Атымды жасыру')} value={anon} onChange={setAnon} />
        </View>
        {many ? (
          <View style={[st.nav, { paddingHorizontal: z(16), paddingVertical: z(10), gap: z(10) }]}>
            <View style={{ flex: 1, gap: z(2) }}>
              <Text type="body">{t('Бірнеше адамға сыйлау')}</Text>
              <Text type="caption" color="ink2">{t('Әр адамға жеке сілтеме · 50-ге дейін')}</Text>
            </View>
            <Pressable testID="gift-minus" accessibilityLabel={t('Азайту')} onPress={() => setCount(count - 1)} style={[s.step, { width: z(36), height: z(36), borderRadius: z(18), backgroundColor: c.surface2 }]}><Text type="bodyL">−</Text></Pressable>
            <Text type="bodyStrong" style={{ minWidth: z(22), textAlign: 'center' }} testID="gift-count">{String(count)}</Text>
            <Pressable testID="gift-plus" accessibilityLabel={t('Көбейту')} disabled={count >= 50} onPress={() => setCount(count + 1)} style={[s.step, { width: z(36), height: z(36), borderRadius: z(18), backgroundColor: c.surface2, opacity: count >= 50 ? 0.4 : 1 }]}><Icon name="plus" size={z(18)} /></Pressable>
          </View>
        ) : (
          <Pressable testID="gift-many" accessibilityRole="button" onPress={() => setCount(2)} scaleTo={0.99} style={[st.nav, { paddingHorizontal: z(16), paddingVertical: z(14) }]}>
            <Text type="body" style={{ flex: 1 }}>{t('Бірнеше адамға сыйлау')}</Text>
            <Text type="bodyL" color="ink3">›</Text>
          </Pressable>
        )}
      </View>
      <BuySheet open={buy} onClose={() => setBuy(false)}
        offer={{ slug, name: vm.name, venueName: vm.venueName, kind: raw.kind, photo: vm.photo, validDays: raw.validDays, qtyWord: unitWord(raw.unitName, size.units, lang), installment: null }}
        size={{ units: size.units, price: total, old: size.old * count }}
        gift={{ message: msg.trim() || undefined, anonymous: anon, toPhone, toUsername, ...(many ? { count } : {}) }} />
    </Page>
  );
}

const s = StyleSheet.create({
  card: { overflow: 'hidden' },
  pic: { overflow: 'hidden' },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  field: { borderWidth: 1.5, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.medium, padding: 0 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  found: { flexDirection: 'row', alignItems: 'center' },
  ava: { alignItems: 'center', justifyContent: 'center' },
  msg: { fontFamily: fonts.regular, padding: 0, minHeight: 22, textAlignVertical: 'top' },
  step: { alignItems: 'center', justifyContent: 'center' },
});
