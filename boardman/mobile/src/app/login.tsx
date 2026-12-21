import { router } from 'expo-router';
import { useState } from 'react';
import { send } from '@/lib/api';
import { useApp } from '@/lib/live';
import { Button, Field, Screen, T } from '@/ui';

export default function Login() {
  const { signIn } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setError(null);
    try { await signIn((await send('/auth/login', { email: email.trim(), password })).token); } catch (e) { setError((e as Error).message); }
  };
  return (
    <Screen title="Sign in" back>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={go} error={error} />
      <Button title="Sign in" disabled={!email || !password} onPress={go} />
      <Button kind="quiet" title="Forgot password" onPress={() => router.push('/forgot')} />
      <T muted center size={14}>New here? Go back to create an account.</T>
    </Screen>
  );
}
