// P1 — Профильді өзгерту (Figma 23, 107:3): аватар 96 (күлгін, бас әрпі 40 Bold), «Аты», «Тегі» (ақ өріс 47, бұрыш 14, 16 Medium),
// «Телефон» + «Расталған» (greenSoft), «Кіру тәсілі», ескертпе (құлып белгісі) және төменде «Сақтау».
// Сурет жүктеу серверде әлі жоқ — аватар бас әрпімен (Telegram суреті болса — сол).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, TextInput, View } from 'react-native';

import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useLinkTelegram } from '@/auth/useLinkTelegram';
import { useT } from '@/i18n';
import { BigButton, Note, Page, StatusTag } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { useToast } from '@/ui/Feedback';
import { Pressable } from '@/ui/Pressable';
import { ShimmerText } from '@/ui/Motion';
import { haptic } from '@/lib/haptics';
import { Text } from '@/ui/Text';

const PROVIDER: Record<string, string> = { telegram: 'Telegram', phone: 'Телефон', apple: 'Apple', google: 'Google' };

export default function ProfileEdit() {
  const { c } = useTheme();
  const { t } = useT();
  const toast = useToast();
  const { user, updateMe } = useAuth();
  const [first, setFirst] = useState(user?.firstName ?? '');
  const [last, setLast] = useState(user?.lastName ?? '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const ids = useQuery({ queryKey: ['identities'], queryFn: () => api.get<{ identities: { provider: string; label: string | null }[] }>('/v1/me/identities').then((r) => r.identities), staleTime: 60_000 });
  const ways = (ids.data ?? []).map((x) => t(PROVIDER[x.provider] ?? x.provider)).join(', ') || (user?.telegram ? 'Telegram' : '—');
  const changed = first.trim() !== (user?.firstName ?? '') || last.trim() !== (user?.lastName ?? '');
  const name = [first, last].filter(Boolean).join(' ') || 'M';
  // Telegram байланбаған болса — «Байлау ›» (бот арқылы; біріктірусіз)
  const qc = useQueryClient();
  const hasTg = Boolean(user?.telegram) || (ids.data ?? []).some((x) => x.provider === 'telegram');
  const onLinked = useCallback(() => { void updateMe({}).catch(() => undefined); void qc.invalidateQueries({ queryKey: ['identities'] }); }, [updateMe, qc]);
  const tg = useLinkTelegram(onLinked);
  useEffect(() => {
    if (tg.state === 'done') toast(t('Telegram байланды'));
    else if (tg.state === 'in_use') toast(t('Бұл Telegram басқа Medeo аккаунтына байланған. Аккаунттар біріктірілмейді'), 'error');
    else if (tg.state === 'expired') toast(t('Растау уақыты өтті. Қайта байлап көріңіз'), 'error');
    else if (tg.state === 'error') toast(t('Telegram ашылмады. Қайталап көріңіз'), 'error');
  }, [tg.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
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

  const field = (label: string, value: string, set: (v: string) => void, testID: string) => (
    <View style={{ gap: 6 }}>
      <Text size={13} weight="semibold" color="ink2" style={{ paddingLeft: 6 }}>{label}</Text>
      <TextInput testID={testID} value={value} onChangeText={set} maxLength={60} autoCapitalize="words" autoComplete="off" accessibilityLabel={label}
        selectionColor={c.blue} placeholderTextColor={c.ink3}
        style={[s.input, { backgroundColor: c.surface, color: c.ink }]} />
    </View>
  );

  return (
    <Page title={t('Профиль')} gap={14} testID="profile-edit-page" bottom={<BigButton testID="profile-save" title={t('Сақтау')} onPress={() => void save()} busy={busy} done={saved} doneTitle={t('Сақталды')} disabled={!changed} />}>
      <View style={{ alignItems: 'center', gap: 8, paddingTop: 8 }}>
        <View style={[s.ava, { backgroundColor: c.violetStrong }]}>
          {user?.photoUrl ? <Image source={{ uri: user.photoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text size={40} weight="bold" color="onAccent">{name.charAt(0).toUpperCase()}</Text>}
        </View>
      </View>
      {field(t('Аты'), first, setFirst, 'edit-first')}
      {field(t('Тегі'), last, setLast, 'edit-last')}
      {user?.phone ? (
        <View style={{ gap: 6 }}>
          <Text size={13} weight="semibold" color="ink2" style={{ paddingLeft: 6 }}>{t('Телефон')}</Text>
          <View style={[s.row, { backgroundColor: c.surface, height: 51 }]}>
            <Text size={16} weight="medium" style={{ flex: 1 }}>{user.phone}</Text>
            <StatusTag tone="green" icon="checkBold" text={t('Расталған')} style={{ alignSelf: 'center' }} />
          </View>
        </View>
      ) : (
        // Телефон байланбаған (Figma P1-B): «Байлау ›» → телефон → код (аккаунттар біріктірілмейді)
        <View style={{ gap: 6 }}>
          <Text size={13} weight="semibold" color="ink2" style={{ paddingLeft: 6 }}>{t('Телефон')}</Text>
          <Pressable testID="link-phone" accessibilityRole="button" scaleTo={0.99} onPress={() => router.push({ pathname: '/phone', params: { link: '1' } })} style={[s.row, { backgroundColor: c.surface, height: 51 }]}>
            <Text size={16} weight="medium" color="ink3" style={{ flex: 1 }}>{t('Байланбаған')}</Text>
            <Text size={15} weight="semibold" color="blue">{`${t('Байлау')} ›`}</Text>
          </Pressable>
        </View>
      )}
      {!hasTg && ids.data ? (
        <View style={{ gap: 6 }}>
          <Text size={13} weight="semibold" color="ink2" style={{ paddingLeft: 6 }}>{t('Telegram')}</Text>
          <Pressable testID="link-telegram" accessibilityRole="button" scaleTo={0.99} disabled={tg.state === 'waiting'} onPress={() => void tg.start()} style={[s.row, { backgroundColor: c.surface, height: 51 }]}>
            {tg.state === 'waiting' ? <ShimmerText size={16} weight="medium" color="ink2" style={{ flex: 1 }} text={t('Telegram-да растаңыз…')} />
              : <Text size={16} weight="medium" color="ink3" style={{ flex: 1 }}>{t('Байланбаған')}</Text>}
            {tg.state === 'waiting' ? null : <Text size={15} weight="semibold" color="blue">{`${t('Байлау')} ›`}</Text>}
          </Pressable>
        </View>
      ) : null}
      <View style={{ gap: 6 }}>
        <Text size={13} weight="semibold" color="ink2" style={{ paddingLeft: 6 }}>{t('Кіру тәсілі')}</Text>
        <View style={[s.row, { backgroundColor: c.surface }]}><Text size={16} weight="medium" style={{ flex: 1 }}>{ways}</Text></View>
      </View>
      <Note>{user?.phone ? t('Телефон нөмірі кіру аккаунтыңызбен байланысқан. Оны өзгерту үшін қолдауға жазыңыз.') : t('Телефонды байласаңыз — Telegram-сыз да сол аккаунтқа кіресіз. Нөмірге код келеді.')}</Note>
    </Page>
  );
}

const s = StyleSheet.create({
  ava: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  input: { height: 47, borderRadius: 12, paddingHorizontal: 14, fontFamily: fonts.medium, fontSize: 17, paddingVertical: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
  row: { minHeight: 47, borderRadius: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
