// 20-G1 — Пакетті сыйлау (Figma 102:34 «Нөмір: табылды», 102:122 «табылмады»): ұсыныс карточкасы (фото 44, атауы, «мекеме · 30 күн», баға),
// «Телефон нөмірі / @username» қойындылары, «Кімге» өрісі (ақ, бұрыш 14, қара жиек) — нөмір толық терілген бойда Medeo-дан ізделеді:
// табылса — жасыл карточка «Әсем Т. · Medeo клиенті · +7 701 ••• •• 12» ✓, табылмаса — «Medeo-да табылмады», сыйлық сілтемемен кетеді.
// «Құттықтау жазуы (міндетті емес)», «Атымды жасыру» ауыстырғышы, «Неше адамға» (1–50), ескертпе, төменде «Әсемге сыйлау · 6 000 ₸» / «Сілтеме жасау».
// Ұсыныссыз ашылса (басты беттегі жарнамадан) — алдымен сыйлайтын ұсынысты таңдау тізімі.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';

import { api } from '@/api';
import { useCatalog, useCatalogModel } from '@/catalog/api';
import { photoBg } from '@/catalog/OfferCard';
import { money, useT } from '@/i18n';
import { sizesOf } from '@/offer/sizes';
import { Toggle } from '@/profile/Toggle';
import { BigButton, Card, Note, Page } from '@/profile/ui';
import { BuySheet } from '@/purchase/BuySheet';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Segmented } from '@/ui/Controls';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

type Mode = 'phone' | 'user';
type Look = { state: 'idle' | 'busy' } | { state: 'found'; name: string | null; phone: string } | { state: 'none'; phone: string } | { state: 'error' };
const web = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;
/** «+7» өрістің сыртында: 11 таңба (7/8 басталған) болса — ел коды алынады; 7xx… жергілікті нөмір өзгеріссіз */
const digits = (v: string) => { const d = v.replace(/\D/g, ''); return (d.length >= 11 && /^[78]/.test(d) ? d.slice(1) : d).slice(0, 10); };
const fmt = (d: string) => [d.slice(0, 3), d.slice(3, 6), d.slice(6, 8), d.slice(8, 10)].filter(Boolean).join(' ');

export default function Gift() {
  const { slug, units } = useLocalSearchParams<{ slug?: string; units?: string }>();
  return slug ? <GiftForm slug={slug} units={Number(units) || 0} /> : <PickOffer />;
}

function PickOffer() {
  const { c } = useTheme();
  const { t } = useT();
  const { model } = useCatalogModel();
  return (
    <Page title={t('Пакетті сыйлау')} testID="gift-pick">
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
  const { t, tt } = useT();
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
  const [res, setRes] = useState<{ phone: string; look: Look } | null>(null);
  const [buy, setBuy] = useState(false);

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

  if (!raw || !vm || !size) return <Page title={t('Пакетті сыйлау')}><View /></Page>;
  const userOk = /^@?[A-Za-z0-9_]{4,32}$/.test(user);
  const toPhone = mode === 'phone' && count === 1 && phone.length === 10 ? `+7${phone}` : undefined;
  const toUsername = mode === 'user' && count === 1 && userOk ? user.replace(/^@/, '') : undefined;
  const ready = count > 1 || (mode === 'phone' ? phone.length === 0 || look.state === 'found' || look.state === 'none' || look.state === 'error' : user.length === 0 || userOk);
  const total = size.price * count;
  const who = look.state === 'found' && look.name ? look.name.split(' ')[0] : null;
  const cta = count > 1 ? tt('{0} адамға сыйлау · {1}', [count, money(total)])
    : who ? `${tt('{0} — сыйлау', [who])} · ${money(total)}` : `${t('Сілтеме жасау')} · ${money(total)}`;

  return (
    <Page title={t('Пакетті сыйлау')} gap={10} testID="gift-page" bottom={<BigButton testID="gift-submit" title={cta} disabled={!ready} onPress={() => setBuy(true)} />}>
      <Card style={s.offer}>
        <View style={[s.pic, { backgroundColor: c[photoBg[vm.kind]] }]}>{vm.photo ? <Image source={{ uri: vm.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text size={16} weight="semibold" numberOfLines={1}>{`${vm.name} · ${size.units} ${vm.unitWord}`}</Text>
          <Text size={13} color="ink2" numberOfLines={1}>{`${vm.venueName} · ${tt('{0} күн', [raw.validDays])}`}</Text>
        </View>
        <Text size={16} weight="bold">{money(size.price)}</Text>
      </Card>
      {count === 1 ? (
        <>
          <Segmented<Mode> value={mode} onChange={setMode} items={[{ key: 'phone', label: t('Телефон нөмірі') }, { key: 'user', label: '@username' }]} />
          <Text size={14} weight="semibold" style={{ paddingLeft: 6 }}>{t('Кімге')}</Text>
          <View style={[s.field, { backgroundColor: c.surface, borderColor: (mode === 'phone' ? phone : user) ? c.ink : 'transparent' }]}>
            {mode === 'phone' ? (
              <>
                <Icon name="gPhone" size={18} color="ink3" />
                <Text size={17} weight="semibold">+7</Text>
                <TextInput testID="gift-phone" value={fmt(phone)} onChangeText={(v) => setPhone(digits(v))} keyboardType="phone-pad" placeholder="7__ ___ __ __" placeholderTextColor={c.ink3}
                  accessibilityLabel={t('Телефон нөмірі')} style={[s.input, { color: c.ink }, web]} maxLength={13} />
              </>
            ) : (
              <TextInput testID="gift-user" value={user} onChangeText={(v) => setUser(v.trim())} autoCapitalize="none" autoCorrect={false} placeholder="@username" placeholderTextColor={c.ink3}
                accessibilityLabel="Telegram username" style={[s.input, { color: c.ink }, web]} maxLength={33} />
            )}
            {(mode === 'phone' ? phone : user) ? (
              <Pressable accessibilityLabel={t('Тазалау')} hitSlop={10} onPress={() => (mode === 'phone' ? setPhone('') : setUser(''))}><Icon name="clear" size={20} color="ink3" /></Pressable>
            ) : null}
          </View>
          {mode === 'phone' && look.state === 'found' ? (
            <View style={[s.found, { backgroundColor: c.greenSoft }]} testID="gift-found">
              <View style={[s.ava, { backgroundColor: c.greenInk }]}><Text size={18} weight="bold" color="onAccent">{(look.name ?? 'M').charAt(0)}</Text></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text size={16} weight="bold">{look.name ?? t('Medeo клиенті')}</Text>
                <Text size={13} color="ink2">{`${t('Medeo клиенті')} · ${look.phone}`}</Text>
              </View>
              <View style={[s.ok, { backgroundColor: c.greenInk }]}><Icon name="checkBold" size={14} color="onAccent" /></View>
            </View>
          ) : mode === 'phone' && look.state === 'none' ? (
            <View style={s.none} testID="gift-none">
              <View style={[s.ava, { backgroundColor: c.surface }]}><Icon name="search" size={20} color="ink2" /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text size={16} weight="bold">{t('Medeo-да табылмады')}</Text>
                <Text size={13} color="ink2">{t('Сыйлықты сілтемемен жібересіз — алушы оны ашып, тіркеліп қабылдайды.')}</Text>
              </View>
            </View>
          ) : null}
        </>
      ) : null}
      <Text size={14} weight="semibold" style={{ paddingLeft: 6 }}>{t('Құттықтау жазуы (міндетті емес)')}</Text>
      <TextInput testID="gift-msg" value={msg} onChangeText={setMsg} maxLength={120} placeholder={t('Туған күніңізбен!')} placeholderTextColor={c.ink3}
        style={[s.msg, { backgroundColor: c.surface, color: c.ink }, web]} />
      <Card style={{ paddingHorizontal: 16 }}>
        <View style={[s.opt, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
          <View style={[s.tile, { backgroundColor: c.violetSoft }]}><Icon name="gLock" size={18} color="violetInk" /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text size={15} weight="semibold">{t('Атымды жасыру')}</Text>
            <Text size={12} color="ink2">{t('Алушы сіздің атыңызды көрмейді')}</Text>
          </View>
          <Toggle testID="gift-anon" label={t('Атымды жасыру')} value={anon} onChange={setAnon} />
        </View>
        <View style={s.opt}>
          <View style={[s.tile, { backgroundColor: c.blueSoft }]}><Icon name="people" size={18} color="blue" /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text size={15} weight="semibold">{t('Неше адамға')}</Text>
            <Text size={12} color="ink2">{t('Әріптестерге, командаға — 50-ге дейін')}</Text>
          </View>
          <Pressable testID="gift-minus" accessibilityLabel={t('Азайту')} disabled={count <= 1} onPress={() => setCount(count - 1)} style={[s.step, { backgroundColor: c.fill, opacity: count <= 1 ? 0.4 : 1 }]}><Text size={20} weight="semibold">−</Text></Pressable>
          <Text size={17} weight="bold" style={{ minWidth: 22, textAlign: 'center' }} testID="gift-count">{String(count)}</Text>
          <Pressable testID="gift-plus" accessibilityLabel={t('Көбейту')} disabled={count >= 50} onPress={() => setCount(count + 1)} style={[s.step, { backgroundColor: c.fill }]}><Icon name="plus" size={18} /></Pressable>
        </View>
      </Card>
      <Note icon="gInfo" bg="bg">{count > 1 ? t('Әр адамға жеке сыйлық сілтемесі жасалады. Алушы 30 күн ішінде қабылдай алады.') : t('Алушы сыйлықты 7 күн ішінде қабылдай алады. Қабылдамаса, пакет өзіңізге қайтады. Мерзім алушы қабылдаған сәттен басталады.')}</Note>
      <BuySheet open={buy} onClose={() => setBuy(false)}
        offer={{ slug, name: vm.name, venueName: vm.venueName, kind: raw.kind, photo: vm.photo, validDays: raw.validDays, qtyWord: vm.unitWord, installment: null }}
        size={{ units: size.units, price: total, old: size.old * count }}
        gift={{ message: msg.trim() || undefined, anonymous: anon, toPhone, toUsername, ...(count > 1 ? { count } : {}) }} />
    </Page>
  );
}

const s = StyleSheet.create({
  offer: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16 },
  pic: { width: 44, height: 44, borderRadius: 12, overflow: 'hidden' },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  field: { height: 50, borderRadius: 14, borderWidth: 2, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.semibold, fontSize: 17, padding: 0 },
  found: { borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  none: { paddingHorizontal: 8, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 12 },
  ava: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  ok: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  msg: { height: 47, borderRadius: 14, paddingHorizontal: 14, fontFamily: fonts.medium, fontSize: 16 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  tile: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  step: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
