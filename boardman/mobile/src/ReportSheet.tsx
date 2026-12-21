import { useState } from 'react';
import { send } from './lib/api';
import { useApp } from './lib/live';
import { Button, Choice, Field, Sheet, T } from './ui';

export function ReportSheet({ open, onClose, subject, room }: { open: boolean; onClose: () => void; subject?: string; room?: string }) {
  const { toast } = useApp();
  const [reason, setReason] = useState('cheating');
  const [details, setDetails] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title={room ? 'Report this game' : 'Report player'}>
      <Choice scroll value={reason} onChange={setReason} options={[['cheating', 'Cheating'], ['abuse', 'Abuse'], ['fraud', 'Fraud'], ['dispute', 'Wrong result'], ['other', 'Other']].map(([value, label]) => ({ value, label }))} />
      <Field label="What happened?" multiline value={details} onChangeText={setDetails} maxLength={1000} style={{ minHeight: 100, paddingTop: 12, textAlignVertical: 'top' }} />
      <T muted size={14}>Every move is recorded, so we can review the whole game.</T>
      <Button title="Send report" onPress={async () => { try { await send('/reports', { subject, room, reason, details }); toast('Report sent', 'info'); onClose(); } catch (e) { toast((e as Error).message); } }} />
    </Sheet>
  );
}
