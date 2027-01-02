// Профильді өзгерту — Duet (Figma 27-блок, 21 бөлім, v1-a 834:14670): аватар 96 (accentSoft, бас әрпі Duet/Display accentInk; Telegram суреті болса — сол),
// «Жеке деректер» тобы — «Аты», «Тегі» (жол: шегініс 10/16, атауы Duet/Caption ink2, мәні Duet/Body L, аралық 2; жолдар арасы 1 px line);
// «Кіру» тобы — «Телефон» (жасырын нөмір + «Расталған» белгісі), «Кіру тәсілі»; астында «Нөмірді ауыстыру керек пе? Қолдауға жазыңыз» (Caption accentInk);
// төменде «Сақтау» (Duet негізгі батырма). Топтар — dSurface, бұрыш 24; бет мазмұнының аралығы 12.
// Figma-дағы «Фотоны өзгерту» салынбады: сурет жүктеу серверде әлі жоқ (Патшаға есепте айтылады).
// Telegram не Google байланбаған болса — сол топта «Байланбаған · Байлау ›» жолы.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, TextInput, View } from 'react-native';

import { api } from '@/api';
import { useAppConfig } from '@/auth/api';
import { useApple } from '@/auth/apple';
import { useAuth } from '@/auth/AuthProvider';
import { useGoogle } from '@/auth/google';
import { MergeSheet, type MergeInfo } from '@/auth/MergeSheet';
import { useTelegram } from '@/auth/telegramLogin';
import { useLinkTelegram } from '@/auth/useLinkTelegram';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { SUPPORT_BOT } from '@/lib/links';
import { isSafeUrl } from '@/lib/safeUrl';
import { maskPhone } from '@/lib/phone';
import { BigButton, Card, Page, Section, Sep, StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, roles } from '@/theme/tokens';
import { useToast } from '@/ui/feedback/Feedback';
import { ShimmerText } from '@/ui/motion/Motion';
import { Pressable } from '@/ui/primitives/Pressable';
import { usePhoto } from '@/ui/primitives/usePhoto';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';

const PROVIDER: Record<string, string> = { telegram: 'Telegram', phone: 'Телефон', apple: 'Apple', google: 'Google' };

export default function ProfileEdit() {
  const { c } = useTheme();
  const { t } = useT();
  const toast = useToast();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { user, updateMe } = useAuth();
  const { photo, onError } = usePhoto(user?.photoUrl);
  const supportUrl = useAppConfig().data?.support?.telegram ?? SUPPORT_BOT;
  const [first, setFirst] = useState(user?.firstName ?? '');
  const [last, setLast] = useState(user?.lastName ?? '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [merge, setMerge] = useState<MergeInfo | null>(null);
  const ids = useQuery({ queryKey: ['identities'], queryFn: () => api.get<{ identities: { provider: string; label: string | null }[] }>('/v1/me/identities').then((r) => r.identities), staleTime: 60_000 });
  const ways = (ids.data ?? []).map((x) => t(PROVIDER[x.provider] ?? x.provider)).join(', ') || (user?.telegram ? 'Telegram' : '—');
  const changed = first.trim() !== (user?.firstName ?? '') || last.trim() !== (user?.lastName ?? '');
  const initial = (first || last || 'M').trim().charAt(0).toUpperCase();
  // Telegram байланбаған болса — «Байлау ›» (бот арқылы; қажет болса бос аккаунтты біріктіреді)
  const qc = useQueryClient();
  const hasTg = Boolean(user?.telegram) || (ids.data ?? []).some((x) => x.provider === 'telegram');
  const onLinked = useCallback(() => { void updateMe({}).catch(() => undefined); void qc.invalidateQueries({ queryKey: ['identities'] }); }, [updateMe, qc]);
  const tg = useLinkTelegram(onLinked);
  const apple = useApple();
  const google = useGoogle();
  const official = useTelegram();
  const hasApple = (ids.data ?? []).some((x) => x.provider === 'apple');
  const hasGoogle = (ids.data ?? []).some((x) => x.provider === 'google');
  useEffect(() => {
    if (tg.state === 'done') toast(t('Telegram байланды'));
    else if (tg.state === 'expired') toast(t('Растау уақыты өтті. Қайта байлап көріңіз'), 'error');
    else if (tg.state === 'error') toast(t('Telegram ашылмады. Қайталап көріңіз'), 'error');
  }, [tg.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeMerge: MergeInfo | null = merge ?? (tg.state === 'in_use' ? (tg.inUse ?? { mergeable: false, ticket: null }) : null);

  const save = async () => {
    Keyboard.dismiss(); // Патша, 20.12: сақтағанда пернетақта жабылсын (артқа қайтқанда ашық қалмасын)
    if (!first.trim()) { toast(t('Атыңызды жазыңыз'), 'error'); return; }
    setBusy(true);
    try {
      await updateMe({ firstName: first.trim(), lastName: last.trim() || null });
      // 2.11: батырма өзі «✓ Сақталды» көрсетеді (тост қайталамайды), сәл тұрып артқа қайтады
      setSaved(true); haptic.success(); AccessibilityInfo.announceForAccessibility(t('Сақталды'));
      setTimeout(() => router.back(), 520);
    }
    catch { toast(t('Сақталмады. Қайталап көріңіз'), 'error'); }
    finally { setBusy(false); }
  };

  const bodyL = roles.bodyL;
  const pad = { paddingVertical: z(10), paddingHorizontal: z(16), gap: z(8) };
  // Жол (Figma «Аты»): атауы Caption ink2, астында мәні Body L, аралық 2
  const field = (label: string, value: string, set: (v: string) => void, testID: string) => (
    <View style={[s.row, pad]}>
      <View style={{ flex: 1, gap: z(2) }}>
        <Text type="caption" color="ink2">{label}</Text>
        <TextInput testID={testID} value={value} onChangeText={set} maxLength={60} autoCapitalize="words" autoComplete="off" accessibilityLabel={label}
          returnKeyType="done" submitBehavior="blurAndSubmit" onSubmitEditing={() => Keyboard.dismiss()}
          selectionColor={c.accent} placeholderTextColor={c.ink3} maxFontSizeMultiplier={1.4}
          style={[s.input, { color: c.ink, fontFamily: fonts[bodyL.weight], fontSize: sc(bodyL.size, k), lineHeight: sc(bodyL.lineHeight, k), height: sc(bodyL.lineHeight, k), letterSpacing: Math.round(sc(bodyL.size, k) * bodyL.tracking) / 100 }]} />
      </View>
    </View>
  );
  // Байланбаған тәсіл (телефон / Telegram): «Байланбаған» ink3 + «Байлау ›» accentInk
  const unlinked = (label: string, testID: string, onPress: () => void, waiting?: boolean) => (
    <Pressable testID={testID} accessibilityRole="button" scaleTo={0.99} disabled={waiting} onPress={onPress} style={[s.row, pad]}>
      <View style={{ flex: 1, gap: z(2) }}>
        <Text type="caption" color="ink2">{label}</Text>
        {waiting ? <ShimmerText size={17} weight="medium" color="ink2" text={t('Telegram-да растаңыз…')} />
          : <Text type="bodyL" color="ink3">{t('Байланбаған')}</Text>}
      </View>
      {waiting ? null : <Text type="bodyStrong" color="accentInk">{`${t('Байлау')} ›`}</Text>}
    </Pressable>
  );

  return (
    <Page title={t('Профиль')} gap={12} testID="profile-edit-page" bottom={<BigButton testID="profile-save" title={t('Сақтау')} onPress={() => void save()} busy={busy} done={saved} doneTitle={t('Сақталды')} disabled={!changed} />}>
      <View style={{ alignItems: 'center', paddingBottom: z(8) }}>
        <View style={[s.ava, { width: z(96), height: z(96), backgroundColor: c.well }]} accessibilityRole="image" accessibilityLabel={[first, last].filter(Boolean).join(' ')}>
          {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" onError={onError} />
            : <Text type="display" color="accentInk">{initial}</Text>}
        </View>
      </View>
      <Section>{t('Жеке деректер')}</Section>
      <Card style={{ overflow: 'hidden' }}>
        {field(t('Аты'), first, setFirst, 'edit-first')}
        <Sep />
        {field(t('Тегі'), last, setLast, 'edit-last')}
      </Card>
      <Section>{t('Кіру')}</Section>
      <Card style={{ overflow: 'hidden' }}>
        {user?.phone ? (
          <>
            <View style={[s.row, pad]}>
              <View style={{ flex: 1, gap: z(2) }}>
                <Text type="caption" color="ink2">{t('Телефон')}</Text>
                <Text type="bodyL" numberOfLines={1}>{maskPhone(user.phone)}</Text>
              </View>
              <StatusTag tone="green" text={t('Расталған')} style={{ alignSelf: 'center', paddingVertical: z(4) }} />
            </View>
            <Sep />
          </>
        ) : null}
        {!hasTg && ids.data ? (
          <>
            {tg.state === 'waiting' ? (
              <View style={[s.row, pad]}>
                <Pressable accessibilityRole="button" onPress={() => void tg.reopen()} style={{ flex: 1, gap: z(2) }}>
                  <Text type="caption" color="ink2">Telegram</Text>
                  <ShimmerText size={17} weight="medium" color="ink2" text={t('Telegram-да растаңыз…')} />
                </Pressable>
                <Pressable testID="link-telegram-cancel" accessibilityRole="button" onPress={tg.reset} style={{ paddingVertical: z(6), paddingHorizontal: z(8) }}>
                  <Text type="caption" color="accentInk">{t('Болдырмау')}</Text>
                </Pressable>
              </View>
            ) : unlinked('Telegram', 'link-telegram', () => void (official.official ? official.link() : tg.start()))}
            <Sep />
          </>
        ) : null}
        {apple.ready && !hasApple && ids.data ? (
          <>
            {unlinked('Apple', 'link-apple', () => void apple.link(onLinked, setMerge))}
            <Sep />
          </>
        ) : null}
        {google.ready && !hasGoogle && ids.data ? (
          <>
            {unlinked('Google', 'link-google', () => void google.link(onLinked, setMerge))}
            <Sep />
          </>
        ) : null}
        <View style={[s.row, pad]}>
          <View style={{ flex: 1, gap: z(2) }}>
            <Text type="caption" color="ink2">{t('Кіру тәсілі')}</Text>
            <Text type="bodyL" numberOfLines={1}>{ways}</Text>
          </View>
        </View>
      </Card>
      {user?.phone ? (
        <Pressable testID="profile-support" accessibilityRole="link" scaleTo={0.99} onPress={() => { const u = isSafeUrl(supportUrl) ? supportUrl : SUPPORT_BOT; void WebBrowser.openBrowserAsync(u).catch(() => undefined); }} style={{ alignSelf: 'flex-start' }}>
          <Text type="caption" color="accentInk" style={{ textDecorationLine: 'underline' }}>{t('Нөмірді ауыстыру керек пе? Қолдауға жазыңыз')}</Text>
        </Pressable>
      ) : (!hasTg || (apple.ready && !hasApple) || (google.ready && !hasGoogle)) ? (
        <Text type="caption" color="ink2">{t('Екінші кіру тәсілін байласаңыз — аккаунтыңызға кез келген құрылғыдан оңай кіресіз.')}</Text>
      ) : null}
      <MergeSheet info={activeMerge} onClose={() => { setMerge(null); if (tg.state === 'in_use') tg.reset(); }} onMerged={onLinked} />
    </Page>
  );
}

const s = StyleSheet.create({
  ava: { borderRadius: 999, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  input: { padding: 0, margin: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
});
