import React from 'react';
import { Linking, View } from 'react-native';
import { Button, T } from '../../ui/primitives';
import { RouteOption, routeClock, routeDuration, excessiveRouteWait } from './routeOptions';

const timingLabel = (kind?: string) => kind === 'current-schedule' ? 'Stima dagli orari attuali' : kind === 'reference' ? 'Riferimento personale, non orario verificato' : kind === 'realtime' ? 'Tempo reale segnalato dal fornitore'
  : kind === 'frequency' ? 'Stima basata sulla frequenza'
    : kind === 'official-terminal' ? 'Partenza ordinaria ANM dal capolinea · arrivo stimato'
      : kind === 'walking' ? 'Cammino stimato' : 'Orario programmato';

export function RouteOptionDetails({ option, day }: { option: RouteOption; day: string }) {
  const timing = option.timing;
  if(excessiveRouteWait(option))return <T tone="muted">Vecchia attesa non valida. Ricalcola questa tratta con gli orari attuali prima di confermarla.</T>;
  return <View style={{ gap: 8 }}>
    {option.scheduleBasis&&<T v="caption" tone="muted">Incontro passato: durata stimata con gli orari attuali del {option.scheduleBasis.serviceDay.split('-').reverse().join('/')}. La data del ricordo resta quella dell’incontro.</T>}
    {timing ? <>
      <T bold>{option.archived ? 'Itinerario confermato e conservato' : !timing.complete ? 'Tempi da verificare' : timing.status === 'estimated' ? 'Durata stimata' : timingLabel(timing.status)}</T>
      {option.archived && <T v="caption" tone="muted">Orari e stime acquisiti al salvataggio: non sono un aggiornamento in diretta.</T>}
      <T>Cammino: {routeDuration(timing.walkingSeconds)} · A bordo: {routeDuration(timing.aboardSeconds)}</T>
      <T>Attesa: {routeDuration(timing.waitingSeconds)} · Cambi: {timing.transfers}</T>
      <T v="caption" tone="muted">Attesa iniziale: {routeDuration(timing.initialWaitSeconds)} · Attesa fra corse: {routeDuration(timing.transferWaitSeconds)}</T>
      <T bold>Totale dall’ora scelta: {routeDuration(timing.totalSeconds)}</T>
      {option.legs.some(leg => leg.timingSource === 'frequency') && <T v="caption" tone="muted">L’attesa usa un intervallo intero come margine di pianificazione. Il passaggio effettivo può variare.</T>}
      {!!option.checkedAt && <T v="caption" tone="muted">Dati richiesti al fornitore: {routeClock(option.checkedAt, day)}. Nessun aggiornamento continuo.</T>}
      {timing.messages.map((message, i) => <T key={i} tone="muted">{message}</T>)}
    </> : <T tone="muted">Dettaglio dei tempi non disponibile per questa risposta del servizio.</T>}
    {option.cancelled && <T tone="danger">Corsa cancellata: scegli un’altra opzione.</T>}
    {option.uncertain && <T tone="muted">Geometria del percorso incompleta: i chilometri non sono confermabili.</T>}
    {option.legs.map((leg, i) => <View key={i} style={{ gap: 3 }}>
      <T bold>{[leg.label, leg.line].filter(Boolean).join(' · ')}</T>
      {!!leg.from && !!leg.to && <T>{leg.from} → {leg.to}</T>}
      <T v="caption" tone="muted">{routeClock(leg.start, day)}–{routeClock(leg.end, day)} · {routeDuration(leg.seconds)}</T>
      {!!leg.timingSource && <T v="caption" tone="muted">{timingLabel(leg.timingSource)}{leg.frequencyMinutes ? ` · intervallo ${leg.frequencyMinutes} min` : ''}</T>}
    </View>)}
    {timing?.references.map(reference => <View key={reference.source} style={{ gap: 2 }}>
      <T v="caption" tone="muted">Riferimento ANM verificato il {reference.verifiedAt.split('-').reverse().join('/')}. Eventuali variazioni possono modificare il servizio.</T>
      <Button small variant="ghost" label="Consulta il riferimento ufficiale ANM" onPress={() => {
        // Only server-supplied official references, never arbitrary links from route names.
        try { if (new URL(reference.source).origin === 'https://www.anm.it') void Linking.openURL(reference.source); } catch { /* Invalid reference is not opened. */ }
      }} />
    </View>)}
  </View>;
}
