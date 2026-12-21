import { router } from 'expo-router';
import { useState } from 'react';
import { send } from '@/lib/api';
import { useApp } from '@/lib/live';
import { Button, Field, Screen, T } from '@/ui';

export default function Verify() {
  const { me, refresh, toast } = useApp();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Screen title="Confirm your email" back>
      <T>We sent a six-digit code to {me?.email}.</T>
      <Field label="Code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" error={error} />
      <Button title="Confirm" disabled={code.length !== 6} onPress={async () => { setError(null); try { await send('/auth/verify', { code }); await refresh(); toast('Email confirmed', 'info'); router.replace('/'); } catch (e) { setError((e as Error).message); } }} />
      <Button kind="quiet" title="Send another code" onPress={async () => { try { await send('/auth/resend'); toast('Code sent', 'info'); } catch (e) { toast((e as Error).message); } }} />
    </Screen>
  );
}
