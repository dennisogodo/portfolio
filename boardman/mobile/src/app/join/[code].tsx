import { Redirect, useLocalSearchParams } from 'expo-router';
import { useFetch } from '@/lib/live';
import { Loading, Screen } from '@/ui';

/** Opened from a shared invitation link. */
export default function Join() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { data, error, reload } = useFetch<{ id: string }>(`/rooms/code/${encodeURIComponent(code)}`);
  if (data) return <Redirect href={`/room/${data.id}?code=${code}`} />;
  return <Screen title="Invitation" back><Loading error={error} onRetry={reload} /></Screen>;
}
