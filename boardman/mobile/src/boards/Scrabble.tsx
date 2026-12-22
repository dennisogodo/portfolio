import { PREMIUM, scorePlacement, TILE_VALUES, type Placement } from '@boardman/engine';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Drop, Wood } from '@/fx';
import { C, F } from '@/theme';
import { Button, Row, Sheet, T } from '@/ui';
import type { BoardProps } from './types';

const TINT: Record<string, string> = { '3': '#E0352F', '2': '#FF9FA0', t: '#1C78D6', d: '#8AD2F7', '.': '#F3EBD3' };
const TAG: Record<string, string> = { '3': 'TW', '2': 'DW', t: 'TL', d: 'DL', '.': '' };

function Tile({ letter, size, blank, fresh, on }: { letter: string; size: number; blank?: boolean; fresh?: boolean; on?: boolean }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.16, backgroundColor: on ? C.gold : fresh ? '#FFE7A6' : '#F2D49B', borderWidth: Math.max(1, size * 0.045), borderTopColor: '#FFF6DC', borderLeftColor: '#FFEFC8', borderRightColor: '#C08E45', borderBottomColor: '#A06E2B', boxShadow: `0 ${size * 0.05}px ${size * 0.1}px rgba(40,18,0,0.55)`, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: F.bold, fontSize: size * 0.58, lineHeight: size * 0.78, color: blank ? '#8A2F2A' : C.ink }}>{letter === '_' ? '' : letter}</Text>
      {size > 21 && letter !== '_' && <Text style={{ position: 'absolute', right: size * 0.08, bottom: size * 0.02, fontFamily: F.bold, fontSize: size * 0.24, color: C.ink }}>{blank ? 0 : TILE_VALUES[letter]}</Text>}
    </View>
  );
}
type Put = Placement & { slot: number };

export function ScrabbleBoard({ view, seat, myTurn, width, names, send }: BoardProps) {
  const rack: string[] = view.rack;
  const [order, setOrder] = useState<number[]>([]);
  const [put, setPut] = useState<Put[]>([]);
  const [slot, setSlot] = useState<number | null>(null);
  const [blankAt, setBlankAt] = useState<{ r: number; c: number; slot: number } | null>(null);
  const [swap, setSwap] = useState<number[] | null>(null);
  // Anything that changes the rack or board invalidates tiles laid out but not played.
  const key = rack.join('') + view.board.flat().join('');
  useEffect(() => { setOrder(rack.map((_, i) => i)); setPut([]); setSlot(null); setBlankAt(null); setSwap(null); }, [key]);
  const cell = Math.floor((width - 34) / 15), board = cell * 15 + 14, frame = board + 20;
  const preview = useMemo(() => {
    if (!put.length) return null;
    try { const r = scorePlacement(view.board, put); return { ok: true, text: `${r.words.join(', ')} for ${r.points}` }; } catch (e) { return { ok: false, text: (e as Error).message }; }
  }, [put, view.board]);
  const lay = (r: number, c: number, s: number, letter: string, blank: boolean) => { setPut((p) => [...p, { r, c, letter, blank, slot: s }]); setSlot(null); };
  const tap = (r: number, c: number) => {
    const mine = put.find((p) => p.r === r && p.c === c);
    if (mine) return setPut(put.filter((p) => p !== mine));
    if (slot === null || view.board[r][c]) return;
    if (rack[slot] === '_') setBlankAt({ r, c, slot }); else lay(r, c, slot, rack[slot], false);
  };
  const last = view.last;
  const rackSize = Math.min(50, Math.floor((width - 36) / 7));
  return (
    <View style={{ gap: 12 }}>
      <View style={{ alignSelf: 'center', width: frame, height: frame, padding: 10, borderRadius: 12, boxShadow: '0 10px 24px rgba(0,0,0,0.5)' }}><Wood w={frame} h={frame} tone="#7A431F" r={12} /><View style={{ backgroundColor: '#B9A67C', gap: 1 }}>
        {(view.board as string[][]).map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 1 }}>
            {row.map((ch, c) => {
              const mine = put.find((p) => p.r === r && p.c === c), p = PREMIUM[r][c];
              const recent = last?.cells.some(([y, x]: [number, number]) => y === r && x === c);
              return (
                <Pressable key={c} testID={`cell-${r}-${c}`} onPress={() => tap(r, c)} disabled={seat === null} accessibilityLabel={`Row ${r + 1}, column ${c + 1}${ch ? `, ${ch.toUpperCase()}` : mine ? `, ${mine.letter}, not yet played` : TAG[p] ? `, ${TAG[p]}` : ''}`}
                  style={{ width: cell, height: cell, backgroundColor: TINT[p], alignItems: 'center', justifyContent: 'center' }}>
                  {ch ? (recent ? <Drop from={-26} delay={(r + c) % 6 * 50}><Tile letter={ch.toUpperCase()} blank={ch !== ch.toUpperCase()} size={cell} fresh /></Drop> : <Tile letter={ch.toUpperCase()} blank={ch !== ch.toUpperCase()} size={cell} />) : mine ? <Tile letter={mine.letter} blank={mine.blank} size={cell} on />
                    : <Text style={{ fontFamily: F.bold, fontSize: cell * 0.36, color: p === '3' || p === 't' ? '#fff' : '#33413A' }}>{r === 7 && c === 7 ? '★' : TAG[p]}</Text>}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View></View>
      <Row style={{ justifyContent: 'space-between' }}>
        <T size={14} muted style={{ flex: 1 }} lines={2}>{last ? (last.kind === 'play' ? `${names[last.seat]}: ${last.words.join(', ')} for ${last.points}` : `${names[last.seat]} ${last.kind === 'pass' ? 'passed' : 'exchanged tiles'}`) : 'Cover the star with the first word'}</T>
        <T size={14} bold>{view.bagCount} in bag</T>
      </Row>
      {seat !== null && !view.result && <>
        <Row gap={4} style={{ justifyContent: 'center', height: rackSize + 22, paddingBottom: 12, paddingTop: 6 }}><Wood w={width} h={rackSize + 22} tone="#8A4F24" /><View style={{ position: 'absolute', left: 6, right: 6, bottom: 4, height: 9, borderRadius: 4, backgroundColor: '#5B2F10', borderTopWidth: 1.5, borderColor: '#C98848' }} />
          {order.filter((i) => i < rack.length).map((i) => put.some((p) => p.slot === i) ? <View key={i} style={{ width: rackSize, height: rackSize }} /> : (
            <Pressable key={i} testID={`rack-${i}`} accessibilityRole="button" accessibilityLabel={`${rack[i] === '_' ? 'Blank' : rack[i]} tile${slot === i ? ', selected' : ''}`} onPress={() => setSlot(slot === i ? null : i)}><Tile letter={rack[i]} size={rackSize} on={slot === i} /></Pressable>
          ))}
        </Row>
        <T center size={14} bold color={preview ? (preview.ok ? C.success : C.muted) : C.muted}>{preview?.text ?? (slot !== null ? 'Tap a square to place it' : 'Tap a tile, then a square')}</T>
        <Row gap={8}>
          <Button title="Play" style={{ flex: 1.4 }} disabled={!myTurn || !preview?.ok} onPress={() => send({ type: 'place', tiles: put.map(({ slot: _s, ...t }) => t) })} />
          {put.length ? <Button kind="quiet" title="Recall" style={{ flex: 1 }} onPress={() => setPut([])} /> : <Button kind="quiet" title="Shuffle" style={{ flex: 1 }} onPress={() => setOrder([...order].sort(() => Math.random() - 0.5))} />}
        </Row>
        <Row gap={8}>
          <Button small kind="quiet" title="Exchange" style={{ flex: 1 }} disabled={!myTurn || view.bagCount < 7} onPress={() => { setPut([]); setSwap([]); }} />
          <Button small kind="quiet" title="Pass" style={{ flex: 1 }} disabled={!myTurn} onPress={() => send({ type: 'pass' })} />
        </Row>
      </>}
      <Sheet open={!!blankAt} onClose={() => setBlankAt(null)} title="Blank stands for">
        <Row style={{ flexWrap: 'wrap', justifyContent: 'center' }} gap={8}>{[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => <Pressable key={l} accessibilityRole="button" accessibilityLabel={l} onPress={() => { const b = blankAt!; setBlankAt(null); lay(b.r, b.c, b.slot, l, true); }}><Tile letter={l} size={44} blank /></Pressable>)}</Row>
      </Sheet>
      <Sheet open={!!swap} onClose={() => setSwap(null)} title="Exchange tiles">
        <T muted>Choose the tiles to put back. This uses your turn.</T>
        <Row gap={6} style={{ justifyContent: 'center' }}>{rack.map((l, i) => <Pressable key={i} accessibilityRole="button" accessibilityLabel={l === '_' ? 'Blank' : l} onPress={() => setSwap((s) => (s!.includes(i) ? s!.filter((x) => x !== i) : [...s!, i]))}><Tile letter={l} size={rackSize} on={swap?.includes(i)} /></Pressable>)}</Row>
        <Button title={`Exchange ${swap?.length || ''}`.trim()} disabled={!swap?.length || !myTurn} onPress={() => { const letters = swap!.map((i) => rack[i]); setSwap(null); return send({ type: 'exchange', letters }); }} />
      </Sheet>
    </View>
  );
}
