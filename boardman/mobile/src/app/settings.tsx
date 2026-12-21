import { useState } from 'react';
import { router } from 'expo-router';
import { api, send } from '@/lib/api';
import { prefs, setPref } from '@/lib/feedback';
import { useApp, useFetch } from '@/lib/live';
import { C } from '@/theme';
import { Button, Card, Choice, Field, Loading, Row, Screen, Section, T, Toggle } from '@/ui';

export default function Settings() {
  const { me, refresh, signOut, signIn, toast } = useApp();
  const blocks = useFetch<{ userId: string; username: string }[]>('/blocks');
  const [, redraw] = useState(0);
  const [username, setUsername] = useState(me?.username ?? '');
  const [bio, setBio] = useState(me?.bio ?? '');
  const [pw, setPw] = useState({ current: '', next: '' });
  if (!me) return <Screen title="Settings" back><Loading /></Screen>;
  const save = (b: object, done?: string) => async () => { try { await api('PATCH', '/me', b); await refresh(); if (done) toast(done, 'info'); } catch (e) { toast((e as Error).message.replace(/^\w+: /, '')); } };
  const pref = (k: 'sound' | 'vibration') => (v: boolean) => { void setPref(k, v); redraw((n) => n + 1); };
  return (
    <Screen title="Privacy and settings" back>
      <Section title="Profile"><Card><Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" maxLength={20} /><Field label="About you" value={bio} onChangeText={setBio} maxLength={160} /><Button small title="Save" disabled={username === me.username && bio === me.bio} onPress={save({ username, bio }, 'Saved')} /></Card></Section>
      <Section title="Privacy"><Card>
        <Toggle label="Show when I am online" value={me.showOnline} onChange={(v) => save({ showOnline: v })()} />
        <Toggle label="Nearby play" hint="Others see only a distance range" value={me.nearbyVisible} onChange={(v) => save({ nearbyVisible: v })()} />
        <T bold>Who can invite me</T><Choice value={me.allowInvites} onChange={(v) => save({ allowInvites: v })()} options={[{ value: 'everyone', label: 'Everyone' }, { value: 'friends', label: 'Friends' }, { value: 'nobody', label: 'Nobody' }]} />
      </Card></Section>
      <Section title="In games"><Card><Toggle label="Sound" value={prefs.sound} onChange={pref('sound')} /><Toggle label="Vibration" value={prefs.vibration} onChange={pref('vibration')} /></Card></Section>
      <Section title="Verification"><Card>
        <Row><T style={{ flex: 1 }}>Email</T>{me.verified ? <T bold color={C.success}>Confirmed</T> : <Button small title="Confirm" onPress={() => router.push('/verify')} />}</Row>
        <Row><T style={{ flex: 1 }}>Identity</T>{me.kycStatus === 'verified' ? <T bold color={C.success}>Verified</T> : me.kycStatus === 'pending' ? <T bold color={C.gold}>Under review</T> : <Button small title="Request a check" onPress={async () => { try { await send('/me/kyc'); await refresh(); toast('Request sent', 'info'); } catch (e) { toast((e as Error).message); } }} />}</Row>
      </Card></Section>
      <Section title="Password"><Card><Field label="Current password" secureTextEntry value={pw.current} onChangeText={(v) => setPw({ ...pw, current: v })} /><Field label="New password" secureTextEntry value={pw.next} onChangeText={(v) => setPw({ ...pw, next: v })} hint="Signs out your other devices" />
        <Button small title="Change password" disabled={!pw.current || pw.next.length < 8} onPress={async () => { try { const r = await send('/me/password', pw); await signIn(r.token); setPw({ current: '', next: '' }); toast('Password changed', 'info'); } catch (e) { toast((e as Error).message); } }} /></Card></Section>
      {!!blocks.data?.length && <Section title="Blocked players"><Card>{blocks.data.map((b) => <Row key={b.userId}><T style={{ flex: 1 }}>{b.username}</T><Button small kind="quiet" title="Unblock" onPress={async () => { await api('DELETE', `/blocks/${b.userId}`).catch(() => {}); await blocks.reload(); }} /></Row>)}</Card></Section>}
      <Button kind="quiet" title="Sign out" onPress={signOut} />
    </Screen>
  );
}
