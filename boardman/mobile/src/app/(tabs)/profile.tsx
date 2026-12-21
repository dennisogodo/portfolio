import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Badges, StatTable } from '@/Badges';
import { api } from '@/lib/api';
import { useApp } from '@/lib/live';
import { C, F } from '@/theme';
import { Avatar, Card, H, Icon, Loading, Row, Screen, Section, T, type IconName } from '@/ui';

export default function Profile() {
  const { me, games, refresh, toast } = useApp();
  if (!me) return <Screen><Loading /></Screen>;
  const sum = (k: 'wins' | 'losses' | 'draws') => me.stats.reduce((a, s) => a + s[k], 0);
  const photo = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.6 });
    if (r.canceled) return;
    try {
      const blob = await (await fetch(r.assets[0].uri)).blob();
      if (blob.size > 1024 * 1024) return toast('Choose a picture smaller than 1 MB');
      await api('PUT', '/me/avatar', blob, ['image/png', 'image/webp'].includes(blob.type) ? blob.type : 'image/jpeg');
      await refresh();
    } catch (e) { toast((e as Error).message); }
  };
  const fav = async (g: (typeof games)[number]['id']) => { try { await api('PATCH', '/me', { favouriteGames: me.favouriteGames.includes(g) ? me.favouriteGames.filter((x) => x !== g) : [...me.favouriteGames, g] }); await refresh(); } catch (e) { toast((e as Error).message); } };
  const link = (icon: IconName, title: string, to: string, badge?: number) => <Pressable accessibilityRole="button" onPress={() => router.push(to as any)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 50 }}><Icon name={icon} color={C.gold} /><T style={{ flex: 1 }}>{title}</T>{!!badge && <T bold color={C.gold}>{badge} new</T>}</Pressable>;
  return (
    <Screen title="Profile">
      <Row gap={16}>
        <Pressable accessibilityRole="button" accessibilityLabel="Change profile picture" onPress={photo}><Avatar id={me.id} name={me.username} version={me.avatarVersion} size={84} ring={C.gold} /></Pressable>
        <View style={{ flex: 1, gap: 2 }}><H size={26} lines={1}>{me.username}</H>
          <Pressable accessibilityRole="button" accessibilityLabel={`Copy player ID ${me.playerId}`} onPress={async () => { await Clipboard.setStringAsync(me.playerId); toast('Player ID copied', 'info'); }}><T muted>{me.playerId}</T></Pressable>
          {!!me.bio && <T size={14}>{me.bio}</T>}
        </View>
      </Row>
      <Card><Row style={{ justifyContent: 'space-around' }}>{([['Won', sum('wins')], ['Lost', sum('losses')], ['Drawn', sum('draws')]] as const).map(([l, n]) => <View key={l} style={{ alignItems: 'center' }}><H size={26} style={{ fontFamily: F.bold }}>{n}</H><T muted size={13}>{l}</T></View>)}</Row></Card>
      <Card style={{ gap: 0, paddingVertical: 4 }}>{link('people', 'Friends', '/friends')}{link('bell', 'Notifications', '/notifications', me.unread)}{link('gear', 'Privacy and settings', '/settings')}</Card>
      <Section title="Game record"><StatTable stats={me.stats} /></Section>
      <Section title="Favourite games"><Row gap={8} style={{ flexWrap: 'wrap' }}>{games.map((g) => { const on = me.favouriteGames.includes(g.id); return <Pressable key={g.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={g.name} onPress={() => fav(g.id)} style={{ minHeight: 42, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: on ? C.gold : C.line, backgroundColor: on ? C.greenLift : C.surface }}><T size={14} color={on ? C.text : C.muted}>{g.name}</T></Pressable>; })}</Row></Section>
      <Section title="Achievements"><Badges earned={me.badges} /></Section>
    </Screen>
  );
}
