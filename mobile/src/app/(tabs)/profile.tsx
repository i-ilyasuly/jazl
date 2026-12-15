// Профиль — Duet 07 v1-a (Figma 832:7168 жарық / 832:7274 түнгі). Өлшемдер Figma 393 × k (тар телефонда бүтіндей кішірейеді).
// Бет фоны bg; шегініс 16, бөліктер арасы 20, үсті күй жолағынан 8. Бас: аватар 64 (accentSoft + бас әріп H2 accentInk, суреті болса — сурет),
// аты H3, «телефон · қала» Caption ink2, «Профильді өзгерту» Caption accentInk, оң жақта «›» — бүкіл жол «Профильді өзгерту»-ге апарады.
// 4 жылдам әрекет (surface, бұрыш 16; дөңгелек 40 surface2 ішінде бір түсті ink белгіше 24; Caption): Чектер, Сыйлықтар, Төлем, Хабарлар (+ қызыл сан).
// «Айлық үнем» карточкасы (accent, бұрыш 24, шегініс 18/20): «Осы айда үнемдедіңіз» · Display сома · «N пакет қолданылды»; оң жақта
// бонус тақтасы (ақ 18%, бұрыш 16, мәтіні оңға тураланған). Таңдаулы жолы алынды — ол навигацияда бар. БАПТАУЛАР (Қауіпсіздік, Тіл, Қала, Тақырып) →
// КӨМЕК (Сұрақ қою, Қалай жұмыс істейді?, Шарттар және құпиялылық, Мекеме болып қосылу) → «Аккаунттан шығу» (surface) → нұсқа.
// «Аккаунтты жою» — «Қауіпсіздік» ішінде (Figma: «…, аккаунтты жою»). Тіл, қала, тақырып, шығу — төменгі парақтар (profile/sheets.tsx).
// Қонақта: аватар орнында белгіше, «Кіру» батырмасы; баптаулар мен көмек қалады.
import { Image } from 'expo-image';
import { router, useScrollToTop } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { APP_VERSION } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { money, useT, type Lang } from '@/i18n';
import { CITIES } from '@/onboarding/cities';
import { prefs } from '@/lib/prefs';
import { useBonus, useRefetchLocalized, useSavings, useUnread } from '@/profile/api';
import { CitySheet, LangSheet, LogoutSheet, ThemeSheet } from '@/profile/sheets';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { openSite, VENUE_APPLY } from '@/lib/links';
import { ListGroup, ListRow } from '@/ui/List';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale, useScaled } from '@/ui/scale';
import { tabBarSpace } from '@/ui/TabBar';
import { Text, TextScale } from '@/ui/Text';

type SheetKind = 'lang' | 'city' | 'theme' | 'logout' | null;

/** Figma: «+7 701 ••• 45 12» — нөмірдің ортасы жасырылады (экранды біреу көрсе де толық нөмір көрінбейді) */
function maskPhone(p: string): string {
  const d = p.replace(/\D/g, '');
  if (d.length !== 11) return p;
  return `+${d[0]} ${d.slice(1, 4)} ••• ${d.slice(7, 9)} ${d.slice(9, 11)}`;
}

export default function Profile() {
  const { c, choice, setChoice } = useTheme();
  const { t, tt, lang, setLang } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const st = useScaled(base);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(scrollRef); // 3.17: «Профиль» табын қайта басса — жоғарыға
  const toast = useToast();
  const { status, user, signOut, updateMe, requireAuth } = useAuth();
  const signed = status === 'signedIn';
  const savings = useSavings();
  const bonus = useBonus();
  const unread = useUnread();
  const relocalize = useRefetchLocalized();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [busy, setBusy] = useState(false);
  const [cityPref, setCityPref] = useState<string | null>(null);
  useEffect(() => { void prefs.get('city').then((v) => setCityPref(v ?? 'karaganda')); }, []);

  const city = user?.city ?? cityPref ?? 'karaganda';
  const cityLabel = t(CITIES.find((x) => x.key === city)?.label ?? 'Қарағанды');
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || t('Medeo клиенті');
  const initial = (user?.firstName || name).trim().charAt(0).toUpperCase();
  const contact = user?.phone ? maskPhone(user.phone) : user?.username ? `@${user.username}` : null;
  const go = (path: string) => { if (requireAuth(path)) router.push(path as never); };

  // «Айлық үнем»: осы айдағы сома және осы айда қолданылған пакет саны; бонус — жалпы баланс
  const sv = savings.data;
  const usedPacks = sv?.byOffer?.length ?? 0;
  const balance = bonus.data?.balance ?? 0;

  const pickLang = (l: Lang) => {
    setSheet(null);
    if (l === lang) return;
    setLang(l);
    if (signed) void updateMe({ lang: l }).then(relocalize).catch(() => undefined);
    else relocalize();
  };
  const pickCity = (key: string) => {
    setSheet(null);
    if (key === city) return;
    void prefs.set('city', key);
    setCityPref(key);
    if (signed) void updateMe({ city: key }).then(relocalize).catch(() => toast(t('Сақталмады. Қайталап көріңіз'), 'error'));
  };
  const logout = async () => { setBusy(true); try { await signOut(); } finally { setBusy(false); setSheet(null); } };

  const themeLabel = { system: t('Жүйе бойынша'), light: t('Жарық'), dark: t('Қараңғы') }[choice];
  const secSub = tt('{0}, аккаунтты жою', [user?.hasPin ? t('PIN: қосулы') : t('Растау өшірулі')]);

  return (
    <TextScale.Provider value={k}>
    <View style={{ flex: 1, backgroundColor: c.dBg }} testID="profile">
      <ScrollView ref={scrollRef} contentContainerStyle={{ paddingTop: ins.top + sc(8, k), paddingHorizontal: sc(16, k), paddingBottom: tabBarSpace(ins.bottom) + sc(22, k), gap: sc(20, k) }}
        refreshControl={signed ? <RefreshControl refreshing={false} onRefresh={() => { void savings.refetch(); void bonus.refetch(); }} tintColor={c.ink3} /> : undefined}>
        {/* Бас */}
        {signed ? (
          <Pressable testID="profile-edit" onPress={() => router.push('/profile-edit')} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={`${name}. ${t('Профильді өзгерту')}`} style={st.head}>
            <Avatar photo={user?.photoUrl} initial={initial} />
            <View style={st.headText}>
              <Text type="h3" numberOfLines={1} testID="profile-name">{name}</Text>
              {contact || cityLabel ? <Text type="caption" color="ink2" numberOfLines={1}>{[contact, cityLabel].filter(Boolean).join(' · ')}</Text> : null}
              <Text type="caption" color="accentInk">{t('Профильді өзгерту')}</Text>
            </View>
            <Icon name="chev" size={sc(18, k)} color="ink3" />
          </Pressable>
        ) : (
          <View style={{ gap: sc(16, k) }}>
            <View style={st.head}>
              <Avatar />
              <View style={st.headText}>
                <Text type="h3">{t('Профиль')}</Text>
                <Text type="caption" color="ink2">{t('Пакет сатып алу және қолдану үшін кіріңіз')}</Text>
              </View>
            </View>
            <Button title={t('Кіру')} onPress={() => router.push('/login')} testID="profile-login" />
          </View>
        )}

        {signed ? (
          <>
            <View style={st.quickRow}>
              <Quick icon="gReceipt" label={t('Чектер')} onPress={() => go('/purchases')} testID="quick-receipts" />
              <Quick icon="gGift" label={t('Сыйлықтар')} onPress={() => go('/gifts')} testID="quick-gifts" />
              <Quick icon="gCard" label={t('Төлем')} onPress={() => go('/cards')} testID="quick-cards" />
              <Quick icon="bell" label={t('Хабарлар')} badge={unread} onPress={() => go('/notifications')} testID="quick-inbox" />
            </View>

            {/* Айлық үнем + бонус */}
            <Pressable testID="row-savings" onPress={() => go('/savings')} scaleTo={0.98} accessibilityRole="button"
              accessibilityLabel={`${t('Осы айда үнемдедіңіз')} ${money(sv?.current.total ?? 0)}`} style={[st.save, { backgroundColor: c.accent }]}>
              <View style={st.saveText}>
                <Text type="caption" color="dOnAccent" numberOfLines={1}>{t('Осы айда үнемдедіңіз')}</Text>
                <Text type="display" color="dOnAccent" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{money(sv?.current.total ?? 0)}</Text>
                <Text type="caption" color="dOnAccent" numberOfLines={1}>{tt('{0} пакет қолданылды', [usedPacks])}</Text>
              </View>
              <Pressable testID="row-bonus" onPress={() => go('/bonus')} scaleTo={0.95} accessibilityRole="button" accessibilityLabel={`${money(balance)} ${t('бонус')}`} style={st.bonus}>
                <Text type="bodyStrong" color="dOnAccent" numberOfLines={1}>{money(balance)}</Text>
                <Text type="caption" color="dOnAccent">{t('бонус')}</Text>
              </Pressable>
            </Pressable>
          </>
        ) : null}

        <ListGroup title={t('БАПТАУЛАР')}>
          {signed ? <ListRow testID="row-security" icon="gLock" title={t('Қауіпсіздік')} subtitle={secSub} onPress={() => go('/security')} /> : null}
          <ListRow testID="row-lang" icon="gGlobe" title={t('Тіл')} value={lang === 'ru' ? 'Русский' : 'Қазақша'} onPress={() => setSheet('lang')} />
          <ListRow testID="row-city" icon="gPin" title={t('Қала')} value={cityLabel} onPress={() => setSheet('city')} />
          <ListRow testID="row-theme" icon="gMoon" title={t('Тақырып')} value={themeLabel} onPress={() => setSheet('theme')} />
        </ListGroup>

        <ListGroup title={t('КӨМЕК')}>
          <ListRow testID="row-help" icon="gAsk" title={t('Сұрақ қою')} onPress={() => router.push('/help')} />
          <ListRow testID="row-how" icon="gInfo" title={t('Қалай жұмыс істейді?')} onPress={() => router.push('/how')} />
          <ListRow testID="row-terms" icon="gDoc" title={t('Шарттар және құпиялылық')} onPress={() => router.push('/terms')} />
          <ListRow testID="row-venue" icon="gStore" title={t('Мекеме болып қосылу')} subtitle={t('Өтінім қалдыру')} onPress={() => openSite(lang, VENUE_APPLY)} />
        </ListGroup>

        {signed ? (
          <Pressable testID="row-logout" onPress={() => setSheet('logout')} scaleTo={0.98} accessibilityRole="button" style={[st.exit, { backgroundColor: c.dSurface }]}>
            <Text type="bodyStrong">{t('Аккаунттан шығу')}</Text>
          </Pressable>
        ) : null}

        <Text type="caption" color="ink3" align="center">{`Medeo ${APP_VERSION} (2026)`}</Text>
      </ScrollView>

      <LangSheet open={sheet === 'lang'} onClose={() => setSheet(null)} value={lang} onPick={pickLang} />
      <CitySheet open={sheet === 'city'} onClose={() => setSheet(null)} value={city} onPick={pickCity} />
      <ThemeSheet open={sheet === 'theme'} onClose={() => setSheet(null)} value={choice} onPick={(v) => { setChoice(v); setSheet(null); }} />
      <LogoutSheet open={sheet === 'logout'} onClose={() => setSheet(null)} onConfirm={() => void logout()} busy={busy} />
    </View>
    </TextScale.Provider>
  );
}

/** Аватар 64 (Figma): accentSoft дөңгелек, бас әріп H2 accentInk; суреті болса — сурет; қонақта — профиль белгішесі */
function Avatar({ photo, initial }: { photo?: string | null; initial?: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  const d = sc(64, k);
  return (
    <View style={{ width: d, height: d, borderRadius: d / 2, overflow: 'hidden', backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" />
        : initial ? <Text type="h2" color="accentInk">{initial}</Text>
        : <Icon name="tabProfile" size={sc(28, k)} color="accentInk" />}
    </View>
  );
}

/** Жылдам әрекет (Figma «Әрекет: Чектер»): surface, бұрыш 16, шегініс 14/0/12, аралық 8; дөңгелек 40 surface2 + белгіше 24 ink;
 *  қызыл сан — дөңгелектің оң жоғарғы бұрышында (22, жиегі 2 surface) */
function Quick({ icon, label, badge, onPress, testID }: { icon: IconName; label: string; badge?: number; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  const st = useScaled(base);
  return (
    <Pressable testID={testID} onPress={onPress} scaleTo={0.96} accessibilityRole="button" accessibilityLabel={badge ? `${label}, ${badge}` : label} style={[st.quick, { backgroundColor: c.dSurface }]}>
      <View style={[st.qIcon, { backgroundColor: c.surface2 }]}>
        <Icon name={icon} size={sc(24, k)} color="ink" strokePx={1.8} />
        {badge ? (
          <View style={[st.qBadge, { backgroundColor: c.dDanger, borderColor: c.dSurface }]}>
            <Text type="micro" color="dOnAccent">{String(Math.min(badge, 99))}</Text>
          </View>
        ) : null}
      </View>
      <Text type="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ paddingHorizontal: sc(4, k) }}>{label}</Text>
    </Pressable>
  );
}

const base = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  headText: { flex: 1, gap: 2 },
  quickRow: { flexDirection: 'row', gap: 8 },
  quick: { flex: 1, borderRadius: 16, paddingTop: 14, paddingBottom: 12, alignItems: 'center', gap: 8 },
  qIcon: { width: 40, height: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  qBadge: { position: 'absolute', top: -4, left: 26, minWidth: 22, height: 22, borderRadius: 999, borderWidth: 2, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  save: { flexDirection: 'row', alignItems: 'center', borderRadius: 24, paddingVertical: 18, paddingHorizontal: 20, gap: 12 },
  saveText: { flex: 1, gap: 4 },
  bonus: { borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14, gap: 2, alignItems: 'flex-end', backgroundColor: 'rgba(255,255,255,0.18)' },
  exit: { borderRadius: 16, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
});
