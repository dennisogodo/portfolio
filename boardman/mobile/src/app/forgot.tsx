import { useState } from 'react';
import { send } from '@/lib/api';
import { useApp } from '@/lib/live';
import { Button, Field, Screen, T } from '@/ui';

export default function Forgot() {
  const { signIn } = useApp();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>) => async () => { setError(null); try { await fn(); } catch (e) { setError((e as Error).message); } };
  return (
    <Screen title="Reset password" back>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" editable={!sent} error={sent ? null : error} />
      {!sent ? <Button title="Send code" disabled={!email} onPress={run(async () => { await send('/auth/forgot', { email: email.trim() }); setSent(true); })} /> : <>
        <T muted>If that email has an account, a six-digit code is on its way. It lasts 15 minutes.</T>
        <Field label="Code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" />
        <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry hint="At least 8 characters" error={error} />
        <Button title="Change password" disabled={code.length !== 6 || password.length < 8} onPress={run(async () => {
          await send('/auth/reset', { email: email.trim(), code, password });
          await signIn((await send('/auth/login', { email: email.trim(), password })).token);
        })} />
      </>}
    </Screen>
  );
}
