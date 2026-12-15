import { trackResult, uncertainWrite } from '../services/saveState';
import React, { useEffect, useRef, useState } from 'react';
import { View, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../config/supabase';
import { Visit } from '../types/travel';
import { formatDateIt } from '../utils/dates';
import { MAX_MEMORY_PHOTOS, uploadMeetingPhoto, removeMeetingPhoto } from '../services/storage';
import { Button, Card, EmptyState, Input, T } from '../ui/primitives';
import { Icon } from '../ui/Icon';
import { useToast } from '../ui/Toast';
import { useTheme } from '../theme/ThemeProvider';
import { MemoryPhotoFrame } from './MemoryPhotoFrame';
import { MemoryPhotoEditor } from './MemoryPhotoEditor';
import { VisitCover } from './VisitCover';
import { VisitCoverCredit } from './VisitCoverCredit';
import { movePhoto, uploadMemoryBatch } from '../services/memoryBatch';
import { PhotoLayouts } from '../features/memories/photoLayout';

/** Card del diario: foto a tutta larghezza, titolo, pensiero e desideri realizzati. */
export const MemoryCard: React.FC<{
  visit: Visit;
  doneWishes: string[];
  onOpen: () => void;
}> = ({ visit, doneWishes, onOpen }) => {
  const { c, r, s } = useTheme();
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Apri ricordo ${visit.title}`} activeOpacity={0.9} onPress={onOpen}>
      <Card padded={false}>
        <VisitCover visit={visit} height={180} />
        <VisitCoverCredit visit={visit} compact />
        <View style={{ padding: s.lg, gap: 4 }}>
          <T v="title">{visit.title}</T>
          <T tone="muted">
            {formatDateIt(visit.start_date)}
            {visit.end_date !== visit.start_date ? ` → ${formatDateIt(visit.end_date)}` : ''}
            {visit.meeting_point || visit.location ? ` · ${visit.meeting_point || visit.location}` : ''}
          </T>
          {visit.memory_notes ? <T style={{ marginTop: 6, fontStyle: 'italic' }} numberOfLines={3}>“{visit.memory_notes}”</T> : null}
          {doneWishes.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {doneWishes.map((w) => (
                <View key={w} style={{ flexDirection: 'row', gap: 4, alignItems: 'center', backgroundColor: c.surfaceAlt, borderRadius: r.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <Icon name="check" size={14} color={c.success} />
                  <T tone="muted">{w}</T>
                </View>
              ))}
            </View>
          )}
        </View>
      </Card>
    </TouchableOpacity>
  );
};

/** Editor del ricordo (scheda "Ricordi" dell'incontro): nota e foto su Supabase Storage. */
export const MemoryEditor: React.FC<{ visit: Visit; doneWishes: string[]; onChanged: () => void }> = ({ visit, doneWishes, onChanged }) => {
  const { c, r, s } = useTheme();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const [galleryWidth, setGalleryWidth] = useState(Math.min(width - 2 * s.lg, 560));
  const [photoIndex, setPhotoIndex] = useState(0);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const saved = visit.memory_photos || [];
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(visit.memory_notes || '');
  const [photos, setPhotos] = useState<string[]>(saved);
  const [layouts, setLayouts] = useState<PhotoLayouts>(visit.memory_photo_settings ?? {});
  const [photoQueue, setPhotoQueue] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const mounted = useRef(false);
  const selecting = useRef(false);
  const saveLock = useRef(false);
  const baseline = useRef({ note: visit.memory_notes || '', photos: saved, settings: visit.memory_photo_settings ?? {} });
  const uploaded = useRef<string[]>([]);
  const uncertainSave = useRef(false);
  useEffect(() => { const life = mounted; life.current = true; return () => { life.current = false; }; }, []);

  const start = () => {
    baseline.current = { note: visit.memory_notes || '', photos: [...saved], settings: visit.memory_photo_settings ?? {} };
    uploaded.current = [];
    uncertainSave.current = false;
    setNote(visit.memory_notes || '');
    setPhotos(saved);
    setLayouts(visit.memory_photo_settings ?? {});
    setEditing(true);
  };

  const cancel = async () => {
    if (saveLock.current || selecting.current) return;
    saveLock.current = true;
    setSaving(true);
    try {
    // A lost RPC response may hide a committed save. Check before discarding
    // session uploads, otherwise Cancel could delete photos already in the DB.
    if (uploaded.current.length && !uncertainSave.current) {
        const { data, error } = await supabase.from('visits').select('memory_photos').eq('id', visit.id).single();
        if (error || !data) throw new Error('Non è possibile verificare le foto salvate. Riprova quando la connessione è disponibile.');
        await Promise.all(uploaded.current.filter(p => !data.memory_photos?.includes(p)).map((p) => removeMeetingPhoto(p).catch(() => {})));
    }
    uploaded.current = [];
    setPhotoQueue([]);
    setEditing(false);
    } catch (e: any) {
      toast.error(e?.message || 'Impossibile verificare le foto salvate.');
    } finally {
      saveLock.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const pick = async () => {
    if (selecting.current || saveLock.current) return;
    const remaining = MAX_MEMORY_PHOTOS - photos.length;
    if (remaining <= 0) return toast.error(`Puoi caricare al massimo ${MAX_MEMORY_PHOTOS} foto`);
    selecting.current = true;
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: remaining > 1, selectionLimit: remaining, quality: 1 });
      if (res.canceled || !mounted.current) return;
      if (res.assets.length > remaining) return toast.error(`Puoi aggiungere ancora ${remaining} foto`);
      setUploading(true);
      const urls = await uploadMemoryBatch(res.assets.slice(0, remaining),
        asset => uploadMeetingPhoto(visit.id, asset, () => mounted.current),
        removeMeetingPhoto, () => mounted.current);
      setPhotos((prev) => [...prev, ...urls].slice(0, MAX_MEMORY_PHOTOS));
      uploaded.current.push(...urls);
      if (urls.length === 1) setPhotoQueue(urls);
    } catch (e: any) {
      if (mounted.current) toast.error("Impossibile caricare la foto: " + (e?.message || e));
    } finally {
      selecting.current = false;
      if (mounted.current) setUploading(false);
    }
  };

  const save = async () => {
    if (saveLock.current || selecting.current) return;
    saveLock.current = true;
    setSaving(true);
    try {
    const settings = Object.fromEntries(Object.entries(layouts).filter(([uri]) => photos.includes(uri)));
    const { error } = await trackResult(() => supabase.rpc('save_visit_memory', { p_visit: visit.id, p_expected: baseline.current, p_note: note, p_photos: photos, p_settings: settings }));
    if (error) {
      // A request may still commit after a timeout. Even an immediate SELECT
      // cannot prove it will not commit later; quarantine these files instead.
      uncertainSave.current ||= uncertainWrite(error) || !/^[0-9A-Z]{5}$/.test(error.code ?? '');
      return toast.error("Impossibile salvare il ricordo: " + error.message);
    }
    await Promise.all([...new Set([...baseline.current.photos, ...uploaded.current])].filter((p) => !photos.includes(p)).map((p) => removeMeetingPhoto(p).catch(() => {})));
    uploaded.current = [];
    setEditing(false);
    toast.success('Ricordo salvato');
    onChanged();
    } catch (e: any) {
      uncertainSave.current = true;
      toast.error('Impossibile salvare il ricordo: ' + (e?.message || e));
    } finally {
      saveLock.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const shown = editing ? photos : saved;
  const gallery = useRef<ScrollView>(null);
  const selected = Math.max(0, Math.min(photoIndex, shown.length - 1));
  const move = (step: -1 | 1) => {
    setPhotos(previous => movePhoto(previous, selected, step));
    setPhotoIndex(selected + step);
    gallery.current?.scrollTo({ x: (selected + step) * (galleryWidth + 8), animated: false });
  };
  const shownLayouts = editing ? layouts : visit.memory_photo_settings;
  const empty = !visit.memory_notes && saved.length === 0 && !editing;

  return (
    <View style={{ gap: s.lg }}>
      {doneWishes.length > 0 && (
        <Card>
          <T v="title" style={{ marginBottom: 6 }}>Desideri realizzati</T>
          {doneWishes.map((w) => (
            <View key={w} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 32 }}>
              <Icon name="check" size={18} color={c.success} />
              <T>{w}</T>
            </View>
          ))}
        </Card>
      )}

      {empty ? (
        <Card>
          <EmptyState
            icon="camera"
            title="Nessun ricordo ancora"
            hint={`Aggiungi fino a ${MAX_MEMORY_PHOTOS} foto e un pensiero su questo incontro.`}
            action={<Button label="Aggiungi ricordo" icon="plus" onPress={start} />}
          />
        </Card>
      ) : (
        <>
          {shown.length > 0 && (
            <View style={{ width: '100%', maxWidth: 560 }} onLayout={event => {
              const next = event.nativeEvent.layout.width;
              if (next > 0) setGalleryWidth(next);
            }}>
            <ScrollView ref={gallery} horizontal showsHorizontalScrollIndicator={false} snapToInterval={galleryWidth + 8} decelerationRate="fast"
              style={{ height: galleryWidth / (ratios[shown[Math.min(photoIndex, shown.length - 1)]] ?? 1), flexGrow: 0 }}
              contentContainerStyle={{ gap: 8, alignItems: 'flex-start' }} scrollEventThrottle={16}
              onScroll={event => setPhotoIndex(Math.max(0, Math.min(shown.length - 1, Math.round(event.nativeEvent.contentOffset.x / (galleryWidth + 8)))))}>
              {shown.map((url, index) => (
                <View key={url}>
                  <MemoryPhotoFrame preview={Math.abs(index - Math.min(photoIndex, shown.length - 1)) > 1} uri={url} layout={shownLayouts?.[url]} onAspectRatio={ratio => setRatios(previous => previous[url] === ratio ? previous : { ...previous, [url]: ratio })}
                    style={{ width: galleryWidth, borderRadius: r.lg, backgroundColor: c.surfaceAlt }} />
                  {editing && (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Rimuovi foto"
                      disabled={uploading || saving}
                      onPress={() => setPhotos(photos.filter((p) => p !== url))}
                      style={{ position: 'absolute', top: 10, right: 10, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Icon name="trash" size={20} color="#FFFFFF" />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </ScrollView>
            </View>
          )}
          {editing && shown.length > 0 && (
            <View style={{ gap: s.sm }}>
              <Button variant="secondary" label={`Inquadra foto ${selected + 1} di ${shown.length}`} icon="edit"
                disabled={uploading || saving} onPress={() => setPhotoQueue([shown[selected]])} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s.sm }}>
                <Button small variant="secondary" label="Sposta prima" disabled={uploading || saving || selected === 0} onPress={() => move(-1)} />
                <Button small variant="secondary" label="Sposta dopo" disabled={uploading || saving || selected === shown.length - 1} onPress={() => move(1)} />
              </View>
            </View>
          )}

          {editing ? (
            <Card>
              <View style={{ gap: s.md }}>
                <Input label="Un pensiero su questo incontro" placeholder="Cosa vi porterete dietro..." multiline editable={!saving} value={note} onChangeText={setNote} style={{ minHeight: 100, textAlignVertical: 'top' }} />
                <Button
                  label={`Aggiungi foto (${photos.length}/${MAX_MEMORY_PHOTOS})`}
                  icon="camera"
                  variant="secondary"
                  onPress={pick}
                  loading={uploading}
                  disabled={saving || photos.length >= MAX_MEMORY_PHOTOS}
                />
                <View style={{ flexDirection: 'row', gap: s.sm }}>
                  <Button label="Salva ricordo" onPress={save} loading={saving} disabled={uploading} style={{ flex: 2 }} />
                  <Button label="Annulla" variant="secondary" onPress={cancel} disabled={uploading || saving} style={{ flex: 1 }} />
                </View>
              </View>
            </Card>
          ) : (
            <Card>
              {visit.memory_notes ? <T style={{ fontStyle: 'italic' }}>“{visit.memory_notes}”</T> : <T tone="muted">Nessun pensiero scritto.</T>}
              <Button label="Modifica ricordo" icon="edit" variant="secondary" onPress={start} style={{ marginTop: s.md, alignSelf: 'flex-start' }} />
            </Card>
          )}
        </>
      )}
      {photoQueue[0] && <MemoryPhotoEditor key={photoQueue[0]} uri={photoQueue[0]} initial={layouts[photoQueue[0]]}
        onClose={() => setPhotoQueue([])} onConfirm={layout => {
          setLayouts(previous => ({ ...previous, [photoQueue[0]]: layout }));
          setPhotoQueue(previous => previous.slice(1));
        }} />}
    </View>
  );
};
