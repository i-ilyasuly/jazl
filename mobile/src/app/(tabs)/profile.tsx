// Профиль (Figma 06 «A — Профиль · Классикалық тізім», 52:75): ортада аватар 88 (күлгін, бас әрпі 36 Bold), аты 22 Bold,
// «телефон · қала» 14 ink2, «Профильді өзгерту» (ақ, бұрыш 14) → топ «Осы айдағы үнем / Medeo бонусы» → 4 жылдам әрекет
// (Чектер, Сыйлықтар, Төлем, Хабарлар + қызыл сан) → «Таңдаулы» → БАПТАУЛАР (Қауіпсіздік, Тіл, Қала, Тақырып) →
// КӨМЕК (Сұрақ қою, Қалай жұмыс істейді?, Шарттар және құпиялылық, Мекеме болып қосылу) → Шығу / Аккаунтты жою → нұсқа.
// Мазмұн аралығы 10, жиегі 12, астында 140 (таб-бар). Тіл, қала, тақырып, шығу, жою — төменгі парақтар (profile/sheets.tsx).
// Қонақта: аватар орнында «Кіру», баптаулар мен көмек қалады.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { APP_VERSION, ApiError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { MONTHS_KK, MONTHS_RU } from '@/catalog/dict';
import { money, useT, type Lang } from '@/i18n';
import { CITIES } from '@/onboarding/cities';
import { prefs } from '@/lib/prefs';
import { usePacks } from '@/packs/api';
import { usePinGate } from '@/packs/PinSheet';
import { deleteAccount, useBonus, useFavorites, useRefetchLocalized, useSavings, useUnread } from '@/profile/api';
import { CitySheet, DeleteSheet, LangSheet, LogoutSheet, ThemeSheet } from '@/profile/sheets';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { ListGroup, ListRow } from '@/ui/List';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

const BOT = 'https://t.me/Mmedeo_bot';
type SheetKind = 'lang' | 'city' | 'theme' | 'logout' | 'delete' | null;

export default function Profile() {
  const { c, scheme, choice, setChoice } = useTheme();
  const { t, tt, lang, setLang } = useT();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const { status, user, signOut, updateMe, forget, requireAuth } = useAuth();
  const signed = status === 'signedIn';
  const savings = useSavings();
  const bonus = useBonus();
  const fav = useFavorites();
  const unread = useUnread();
  const packs = usePacks();
  const relocalize = useRefetchLocalized();
  const pin = usePinGate();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [busy, setBusy] = useState(false);
  const [cityPref, setCityPref] = useState<string | null>(null);
  useEffect(() => { void prefs.get('city').then((v) => setCityPref(v ?? 'karaganda')); }, []);

  const city = user?.city ?? cityPref ?? 'karaganda';
  const cityLabel = t(CITIES.find((x) => x.key === city)?.label ?? 'Қарағанды');
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || t('Medeo клиенті');
  const go = (path: string) => { if (requireAuth(path)) router.push(path as never); };

  // «Осы айдағы үнем»: сома және осы айда қолданылған пакет саны
  const sv = savings.data;
  const usedPacks = sv?.byOffer?.length ?? 0;
  // «Medeo бонусы»: баланс, неше мекемеде (жалпы бонус — «кез келген мекемеде»), ең жақын мерзім
  const b = bonus.data;
  const live = (b?.items ?? []).filter((x) => x.left > 0 && !x.expired);
  const venues = new Set(live.map((x) => x.onlyAt ?? '*'));
  const anyVenue = venues.has('*');
  const exp = b?.nextExpiry ? new Date(b.nextExpiry) : null;
  const expText = exp ? (lang === 'ru' ? `до ${exp.getDate()} ${MONTHS_RU[exp.getMonth()]}` : `${exp.getDate()} ${MONTHS_KK[exp.getMonth()]} дейін`) : '';
  const bonusSub = !live.length ? t('Әзірге бонус жоқ') : [anyVenue ? t('кез келген мекемеде') : tt('{0} мекемеде', [venues.size]), expText].filter(Boolean).join(' · ');
  const favSub = fav.data ? tt('{0} ұсыныс · {1} мекеме', [fav.data.count.offers, fav.data.count.venues]) : t('Ұнаған ұсыныстар');

  const pickLang = (l: Lang) => {
    setSheet(null);
    if (l === lang) return;
    setLang(l);
    if (signed) void updateMe({ lang: l }).then(relocalize).catch(() => undefined);
    else relocalize();
  };
  const pickCity = (k: string) => {
    setSheet(null);
    if (k === city) return;
    void prefs.set('city', k);
    setCityPref(k);
    if (signed) void updateMe({ city: k }).then(relocalize).catch(() => toast(t('Сақталмады. Қайталап көріңіз'), 'error'));
  };
  const logout = async () => { setBusy(true); try { await signOut(); } finally { setBusy(false); setSheet(null); } };

  // Жою: белсенді пакеттер мен бонус не болатыны парақта ашық жазылады (App Store / Google Play талабы)
  const active = (packs.data ?? []).filter((p) => p.status === 'active' && p.unitsLeft > 0);
  const units = active.reduce((a, p) => a + p.unitsLeft, 0);
  const lines = [
    active.length ? tt('{0} белсенді пакет ({1} бірлік) жабылады', [active.length, units]) : t('Белсенді пакет жоқ'),
    ...(b?.balance ? [tt('{0} бонус күйеді', [money(b.balance)])] : []),
    t('Чектер заң талап ететін мерзімге дейін сақталады'),
  ];
  const remove = () => {
    setBusy(true);
    pin.gate(async () => {
      await deleteAccount();
      setSheet(null);
      await forget();
      toast(t('Аккаунт жойылды'));
      setBusy(false);
    }, (e) => { setBusy(false); toast(e instanceof ApiError && e.code === 'active_orders' ? t('Алдымен белсенді тапсырыстарды аяқтаңыз') : t('Жойылмады. Қайталап көріңіз'), 'error'); });
  };

  const themeLabel = { system: t('Жүйе бойынша'), light: t('Жарық'), dark: t('Қараңғы') }[choice];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} testID="profile">
      <ScrollView contentContainerStyle={{ paddingTop: ins.top, paddingHorizontal: 12, paddingBottom: ins.bottom + 140, gap: 10 }}
        refreshControl={signed ? <RefreshControl refreshing={false} onRefresh={() => { void savings.refetch(); void bonus.refetch(); void fav.refetch(); }} tintColor={c.ink3} /> : undefined}>
        {/* Бас */}
        <View style={s.head}>
          <View style={[s.ava, { backgroundColor: c.violet }]}>
            {user?.photoUrl ? <Image source={{ uri: user.photoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
              : signed ? <Text size={36} weight="bold" color="onAccent">{name.charAt(0).toUpperCase()}</Text>
                : <Icon name="profile" size={40} color="onAccent" />}
          </View>
          {signed ? (
            <>
              <Text size={22} weight="bold" testID="profile-name" numberOfLines={1}>{name}</Text>
              <Text size={14} color="ink2">{[user?.phone ?? (user?.username ? `@${user.username}` : null), cityLabel].filter(Boolean).join('  ·  ')}</Text>
              <Pressable testID="profile-edit" onPress={() => router.push('/profile-edit')} style={[s.edit, { backgroundColor: c.surface }]} accessibilityRole="button">
                <Text size={13} weight="semibold">{t('Профильді өзгерту')}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text size={22} weight="bold">{t('Профиль')}</Text>
              <Text size={14} color="ink2" style={{ textAlign: 'center' }}>{t('Пакет сатып алу және қолдану үшін кіріңіз')}</Text>
              <Button title={t('Кіру')} width="auto" onPress={() => router.push('/login')} style={{ marginTop: 8, paddingHorizontal: 32 }} testID="profile-login" />
            </>
          )}
        </View>

        {signed ? (
          <>
            <ListGroup>
              <ListRow testID="row-savings" icon="gCoins" iconBg="greenInk" title={t('Осы айдағы үнем')} subtitle={tt('{0} пакет қолданылды', [usedPacks])} value={money(sv?.current.total ?? 0)} onPress={() => go('/savings')} />
              <ListRow testID="row-bonus" icon="gSpark" iconBg="amber" title={t('Medeo бонусы')} subtitle={bonusSub} value={money(b?.balance ?? 0)} onPress={() => go('/bonus')} />
            </ListGroup>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Quick icon="gReceipt" bg="tileGrey" label={t('Чектер')} onPress={() => go('/purchases')} testID="quick-receipts" />
              <Quick icon="gGift" bg="orangeInk" label={t('Сыйлықтар')} onPress={() => go('/gifts')} testID="quick-gifts" />
              <Quick icon="gCard" bg="promoBlue" label={t('Төлем')} onPress={() => go('/cards')} testID="quick-cards" />
              <Quick icon="bell" bg="danger" label={t('Хабарлар')} badge={unread} onPress={() => go('/notifications')} testID="quick-inbox" />
            </View>
            <ListGroup>
              <ListRow testID="row-favorites" icon="gHeart" iconBg="danger" title={t('Таңдаулы')} subtitle={favSub} onPress={() => go('/favorites')} />
            </ListGroup>
          </>
        ) : null}

        <ListGroup title={t('БАПТАУЛАР')}>
          {signed ? <ListRow testID="row-security" icon="gLock" iconBg="teal" title={t('Қауіпсіздік')} subtitle={user?.hasPin ? t('PIN: қосулы') : t('Растау өшірулі')} onPress={() => go('/security')} /> : null}
          <ListRow testID="row-lang" icon="gGlobe" iconBg="promoBlue" title={t('Тіл')} subtitle={lang === 'ru' ? 'Русский' : 'Қазақша'} onPress={() => setSheet('lang')} />
          <ListRow testID="row-city" icon="gPin" iconBg="violet" title={t('Қала')} subtitle={cityLabel} onPress={() => setSheet('city')} />
          <ListRow testID="row-theme" icon="gMoon" iconBg="ink" iconColor={scheme === 'dark' ? 'bg' : 'onAccent'} title={t('Тақырып')} subtitle={themeLabel} onPress={() => setSheet('theme')} />
        </ListGroup>

        <ListGroup title={t('КӨМЕК')}>
          <ListRow testID="row-help" icon="gAsk" iconBg="greenInk" title={t('Сұрақ қою')} onPress={() => router.push('/help')} />
          <ListRow testID="row-how" icon="gInfo" iconBg="promoBlue" title={t('Қалай жұмыс істейді?')} onPress={() => router.push('/how')} />
          <ListRow testID="row-terms" icon="gDoc" iconBg="tileGrey" title={t('Шарттар және құпиялылық')} onPress={() => router.push('/terms')} />
          <ListRow testID="row-venue" icon="gStore" iconBg="orangeInk" title={t('Мекеме болып қосылу')} subtitle={t('Тіркеу немесе кассир ретінде кіру')}
            onPress={() => void WebBrowser.openBrowserAsync(`${BOT}?startapp=v_apply`).catch(() => undefined)} />
        </ListGroup>

        {signed ? (
          <ListGroup>
            <ListRow testID="row-logout" icon="gOut" iconBg="danger" title={t('Шығу')} danger onPress={() => setSheet('logout')} right={<View />} />
            <ListRow testID="row-delete" icon="gTrash" iconBg="danger" title={t('Аккаунтты жою')} danger onPress={() => setSheet('delete')} right={<View />} />
          </ListGroup>
        ) : null}

        <Text size={12} color="ink3" style={{ textAlign: 'center', paddingTop: 6 }}>{`Medeo ${APP_VERSION} (2026)`}</Text>
      </ScrollView>

      <LangSheet open={sheet === 'lang'} onClose={() => setSheet(null)} value={lang} onPick={pickLang} />
      <CitySheet open={sheet === 'city'} onClose={() => setSheet(null)} value={city} onPick={pickCity} />
      <ThemeSheet open={sheet === 'theme'} onClose={() => setSheet(null)} value={choice} onPick={(v) => { setChoice(v); setSheet(null); }} />
      <LogoutSheet open={sheet === 'logout'} onClose={() => setSheet(null)} onConfirm={() => void logout()} busy={busy} />
      <DeleteSheet open={sheet === 'delete'} onClose={() => setSheet(null)} onConfirm={remove} busy={busy} lines={lines} />
      {pin.sheet}
    </View>
  );
}

function Quick({ icon, bg, label, badge, onPress, testID }: { icon: IconName; bg: ColorName; label: string; badge?: number; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} scaleTo={0.96} accessibilityRole="button" accessibilityLabel={badge ? `${label}, ${badge}` : label} style={[s.quick, { backgroundColor: c.surface }]}>
      <View style={[s.qIcon, { backgroundColor: c[bg] }]}>
        <Icon name={icon} size={24} color="onAccent" />
        {badge ? <View style={[s.qBadge, { backgroundColor: c.danger, borderColor: c.surface }]}><Text size={12} weight="bold" color="onAccent">{String(Math.min(badge, 99))}</Text></View> : null}
      </View>
      <Text size={12} weight="medium" numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  head: { alignItems: 'center', gap: 6, paddingTop: 16, paddingBottom: 8 },
  ava: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  edit: { borderRadius: 14, paddingVertical: 7, paddingHorizontal: 14, marginTop: 0 },
  quick: { flex: 1, borderRadius: 16, paddingTop: 14, paddingBottom: 12, alignItems: 'center', gap: 8 },
  qIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  qBadge: { position: 'absolute', top: -6, left: 28, minWidth: 24, height: 21, borderRadius: 10.5, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', borderWidth: 0 },
});
