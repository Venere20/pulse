import React, { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router, usePathname } from 'expo-router';
import { useAuth } from '../../state/Auth';
import { useAppDataFields } from '../../state/AppData';
import { useTheme } from '../../theme/ThemeProvider';
import { Screen, Header } from '../../ui/layout';
import { Button, Card, Chip, Input, T } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';
import { confirmAction } from '../../utils/confirm';
import { useDraftField } from '../drafts/useDraftField';
import { PulseButton } from '../../components/PulseButton';
import { LastPulseCard } from '../../components/LastPulseCard';
import { MOODS } from '../../components/MoodSelector';
import { PULSE_MESSAGE_MAX, PulseType } from '../../types/pulse';
import { supabase } from '../../config/supabase';
import { trackResult, uncertainWrite } from '../../services/saveState';
import { useFeatureAction } from '../FeatureFrame';
import { registerForPushNotificationsAsync, resetPushRegistration, setNativePushRegistration } from '../../services/notification';
import { personalPauseRuntime, personalPauseState } from './runtime.android';
import { personalPauseAllows } from './state';

interface Pause { active: boolean; busy: boolean; change: (active: boolean) => Promise<void> }
const Context = createContext<Pause>({ active: false, busy: false, change: async () => {} });

export function PersonalPauseProvider({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const owner = auth.profile && auth.email ? `${auth.profile.id}:${auth.email.toLowerCase()}` : '';
  return <PauseForAccount key={owner} owner={owner}>{children}</PauseForAccount>;
}
function PauseForAccount({ owner, children }: { owner: string; children: React.ReactNode }) {
  const { userId, refresh } = useAppDataFields(['userId', 'refresh']);
  const toast = useToast();
  const active = useSyncExternalStore(personalPauseState.subscribe, () => personalPauseState.read(owner), () => false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  // Layout effects run before push registration's passive effects on restart.
  useLayoutEffect(() => {
    personalPauseRuntime.owner = owner;
    return () => {
      if (personalPauseRuntime.owner === owner) {
        personalPauseRuntime.owner = '';
        personalPauseRuntime.changing = false;
      }
    };
  }, [owner]);
  const change = async (next: boolean) => {
    if (running.current || next === active) return;
    running.current = true;
    try { if (!await confirmAction(next ? 'Attiva cooling off personale' : 'Disattiva cooling off personale', next
      ? 'Su questo Android resteranno disponibili Pulse, Umore, Domanda del giorno e Preferisci. Tutte le notifiche saranno sospese fino alla disattivazione manuale. Webapp e partner restano invariati.'
      : 'Vuoi riattivare tutte le funzioni e le notifiche su questo Android?', next ? 'Attiva' : 'Disattiva')) return;
    setBusy(true);
    personalPauseRuntime.changing = true;
    try {
      if (next) {
        // Only the native destination is removed. The web subscription is untouched.
        if (!await setNativePushRegistration(null, () => personalPauseRuntime.owner === owner)) return;
        if (personalPauseRuntime.owner !== owner) return;
        await Notifications.cancelAllScheduledNotificationsAsync();
        await Notifications.dismissAllNotificationsAsync();
      }
      if (personalPauseRuntime.owner !== owner) return;
      personalPauseState.write(owner, next);
      resetPushRegistration();
      router.replace('/');
      toast.success(next ? 'Cooling off personale attivo' : 'Cooling off personale disattivato');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Non riesco ad aggiornare la pausa personale.');
    } finally {
      if (personalPauseRuntime.owner === owner) personalPauseRuntime.changing = false;
      setBusy(false);
      if (personalPauseRuntime.owner === owner && !personalPauseState.read(owner)) {
        resetPushRegistration();
        void registerForPushNotificationsAsync(userId);
        void refresh(['visits']);
      }
    }
    } finally { running.current = false; }
  };
  return <Context.Provider value={{ active, busy, change }}>{children}</Context.Provider>;
}

export function PersonalPauseHidden({ children }: { children: React.ReactNode }) {
  return useContext(Context).active ? null : <>{children}</>;
}
export function PersonalPauseSettings() {
  const { active, busy, change } = useContext(Context);
  const { s } = useTheme();
  return <Card><View style={{ gap: s.md }}>
    <T v="title">Cooling off personale</T>
    <T tone="muted">Una pausa solo per te su questo Android. Restano disponibili Pulse, Umore, Domanda del giorno e Preferisci. Tutte le notifiche sono sospese; webapp e partner continuano normalmente.</T>
    <T tone="muted">Resta attivo finché lo disattivi manualmente.</T>
    <Button label={active ? 'Disattiva cooling off personale' : 'Attiva cooling off personale'} loading={busy} onPress={() => change(!active)} />
  </View></Card>;
}

function PausedPulse() {
  const { s } = useTheme();
  const d = useAppDataFields(['userId', 'lastPartnerPulse', 'pulsesToday', 'partnerPulseReplied', 'refresh']);
  const [gesture, setGesture] = useDraftField<PulseType>('pulse', 'mood', 'thinking');
  const [message, setMessage] = useDraftField('pulse', 'message', '');
  const selected = MOODS.find(item => item.id === gesture) ?? MOODS[0];
  const { busy, run } = useFeatureAction();
  const toast = useToast();
  const send = (type: PulseType, text: string, replyTo?: string) => run(async () => {
    try {
      const { error } = await trackResult(() => supabase.from('pulse_logs').insert([{ sender_id: d.userId, type, message: text.trim() || null, reply_to: replyTo || null }]));
      if (error) throw Error(error.message);
      if (!replyTo) setMessage('');
      toast.success(replyTo ? 'Risposta inviata ❤️' : 'Pulse inviato ❤️');
      void d.refresh(['pulse_logs']);
    } catch (error) {
      throw Error(uncertainWrite(error) ? 'Invio da verificare: controlla l’ultimo Pulse quando torna la connessione prima di riprovare.' : 'Pulse non inviato: ' + (error instanceof Error ? error.message : 'Controlla la connessione'));
    }
  });
  return <>
    <Card><View style={{ gap: s.md }}>
      <PulseButton loading={busy} selectedMood={selected} onPress={() => send(selected.id, message)} />
      <T tone="muted">Tocca il pulsante grande per inviare il pensiero selezionato.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s.sm }}>{MOODS.filter(item => item.id !== selected.id).map(item => <Chip key={item.id} label={`${item.emoji} ${item.label}`} onPress={busy ? undefined : () => setGesture(item.id)} />)}</View>
      <Input label="Aggiungi un messaggio (facoltativo)" value={message} maxLength={PULSE_MESSAGE_MAX} onChangeText={text => setMessage(text.slice(0, PULSE_MESSAGE_MAX))} editable={!busy} />
      <T v="caption" tone="faint">{message.length}/{PULSE_MESSAGE_MAX}</T>
    </View></Card>
    <LastPulseCard lastPulse={d.lastPartnerPulse} countToday={d.pulsesToday} replied={d.partnerPulseReplied} replying={busy} onReply={(type, replyTo) => send(type, '', replyTo)} />
  </>;
}
export function PersonalPauseGate({ children }: { children: React.ReactNode }) {
  const { active } = useContext(Context);
  const auth = useAuth();
  const path = usePathname();
  const { s } = useTheme();
  if (!active) return <>{children}</>;
  if (path !== '/' && personalPauseAllows(path)) return <>{children}</>;
  return <Screen header={<Header title="pulse." subtitle="COOLING OFF PERSONALE" />}>
    <T tone="muted">Prenditi il tuo tempo. In questa pausa puoi usare queste quattro funzioni.</T>
    {path === '/settings' ? <PersonalPauseSettings /> : <>
      <PausedPulse />
      <View style={{ gap: s.sm }}>
        <Button label="Umore" variant="secondary" onPress={() => router.replace('/umore')} />
        <Button label="Domanda del giorno" variant="secondary" onPress={() => router.replace('/play/daily')} />
        <Button label="Preferisci…?" variant="secondary" onPress={() => router.replace('/play/wyr')} />
      </View>
      <Button label="Impostazioni della pausa" variant="ghost" onPress={() => router.replace('/settings')} />
    </>}
    {path === '/settings' && <Button label="Torna a Pulse" variant="secondary" onPress={() => router.replace('/')} />}
    <Button label="Esci dall’account" variant="ghost" onPress={async () => { if (await confirmAction('Esci', 'Uscire da questo dispositivo?', 'Esci')) await auth.signOut(); }} />
  </Screen>;
}
