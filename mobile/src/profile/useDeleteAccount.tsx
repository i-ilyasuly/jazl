// Аккаунтты жою (App Store / Google Play талабы): Duet 07-де Профильден алынып, «Қауіпсіздік» ішіне көшті
// (Профильдегі «Қауіпсіздік» жолының түсініктемесі: «…, аккаунтты жою»). Парақта белсенді пакеттер (features.bonus қосулы болса, бонус та) не болатыны ашық жазылады.
import { router } from 'expo-router';
import { useState } from 'react';

import { ApiError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { money, useT } from '@/i18n';
import { usePacks } from '@/packs/api';
import { usePinGate } from '@/packs/PinSheet';
import { deleteAccount, useBonus, useDeletePreview } from '@/profile/api';
import { DeleteSheet } from '@/profile/sheets';
import { useToast } from '@/ui/Feedback';

const BLOCKER_KEY: Record<string, string> = {
  venue_staff: 'Сіз ашық мекеменің жалғыз иесісіз — алдымен иелікті басқа қызметкерге беріңіз',
  admin: 'Әкімші аккаунтын өшіруге болмайды',
  active_orders: 'Алдымен белсенді тапсырыстарды аяқтаңыз',
  pending_refunds: 'Ақша қайтару аяқталғанша аккаунтты жою мүмкін емес',
};

export function useDeleteAccount() {
  const { t, tt } = useT();
  const toast = useToast();
  const { forget } = useAuth();
  const packs = usePacks();
  const bonus = useBonus();
  const pin = usePinGate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const preview = useDeletePreview(open);

  const p = preview.data;
  const active = (packs.data ?? []).filter((x) => x.status === 'active' && x.unitsLeft > 0);
  const units = active.reduce((a, x) => a + x.unitsLeft, 0);
  const activePacks = p ? p.activePacks : active.length;
  const balance = p ? p.bonus : (bonus.data?.balance ?? 0);
  const lines = [
    activePacks
      ? (p && p.totalValue > 0 ? tt('{0} белсенді пакет ({1}) жабылады', [activePacks, money(p.totalValue)]) : tt('{0} белсенді пакет ({1} бірлік) жабылады', [activePacks, units]))
      : t('Белсенді пакет жоқ'),
    ...(p?.carryPacks ? [tt('Мерзімі өткен {0} пакеттің көшіру мүмкіндігі жойылады', [p.carryPacks])] : []),
    ...(p?.pendingGifts ? [tt('Жолдағы {0} сыйлық қайтарылмайды', [p.pendingGifts])] : []),
    ...(balance ? [tt('{0} бонус күйеді', [money(balance)])] : []),
    t('Чектер заң талап ететін мерзімге дейін сақталады'),
  ];
  const blockerLines = (p?.blockers ?? []).map((b) => t(BLOCKER_KEY[b] ?? 'Жою әзірге мүмкін емес'));
  const blocked = blockerLines.length > 0;

  const remove = () => {
    if (blocked) return;
    setBusy(true);
    pin.gate(async () => {
      await deleteAccount();
      setOpen(false);
      await forget();
      toast(t('Аккаунт жойылды'));
      setBusy(false);
      router.replace('/profile' as never);
    }, (e) => {
      setBusy(false);
      const code = e instanceof ApiError ? e.code : '';
      toast(t(BLOCKER_KEY[code] ?? 'Жойылмады. Қайталап көріңіз'), 'error');
    },
    { title: t('Аккаунтты жою'), onCancel: () => setBusy(false) });
  };

  const sheet = (
    <>
      <DeleteSheet open={open} onClose={() => setOpen(false)} onConfirm={remove} busy={busy} lines={lines} blocked={blocked} blockerLines={blockerLines} />
      {pin.sheet}
    </>
  );
  return { open: () => setOpen(true), sheet };
}
