import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { send } from '@/lib/api';
import { COUNTRIES } from '@/lib/countries';
import { useApp } from '@/lib/live';
import { C } from '@/theme';
import { Button, Field, Row, Screen, Sheet, T } from '@/ui';

export default function Register() {
  const { signIn } = useApp();
  const [f, setF] = useState({ email: '', username: '', password: '', day: '', month: '', year: '' });
  const [country, setCountry] = useState('NG');
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const found = useMemo(() => COUNTRIES.filter(([, n]) => n.toLowerCase().includes(q.toLowerCase())).slice(0, 60), [q]);
  const go = async () => {
    setError(null);
    try {
      const dateOfBirth = `${f.year.padStart(4, '0')}-${f.month.padStart(2, '0')}-${f.day.padStart(2, '0')}`;
      const r = await send('/auth/register', { email: f.email.trim(), username: f.username.trim(), password: f.password, dateOfBirth, country });
      await signIn(r.token);
    } catch (e) { setError((e as Error).message.replace(/^dateOfBirth: .*/, 'Enter a real date of birth').replace(/^\w+: /, '')); }
  };
  return (
    <Screen title="Create an account" back>
      <Field label="Username" value={f.username} onChangeText={set('username')} autoCapitalize="none" autoCorrect={false} maxLength={20} hint="Other players see this. 3 to 20 letters, numbers or underscores." />
      <Field label="Email" value={f.email} onChangeText={set('email')} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      <Field label="Password" value={f.password} onChangeText={set('password')} secureTextEntry autoComplete="new-password" hint="At least 8 characters" />
      <View style={{ gap: 6 }}>
        <T bold size={14}>Date of birth</T>
        <Row>
          {([['day', 'Day', 2], ['month', 'Month', 2], ['year', 'Year', 4]] as const).map(([k, l, n]) => <View key={k} style={{ flex: n === 4 ? 1.4 : 1 }}><Field label={l} value={f[k]} onChangeText={(v) => set(k)(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={n} /></View>)}
        </Row>
        <T muted size={13}>Never shown to others. Some features have an age limit.</T>
      </View>
      <View style={{ gap: 6 }}>
        <T bold size={14}>Country</T>
        <Button kind="quiet" title={COUNTRIES.find(([c]) => c === country)![1]} onPress={() => setPicking(true)} />
      </View>
      {error && <T color={C.errorText}>{error}</T>}
      <Button title="Create account" disabled={Object.values(f).some((v) => !v)} onPress={go} />
      <Sheet open={picking} onClose={() => setPicking(false)} title="Country">
        <Field label="Search" value={q} onChangeText={setQ} autoCorrect={false} />
        {found.map(([c, n]) => <Pressable key={c} accessibilityRole="button" onPress={() => { setCountry(c); setPicking(false); setQ(''); }} style={{ minHeight: 44, justifyContent: 'center' }}><T bold={c === country} color={c === country ? C.gold : C.text}>{n}</T></Pressable>)}
      </Sheet>
    </Screen>
  );
}
