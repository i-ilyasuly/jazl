// Аккаунтты жою (App Store / Google Play талабы): Duet 07-де Профильден алынып, «Қауіпсіздік» ішіне көшті
// (Профильдегі «Қауіпсіздік» жолының түсініктемесі: «…, аккаунтты жою»). Парақта белсенді пакеттер (features.bonus қосулы болса, бонус та) не болатыны ашық жазылады.
import { router } from 'expo-router';
import { useState } from 'react';

import { ApiError } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { money, useT } from '@/i18n';
import { usePacks } from '@/packs/api';
import { usePinGate } from '@/packs/PinSheet';
import { deleteAccount, useBonus } from '@/profile/api';
import { DeleteSheet } from '@/profile/sheets';
import { useToast } from '@/ui/Feedback';

export function useDeleteAccount() {
  const { t, tt } = useT();
  const toast = useToast();
  const { forget } = useAuth();
  const packs = usePacks();
  const bonus = useBonus();
  const pin = usePinGate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const active = (packs.data ?? []).filter((p) => p.status === 'active' && p.unitsLeft > 0);
  const units = active.reduce((a, p) => a + p.unitsLeft, 0);
  const balance = bonus.data?.balance ?? 0;
  const lines = [
    active.length ? tt('{0} белсенді пакет ({1} бірлік) жабылады', [active.length, units]) : t('Белсенді пакет жоқ'),
    ...(balance ? [tt('{0} бонус күйеді', [money(balance)])] : []),
    t('Чектер заң талап ететін мерзімге дейін сақталады'),
  ];
  const remove = () => {
    setBusy(true);
    pin.gate(async () => {
      await deleteAccount();
      setOpen(false);
      await forget();
      toast(t('Аккаунт жойылды'));
      setBusy(false);
      router.replace('/profile' as never);
    }, (e) => { setBusy(false); toast(e instanceof ApiError && e.code === 'active_orders' ? t('Алдымен белсенді тапсырыстарды аяқтаңыз') : t('Жойылмады. Қайталап көріңіз'), 'error'); },
    { title: t('Аккаунтты жою'), onCancel: () => setBusy(false) });
  };

  const sheet = (
    <>
      <DeleteSheet open={open} onClose={() => setOpen(false)} onConfirm={remove} busy={busy} lines={lines} />
      {pin.sheet}
    </>
  );
  return { open: () => setOpen(true), sheet };
}
