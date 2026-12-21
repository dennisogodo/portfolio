import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useApp } from '@/lib/live';
import { C, F } from '@/theme';
import { Icon, type IconName } from '@/ui';

export default function TabLayout() {
  const { me, signedIn } = useApp();
  if (!signedIn) return <Redirect href="/welcome" />;
  const tab = (name: string, title: string, icon: IconName, badge?: number) => (
    <Tabs.Screen name={name} options={{ title, tabBarIcon: ({ color }) => <Icon name={icon} color={String(color)} />, tabBarBadge: badge || undefined, tabBarBadgeStyle: { backgroundColor: C.gold, color: C.ink } }} />
  );
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.gold, tabBarInactiveTintColor: C.muted, tabBarLabelStyle: { fontFamily: F.medium, fontSize: 11 }, tabBarStyle: { backgroundColor: C.surface, borderTopColor: C.line }, sceneStyle: { backgroundColor: C.bg } }}>
      {tab('index', 'Home', 'home')}{tab('games', 'Games', 'games')}{tab('rooms', 'Boardrooms', 'rooms', me?.invitations)}{tab('wallet', 'Wallet', 'wallet')}{tab('profile', 'Profile', 'profile')}
    </Tabs>
  );
}
