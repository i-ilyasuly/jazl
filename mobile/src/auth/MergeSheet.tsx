// Аккаунттарды біріктіру парағы (#24): 409 identity_in_use қайтқанда көрсетіледі.
// mergeable=true + ticket болса — бос қазіргі аккаунттан бұрынғы аккаунтқа ауысуды ұсынады.
// mergeable=false болса — екі аккаунтта да дерек бар, шығу не қолдауға жазу ұсынылады.
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { View } from 'react-native';

import { mergeAccount, useAppConfig } from '@/auth/api';
import { useAuth } from '@/auth/AuthProvider';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { SUPPORT_BOT } from '@/lib/links';
import { isSafeUrl } from '@/lib/safeUrl';
import { Button } from '@/ui/primitives/Button';
import { useToast } from '@/ui/feedback/Feedback';
import { Sheet } from '@/ui/layout/Sheet';
import { Text } from '@/ui/primitives/Text';

export type MergeInfo = { mergeable: boolean; ticket: string | null };

export function MergeSheet({ info, onClose, onMerged }: { info: MergeInfo | null; onClose: () => void; onMerged?: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const qc = useQueryClient();
  const { signIn, signOut } = useAuth();
  const supportUrl = useAppConfig().data?.support?.telegram ?? SUPPORT_BOT;
  const [busy, setBusy] = useState(false);

  const canMerge = Boolean(info?.mergeable && info.ticket);

  const merge = async () => {
    if (!info?.ticket || busy) return;
    setBusy(true);
    try {
      const r = await mergeAccount(info.ticket);
      await signIn(r.session, r.user);
      void qc.invalidateQueries({ queryKey: ['identities'] });
      void qc.invalidateQueries({ queryKey: ['packs'] });
      haptic.success();
      toast(t('Бұрынғы аккаунтқа өттіңіз'));
      onClose();
      onMerged?.();
    } catch {
      haptic.error();
      toast(t('Біріктіру мүмкін болмады. Қайталап көріңіз'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (busy) return;
    setBusy(true);
    try {
      onClose();
      await signOut();
      router.replace('/login' as never);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={Boolean(info)} onClose={() => { if (!busy) onClose(); }}>
      <View testID="merge-sheet" style={{ gap: 12, paddingHorizontal: 4 }}>
        <Text type="h2" accessibilityRole="header">
          {canMerge ? t('Бұрынғы аккаунтыңыз табылды') : t('Бұл кіру тәсілі бос емес')}
        </Text>
        <Text type="body" color="ink2">
          {canMerge
            ? t('Бұл кіру тәсілі басқа Medeo аккаунтына байланған. Қазіргі аккаунтыңыз бос — бұрынғы аккаунтқа ауысайық па?')
            : t('Екі аккаунтта да дерек бар, сондықтан оларды автоматты біріктіру мүмкін емес. Аккаунттан шығып, бұрынғы тәсілмен кіре аласыз немесе қолдауға жазыңыз.')}
        </Text>
        {canMerge ? (
          <View style={{ gap: 8 }}>
            <Button testID="merge-confirm" title={t('Бұрынғы аккаунтқа өту')} loading={busy} onPress={() => void merge()} />
            <Button testID="merge-cancel" variant="ghost" title={t('Бас тарту')} disabled={busy} onPress={onClose} />
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <Button testID="merge-signout" title={t('Шығып, басқа аккаунтқа кіру')} loading={busy} onPress={() => void leave()} />
            <Button testID="merge-support" variant="secondary" title={t('Қолдауға жазу')} disabled={busy} onPress={() => { const u = isSafeUrl(supportUrl) ? supportUrl : SUPPORT_BOT; void WebBrowser.openBrowserAsync(u).catch(() => undefined); }} />
            <Button testID="merge-close" variant="ghost" title={t('Жабу')} disabled={busy} onPress={onClose} />
          </View>
        )}
      </View>
    </Sheet>
  );
}
