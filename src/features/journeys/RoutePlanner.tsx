import React, { useRef, useState } from 'react';
import {
  Linking,
  ScrollView,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';

import { Button, Card, Chip, Input, T } from '../../ui/primitives';
import { DateField } from '../../ui/DateField';
import { useTheme } from '../../theme/ThemeProvider';
import { supabase } from '../../config/supabase';
import { useFeatureAction } from '../FeatureFrame';
import { featureRpc } from '../useFeatureRows';
import { confirmAction } from '../../utils/confirm';

import type { Visit } from '../../types/travel';
import type { JourneyLeg } from './model';
import { diaryKey, makeDiary, matchingDiary, type JourneyDiary, type StageMode } from './diary';
import { BEVERELLO_PORT, ISCHIA_PORT, isHydrofoilRoute, initialRoutePoints } from './ports';

import { RouteOptionDetails } from './RouteOptionDetails';
import {
  placeLabel,
  routeClock,
  routeDuration,
  scheduleContinuation,
  excessiveRouteWait,
  type RouteOption,
  type RoutePlace,
} from './routeOptions';

type Place = RoutePlace;
type TravelMode = StageMode;
type Traveller = 'me' | 'partner' | 'both';
type Direction = 'out' | 'back';
type SearchMode = 'all' | 'train' | 'metro';
type Colors = ReturnType<typeof useTheme>['c'];

interface Stage {
  mode: TravelMode;
  options: RouteOption[];
  choice: number;
  notice?: string;
}
interface ContextDraft { points:Place[];stages:Stage[];hour:string;island:boolean;record:JourneyDiary|null;dirty:boolean;expected:JourneyLeg[] }

const central: Place = {
  name: 'Napoli Centrale',
  lat: 40.852232,
  lon: 14.27291,
  stay: 0,
  kind: 'STOP',
  providerId: 'it-trenitalia_09218:station',
  category: 'Stazione ferroviaria',
  modes: [
    'REGIONAL_RAIL',
    'LONG_DISTANCE',
    'HIGHSPEED_RAIL',
  ],
};

const beverello: Place = {
  name: 'Molo Beverello',
  lat: 40.8388,
  lon: 14.2548,
  stay: 0,
};

const dateParts = (time: number) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Rome',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(time)
      .map(p => [p.type, p.value])
  );

const modeName = (mode: TravelMode) =>
  mode === 'hydrofoil' ? 'Aliscafo' : mode === 'walk'
    ? 'Cammino'
    : mode === 'metro'
      ? 'Metro'
      : 'Treno';

const shortDay = (day: string) => {
  const parts = day.split('-');

  return parts.length === 3
    ? `${parts[2]}/${parts[1]}`
    : day;
};

const validOption = (option?: RouteOption) =>
  !!option?.complete && !option.uncertain && !excessiveRouteWait(option);

const formatDistance = (meters: number | null) =>
  meters === null
    ? 'Km da verificare'
    : `${(meters / 1000).toLocaleString('it-IT')} km`;

/* -------------------------------------------------------
   UI V3.2: riga della tappa
   ------------------------------------------------------- */

function StopRow({
  point,
  index,
  total,
  hour,
  busy,
  menuOpen,
  c,
  onMenu,
  onStayChange,
  onMoveUp,
  onRemove,
}: {
  point: Place;
  index: number;
  total: number;
  hour: string;
  busy: boolean;
  menuOpen: boolean;
  c: Colors;
  onMenu: () => void;
  onStayChange: (value: string) => void;
  onMoveUp: () => void;
  onRemove: () => void;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        paddingVertical: 9,
      }}
    >
      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: 15,
          backgroundColor: c.primarySoft,
          borderWidth: 2,
          borderColor: c.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <T v="caption" bold tone="primary">
          {index + 1}
        </T>
      </View>

      <View
        style={{
          flex: 1,
          minWidth: 0,
          gap: 4,
          paddingTop: 2,
        }}
      >
        <T bold>{point.name}</T>

        <T v="caption" tone="muted">
          {index === 0
            ? `Partenza · ${hour}${point.stay ? ` · Sosta ${point.stay} min` : ''}`
            : `Sosta ${point.stay} min`}
        </T>

        {!!point.category && (
          <T v="caption" tone="muted">
            {point.category}
          </T>
        )}

        {!!point.subtitle && (
          <T v="caption" tone="muted">
            {point.subtitle}
          </T>
        )}

        {menuOpen && (
          <View
            style={{
              gap: 9,
              padding: 11,
              marginTop: 6,
              backgroundColor: c.surfaceAlt,
              borderWidth: 1,
              borderColor: c.border,
              borderRadius: 12,
            }}
          >
            <Input
              label={`Sosta tappa ${index + 1} · minuti (0–720)`}
              value={String(point.stay)}
              keyboardType="number-pad"
              editable={!busy}
              onChangeText={onStayChange}
            />

            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 7,
              }}
            >
              <View
                style={{
                  flex: 1,
                  minWidth: 110,
                }}
              >
                <Button
                  small
                  variant="ghost"
                  label="↑ Sposta su"
                  disabled={busy || index === 0}
                  onPress={onMoveUp}
                />
              </View>

              <View
                style={{
                  flex: 1,
                  minWidth: 110,
                }}
              >
                <Button
                  small
                  variant="ghost"
                  label="Rimuovi"
                  disabled={busy || total <= 1}
                  onPress={onRemove}
                />
              </View>
            </View>
          </View>
        )}
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Azioni tappa ${index + 1}`}
        accessibilityState={{
          expanded: menuOpen,
          disabled: busy,
        }}
        aria-expanded={menuOpen}
        disabled={busy}
        onPress={onMenu}
        style={{
          minWidth: 44,
          minHeight: 44,
          borderRadius: 10,
          backgroundColor: c.surfaceAlt,
          borderWidth: 1,
          borderColor: c.border,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <T
          bold
          style={{
            color: c.primary,
            fontSize: 22,
            lineHeight: 25,
          }}
        >
          ⋯
        </T>
      </TouchableOpacity>
    </View>
  );
}

/* -------------------------------------------------------
   UI V3.2: tratta compatta + pannello dettagliato
   ------------------------------------------------------- */

function StagePanel({
  stage,
  index,
  from,
  to,
  day,
  busy,
  expanded,
  c,
  onToggle,
  onMode,
  onOption,
}: {
  stage: Stage;
  index: number;
  from: Place;
  to: Place;
  day: string;
  busy: boolean;
  expanded: boolean;
  c: Colors;
  onToggle: () => void;
  onMode: (value: TravelMode) => void;
  onOption: (choice: number) => void;
}) {
  const selected = stage.options[stage.choice];

  const summary = !selected
    ? 'Da calcolare'
    : !validOption(selected)
      ? selected.cancelled
        ? 'Corsa cancellata'
        : 'Tempi o chilometri da verificare'
      : [
          modeName(stage.mode),
          formatDistance(selected.meters),
          routeDuration(selected.seconds),
        ].join(' · ');

  return (
    <View
      style={{
        marginLeft: 40,
        marginVertical: 4,
        borderWidth: 1,
        borderColor: expanded ? c.primary : c.border,
        borderRadius: 12,
        backgroundColor: c.surfaceAlt,
        overflow: 'hidden',
      }}
    >
      {/* Tratta chiusa: una sola riga compatta */}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Tratta ${index + 1}, ${from.name} verso ${to.name}`}
        accessibilityState={{ expanded }}
        aria-expanded={expanded}
        onPress={onToggle}
        style={{
          minHeight: 52,
          paddingHorizontal: 11,
          paddingVertical: 10,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <View
          style={{
            flex: 1,
            minWidth: 0,
            gap: 4,
          }}
        >
          <T v="caption" bold>
            Tratta {String(index + 1).padStart(2, '0')}
          </T>

          <T
            v="caption"
            tone={
              selected && !validOption(selected)
                ? 'danger'
                : 'muted'
            }
          >
            {summary}
          </T>
        </View>

        <T
          style={{
            color: c.primary,
            fontSize: 19,
          }}
        >
          {expanded ? '⌃' : '⌄'}
        </T>
      </TouchableOpacity>

      {/* Tratta aperta: pannello ampio della variante B */}
      {expanded && (
        <View
          style={{
            gap: 13,
            padding: 12,
            borderTopWidth: 1,
            borderColor: c.border,
          }}
        >
          <View style={{ gap: 5 }}>
            <T v="caption" bold tone="primary">
              TRATTA {String(index + 1).padStart(2, '0')} · DETTAGLI
            </T>

            <T bold>
              {from.name} → {to.name}
            </T>
          </View>

          {/* Selezione mezzo originale */}
          <View style={{ gap: 8 }}>
            <T v="caption" bold tone="muted">
              Come vuoi percorrerla?
            </T>

            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              {(
                (isHydrofoilRoute(from,to) ? [['hydrofoil','Aliscafo']] as const : [
                  ['walk', 'Cammino'],
                  ['metro', 'Metro'],
                  ['train', 'Treno'],
                ] as const)
              ).map(([value, label]) => (
                <Chip
                  key={value}
                  label={label}
                  selected={stage.mode === value}
                  onPress={
                    busy
                      ? undefined
                      : () => onMode(value)
                  }
                />
              ))}
            </View>

            <T v="caption" tone="muted">
              Treno e metro sono separati. Per cambiare
              mezzo aggiungi una tappa; gli accessi
              a piedi restano inclusi.
            </T>
          </View>

          {!!stage.notice && (
            <View
              style={{
                backgroundColor: c.surface,
                borderWidth: 1,
                borderColor: c.border,
                borderRadius: 10,
                padding: 10,
              }}
            >
              <T v="caption" tone="muted">
                {stage.notice}
              </T>
            </View>
          )}

          <View style={{ gap: 9 }}>
            <T v="caption" bold tone="muted">
              Scegli un itinerario
            </T>

            {stage.options.length === 0 && (
              <T tone="muted">
                Nessun itinerario ancora calcolato.
                Premi «Calcola» per cercare le
                alternative disponibili.
              </T>
            )}

            {stage.options.map((option, choiceIndex) => {
              const chosen =
                stage.choice === choiceIndex;

              const description = [
                formatDistance(option.meters),
                `${routeClock(option.start, day)}–${routeClock(
                  option.end,
                  day
                )}`,
                routeDuration(option.seconds),
              ].join(' · ');

              return (
                <View
                  key={`option-${index}-${choiceIndex}`}
                  style={{ gap: 8 }}
                >
                  {/* Come nel codice originale, anche una
                      risposta incompleta è consultabile:
                      sarà il salvataggio a impedirne
                      la conferma. */}
                  <TouchableOpacity
                    accessibilityRole="radio"
                    accessibilityLabel={`Opzione ${
                      choiceIndex + 1
                    }: ${description}`}
                    accessibilityState={{
                      checked: chosen,
                      disabled: busy,
                    }}
                    disabled={busy}
                    onPress={() =>
                      onOption(choiceIndex)
                    }
                    style={{
                      minHeight: 58,
                      borderRadius: 11,
                      borderWidth: 1,
                      borderColor:
                        chosen
                          ? c.primary
                          : c.border,
                      backgroundColor:
                        chosen
                          ? c.primarySoft
                          : c.surface,
                      padding: 11,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <View
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 9,
                        borderWidth: 2,
                        borderColor: c.primary,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {chosen && (
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: c.primary,
                          }}
                        />
                      )}
                    </View>

                    <View
                      style={{
                        flex: 1,
                        minWidth: 0,
                        gap: 4,
                      }}
                    >
                      <T bold>
                        Opzione {choiceIndex + 1}
                      </T>

                      <T v="caption" tone="muted">
                        {description}
                      </T>

                      {!validOption(option) && (
                        <T v="caption" tone="danger">
                          Non confermabile:
                          dati incompleti o incerti.
                        </T>
                      )}
                    </View>

                    {chosen && (
                      <T bold tone="primary">
                        ✓
                      </T>
                    )}
                  </TouchableOpacity>

                  {/* IMPORTANTE:
                      preserviamo il componente reale
                      con attese, cambi, ANM, orari,
                      riferimenti e avvisi. */}
                  {chosen && (
                    <View
                      style={{
                        backgroundColor: c.surface,
                        borderWidth: 1,
                        borderColor: c.border,
                        borderRadius: 11,
                        padding: 11,
                        gap: 8,
                      }}
                    >
                      <RouteOptionDetails
                        option={option}
                        day={day}
                      />
                    </View>
                  )}
                </View>
              );
            })}
          </View>

          {/* Dettaglio V3.2 approvato:
              destinazione della tratta, non fermata
              intermedia dell'itinerario. */}
          <View
            style={{
              marginHorizontal: -12,
              marginBottom: -12,
              marginTop: 2,
              paddingHorizontal: 12,
              paddingVertical: 13,
              backgroundColor: c.surface,
              borderTopWidth: 1,
              borderColor: c.border,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 9,
            }}
          >
            <T
              bold
              style={{
                color: c.primary,
                fontSize: 19,
              }}
            >
              ↓
            </T>

            <T v="caption">
              Arrivo:{' '}
              <T v="caption" bold>
                {to.name}
              </T>
            </T>
          </View>
        </View>
      )}
    </View>
  );
}

/* -------------------------------------------------------
   RoutePlanner: logica attuale + UI V3.2
   ------------------------------------------------------- */

export function RoutePlanner({
  visit,
  userId,
  partnerId,
  myCity,
  partnerCity = '',
  onChanged,
  ready = true,
}: {
  visit: Visit;
  userId: string;
  partnerId: string;
  myCity: string;
  partnerCity?: string;
  onChanged: () => Promise<unknown>;
  ready?: boolean;
}) {
  const { busy, run } = useFeatureAction();
  const { c, isDark } = useTheme();

  const { height: screenHeight, width: screenWidth } =
    useWindowDimensions();

  // Stato UI V3.2
  const [opened, setOpened] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [expandedStage, setExpandedStage] =
    useState<number | null>(0);
  const [openStopMenu, setOpenStopMenu] =
    useState<number | null>(null);
  const [showSources, setShowSources] = useState(false);
  const [calculatingAt, setCalculatingAt] = useState<{
    current: number;
    total: number;
  } | null>(null);

  // Stato originale
  const [expected, setExpected] = useState<JourneyLeg[]>(
    visit.journey_plan?.legs ?? []
  );

  const [who, setWho] = useState<Traveller>('both');
  const [direction, setDirection] =
    useState<Direction>('out');

  const [day, setDay] = useState(() => {
    const visitDay=visit.start_date?.slice(0,10);
    if(visitDay&&/^\d{4}-\d{2}-\d{2}$/.test(visitDay)&&Number.isFinite(Date.parse(visitDay+'T12:00Z')))return visitDay;
    const p = dateParts(Date.now());
    return `${p.year}-${p.month}-${p.day}`;
  });

  const [hour, setHour] = useState('10:00');

  const [points, setPoints] =
    useState<Place[]>([central]);

  const [stages, setStages] =
    useState<Stage[]>([]);

  const [query, setQuery] = useState('');
  const [places, setPlaces] =
    useState<Place[]>([]);

  const [searchMode, setSearchMode] =
    useState<SearchMode>('all');

  const [island, setIsland] = useState(
    /\bischia\b/i.test(myCity)
  );

  const [message, setMessage] = useState('');
  const [savedRecord,setSavedRecord]=useState<JourneyDiary|null>(null);
  const [dirty,setDirty]=useState(false);
  const [historyOpen,setHistoryOpen]=useState(false);
  const contexts=useRef(new Map<string,ContextDraft>());
  const records=visit.journey_diary??[];
  const peopleFor=(value:Traveller)=>value==='both'?[userId,partnerId]:[value==='me'?userId:partnerId];
  const hydrate=(record:JourneyDiary)=>{
    setPoints(record.points);setStages(record.stages.map(s=>({mode:s.mode,choice:0,options:[excessiveRouteWait(s.option)?{...s.option,archived:true,complete:false,seconds:null,...(s.option.timing?{timing:{...s.option.timing,complete:false,totalSeconds:null}}:{})}:{...s.option,archived:true}]})));
    setDay(record.day);setHour(record.hour);setDirection(record.direction);setWho(record.participants.length===2?'both':record.participants[0]===userId?'me':'partner');
    setIsland(record.island);setSavedRecord(record);setExpected(visit.journey_plan?.legs??[]);setDirty(false);setOpenStopMenu(null);setExpandedStage(0);
    setMessage(record.stages.some(s=>excessiveRouteWait(s.option))?'Questo percorso contiene vecchie attese non valide: ricalcola per usare gli orari attuali. Il ricordo salvato resta conservato fino alla conferma.':'Ricordo del percorso conservato: puoi consultarlo senza ricalcolare.');
  };
  const selectRecord=async(record:JourneyDiary)=>{if(dirty&&!await confirmAction('Apri un percorso salvato','Le modifiche non confermate di questa bozza verranno sostituite. Continuare?','Apri'))return;contexts.current.delete(record.key);hydrate(record);};
  const changeContext=async(value:Traveller,nextDirection:Direction,nextDay=day)=>{
    const oldKey=diaryKey(peopleFor(who),direction,day),nextKey=diaryKey(peopleFor(value),nextDirection,nextDay);
    if(oldKey===nextKey)return;
    contexts.current.set(oldKey,{points,stages,hour,island,record:savedRecord,dirty,expected});
    const draft=contexts.current.get(nextKey);
    const record=matchingDiary(records,peopleFor(value),nextDirection,nextDay);
    setWho(value);setDirection(nextDirection);setDay(nextDay);setOpenStopMenu(null);setExpandedStage(0);setQuery('');setPlaces([]);
    if(record&&!draft?.dirty){hydrate(record);return;}
    if(draft){setPoints(draft.points);setStages(draft.stages);setHour(draft.hour);setIsland(draft.island);setSavedRecord(draft.record);setDirty(draft.dirty);setExpected(draft.expected);setMessage('Percorso ripreso: le tappe degli altri gruppi restano separate.');return;}
    const initial=initialRoutePoints(value,nextDirection,myCity,partnerCity,central);
    setPoints(initial);setStages(initial.slice(1).map((_,i)=>({mode:isHydrofoilRoute(initial[i],initial[i+1])?'hydrofoil':'train',options:[],choice:0})));
    setHour('10:00');setIsland(false);setSavedRecord(null);setDirty(false);setExpected(visit.journey_plan?.legs??[]);setMessage('Le tappe di questo percorso sono indipendenti dagli altri gruppi.');
  };

  // Altezza limitata: permette di mantenere
  // il riepilogo in fondo senza cambiare Screen.
  const plannerHeight = Math.min(
    760,
    Math.max(430, screenHeight - 170)
  );

  const stackedSettings = screenWidth < 440;

  const heroBackground = isDark
    ? '#57374D'
    : c.primarySoft;

  const heroBorder = isDark
    ? '#A77791'
    : c.primary;

  const heroText = isDark
    ? '#FFF0F7'
    : c.text;

  const heroSecondary = isDark
    ? '#F0CEDF'
    : c.textMuted;

  /* -----------------------------------------------------
     Logica originale: invalidazione e API
     ----------------------------------------------------- */

  const invalidate = (
    next = points,
    first = 0,
    newMode?: Stage['mode']
  ) => {
    setPoints(next);
    setDirty(true);

    setStages(
      next.slice(1).map((_, i) =>
        i < first && stages[i]
          ? stages[i]
          : {
              mode: isHydrofoilRoute(next[i],next[i+1])?'hydrofoil':
                i === first && newMode
                  ? newMode
                  : stages[i]?.mode ?? 'walk',
              options: [],
              choice: 0,
            }
      )
    );

    setMessage(
      'Percorso modificato: ricalcola le tappe successive prima di salvare.'
    );
  };

  const api = async (
    body: Record<string, unknown>
  ) => {
    const { data, error } =
      await supabase.functions.invoke(
        'journey-plan',
        {
          body: {
            visitId: visit.id,
            ...body,
          },
        }
      );

    if (error || data?.error) {
      let text = data?.error;

      if (
        !text &&
        error &&
        'context' in error
      ) {
        try {
          text = (
            await (
              error.context as Response
            ).json()
          ).error;
        } catch {}
      }

      throw Error(
        text ||
          'Servizio dei percorsi non disponibile. ' +
            'Puoi inserire i chilometri manualmente.'
      );
    }

    return data;
  };

  const chooseWho = (value: Traveller) => {void changeContext(value,direction);};

  /* -----------------------------------------------------
     Calcolo originale:
     conserva gli stadi precedenti ancora validi.
     Aggiunto solo indicatore di avanzamento.
     ----------------------------------------------------- */

  const calculate = () =>
    run(async () => {
      try {
        const p = await import('./routeTime');

        let time = p.italianDeparture(
          day,
          hour
        );

        const next: Stage[] =
          stages.map(s => ({ ...s }));

        time += points[0].stay * 60000;
        let referenceTime: string | undefined;

        for (
          let i = 0;
          i < next.length;
          i++
        ) {
          setCalculatingAt({
            current: i + 1,
            total: next.length,
          });

          if (!validOption(next[i].options[next[i].choice])) {
            if(next[i].options.length)for(let j=i+1;j<next.length;j++)next[j]={...next[j],options:[],notice:undefined};
            if (i) {
              await new Promise(
                resolve =>
                  setTimeout(
                    resolve,
                    1100
                  )
              );
            }

            const at = dateParts(time);

            setMessage(
              `Calcolo tratto ${
                i + 1
              } di ${
                next.length
              }…`
            );

            const data = await api({
              preset: 'shared',
              from: points[i],
              to: points[i + 1],
              mode: next[i].mode,
              direction,
              day:
                `${at.year}-${at.month}-${at.day}`,
              hour:
                `${at.hour}:${at.minute}`,
              ...(referenceTime?{referenceTime}:{}),
            });

            next[i] = {
              ...next[i],
              options: data.options,
              choice: Math.max(
                0,
                data.options.findIndex(
                  (option: RouteOption) =>
                    validOption(option)
                )
              ),
              notice: data.notice,
            };

            setStages([...next]);
          }

          const option =
            next[i].options[
              next[i].choice
            ];

          if (
            !validOption(option) ||
            !option.end
          ) {
            setMessage(
              next[i].notice ||
                option?.timing?.messages.join(
                  ' '
                ) ||
                'Un tratto ha tempi o chilometri incompleti. ' +
                  'Cambia mezzo o orario, oppure inserisci i chilometri manualmente.'
            );

            return;
          }

          time =
            Math.ceil(
              (
                Date.parse(option.end) +
                points[i + 1].stay *
                  60000
              ) / 60000
            ) * 60000;
          referenceTime=scheduleContinuation(option,time);
        }

        setMessage(
          'Rivedi le opzioni e conferma le tratte percorse.'
        );
      } catch (error) {
        setMessage(
          'Calcolo interrotto. Controlla i dati o riprova tra poco; ' +
            'le tappe già calcolate restano disponibili.'
        );

        throw error;
      } finally {
        setCalculatingAt(null);
      }
    });

  /* -----------------------------------------------------
     Salvataggio originale: non modificato
     ----------------------------------------------------- */

  const save = () =>
    run(async () => {
      if (
        !stages.length ||
        stages.some(s => !validOption(s.options[s.choice]))
      ) {
        throw Error(
          'Calcola tutte le tappe prima di salvare.'
        );
      }

      if (
        !(await confirmAction(
          'Conferma percorso',
          'Le tappe saranno conservate nel ricordo di questa giornata. Solo il percorso dello stesso giorno, gruppo e direzione verrà sostituito; chilometri e statistiche saranno aggiornati.',
          'Conferma'
        ))
      ) {
        return;
      }

      const participants =
        who === 'both'
          ? [userId, partnerId]
          : [
              who === 'me'
                ? userId
                : partnerId,
            ];

      const groupId =
        participants.length === 2
          ? 'shared'
          : participants[0];

      const dateId=day.replace(/-/g,'');

      const legs: JourneyLeg[] =
        stages.map((s, i) => ({
          id:
            `route-${groupId}-${direction}-${dateId}-${i}`,
          from: points[i].name,
          to: points[i + 1].name,
          mode:
            s.mode === 'hydrofoil' ? 'Aliscafo' : s.mode === 'walk'
              ? 'Cammino'
              : s.mode === 'metro'
                ? 'Metro'
                : 'Treno',
          participants,
          direction,
          distance_m:
            s.options[s.choice]
              .meters!,
          source: s.mode === 'hydrofoil' ? 'reference' : 'api',
        }));

      if (
        who === 'me' &&
        island && !stages.some(s=>s.mode==='hydrofoil')
      ) {
        const endpoint =
          direction === 'out'
            ? points[0]
            : points.at(-1)!;

        if (
          Math.abs(
            endpoint.lat -
              beverello.lat
          ) > 0.003 ||
          Math.abs(
            endpoint.lon -
              beverello.lon
          ) > 0.003
        ) {
          throw Error(
            'Per aggiungere i 33 km del mare, la parte terrestre deve iniziare a Beverello (andata) o terminarvi (ritorno).'
          );
        }

        const sea: JourneyLeg = {
          id:
            `sea-${groupId}-${direction}-${dateId}`,
          from:
            direction === 'out'
              ? 'Ischia Porto'
              : beverello.name,
          to:
            direction === 'out'
              ? beverello.name
              : 'Ischia Porto',
          mode: 'Aliscafo',
          participants,
          direction,
          distance_m: 33000,
          source: 'reference',
        };

        if (
          direction === 'out'
        ) {
          legs.unshift(sea);
        } else {
          legs.push(sea);
        }
      }

      const record=makeDiary({day,hour,participants,direction,points,stages:stages.map(s=>({mode:s.mode,option:s.options[s.choice]})),island},legs);
      const saved=await featureRpc<JourneyDiary>(
        'save_visit_journey_diary',
        {
          p_visit: visit.id,
          p_participants:
            participants,
          p_direction: direction,
          p_expected: expected,
          p_legs: legs,
          p_record: record,
          p_expected_record: savedRecord?.key===record.key?savedRecord:null,
        }
      );

      setSavedRecord(saved);
      const previousIds=savedRecord?.leg_ids??(matchingDiary(records,participants,direction)?[]:expected.filter(l=>l.direction===direction&&l.participants.length===participants.length&&participants.every(id=>l.participants.includes(id))).map(l=>l.id));
      setExpected([...expected.filter(l=>!previousIds.includes(l.id)),...legs]);
      setDirty(false);

      await onChanged();

      setMessage(
        'Timeline conservata nel ricordo della giornata. Chilometri e statistiche aggiornati.'
      );
    });

  /* -----------------------------------------------------
     Azioni UI sulle tappe.
     Stessa logica originale, menu compatto.
     ----------------------------------------------------- */

  const movePointUp = (
    index: number
  ) => {
    const next = [...points];

    [
      next[index - 1],
      next[index],
    ] = [
      next[index],
      next[index - 1],
    ];

    invalidate(
      next,
      Math.max(0, index - 2)
    );

    setOpenStopMenu(null);
  };

  const removePoint = (
    index: number
  ) => {
    const next = points.filter(
      (_, i) => i !== index
    );

    invalidate(
      next,
      Math.max(0, index - 1)
    );

    setExpandedStage(
      previous =>
        next.length < 2
          ? null
          : Math.min(
              previous ?? 0,
              next.length - 2
            )
    );

    setOpenStopMenu(null);
  };

  const updateStay = (
    index: number,
    value: string
  ) => {
    const number = Number(value);

    if (
      Number.isInteger(number) &&
      number >= 0 &&
      number <= 720
    ) {
      invalidate(
        points.map((p, i) =>
          i === index
            ? {
                ...p,
                stay: number,
              }
            : p
        ),
        index
      );
    }
  };

  const changeStageMode = (
    index: number,
    mode: TravelMode
  ) => {
    setDirty(true);
    setStages(old =>
      old.map((s, i) => ({
        ...s,
        mode:
          i === index
            ? mode
            : s.mode,
        options:
          i >= index
            ? []
            : s.options,
      }))
    );
  };

  const changeStageOption = (
    index: number,
    choice: number
  ) => {
    setDirty(true);
    setStages(old =>
      old.map((s, i) =>
        i === index
          ? {
              ...s,
              choice,
            }
          : i > index &&
              old[index].choice !==
                choice
            ? {
                ...s,
                options: [],
                notice: undefined,
              }
            : s
      )
    );
  };

  const startPlanner = () => {
    const record=matchingDiary(records,peopleFor(who),direction,day)??matchingDiary(records,peopleFor(who),direction)??[...records].sort((a,b)=>(b.saved_at??b.day).localeCompare(a.saved_at??a.day))[0];
    if(record&&!dirty)hydrate(record);
    setExpected(
      visit.journey_plan?.legs ??
        []
    );

    setShowSettings(false);
    setExpandedStage(0);
    setOpenStopMenu(null);
    setShowSources(false);

    setOpened(true);
  };

  const validCount =
    stages.filter(
      s =>
        validOption(
          s.options[s.choice]
        )
    ).length;

  const canSave =
    stages.length > 0 &&
    validCount ===
      stages.length;

  const travellerLabel =
    who === 'me'
      ? 'Il mio percorso'
      : who === 'partner'
        ? 'Percorso del partner'
        : 'Insieme';

  const directionLabel =
    direction === 'out'
      ? 'Andata / giornata'
      : 'Ritorno';

  /* -----------------------------------------------------
     Schermata chiusa: pulsante originale
     ----------------------------------------------------- */

  if (!opened) {
    return (
      <Button
        label="Pianifica percorsi e tappe"
        variant="secondary"
        disabled={busy || !ready}
        onPress={startPlanner}
      />
    );
  }

  /* -----------------------------------------------------
     Schermata aperta: Timeline Ibrida V3.2
     ----------------------------------------------------- */

  return (
    <Card>
      <View
        pointerEvents={
          busy ? 'none' : 'auto'
        }
        style={{
          height: plannerHeight,
          width: '100%',
          overflow: 'hidden',
        }}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            gap: 12,
            paddingBottom: 15,
          }}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator
        >
          {!!records.length&&<View style={{gap:8}}>
            <Button label={historyOpen?'Nascondi percorsi conservati':`Percorsi conservati (${records.length})`} variant="secondary" onPress={()=>setHistoryOpen(value=>!value)}/>
            {historyOpen&&[...records].sort((a,b)=>b.day.localeCompare(a.day)).map(record=><Button key={record.key} small variant="ghost" label={`${record.day.split('-').reverse().join('/')} · ${record.participants.length===2?'Insieme':record.participants[0]===userId?'Il mio percorso':'Partner'} · ${record.direction==='out'?'Andata / giornata':'Ritorno'}`} disabled={busy} onPress={()=>{void selectRecord(record);}}/>)}
          </View>}
          {!!savedRecord&&!dirty&&<T v="caption" tone="muted">Timeline salvata nel ricordo della giornata. Gli orari conservati descrivono il percorso confermato e non sono aggiornamenti in tempo reale.</T>}
          {!records.length&&!!visit.journey_plan?.legs.length&&<View style={{gap:4}}><T bold>Percorso già conservato</T>{visit.journey_plan.legs.map(leg=><T key={leg.id} v="caption" tone="muted">{leg.from} → {leg.to} · {leg.mode} · {(leg.distance_m/1000).toLocaleString('it-IT')} km</T>)}<T v="caption" tone="muted">Le vecchie tratte conservano luoghi e chilometri; gli orari non erano stati salvati.</T></View>}
          {/* 1. Intestazione colorata e compatta */}
          <View
            style={{
              backgroundColor:
                heroBackground,
              borderWidth: 1,
              borderColor: heroBorder,
              borderRadius: 16,
              padding: 14,
              gap: 8,
              overflow: 'hidden',
            }}
          >
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                width: 125,
                height: 125,
                borderRadius: 64,
                backgroundColor:
                  '#21192226',
                right: -32,
                top: -38,
              }}
            />

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <T
                v="title"
                style={{
                  flex: 1,
                  color: heroText,
                }}
              >
                Percorsi e tappe
              </T>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={
                  showSettings
                    ? 'Chiudi impostazioni'
                    : 'Modifica percorso'
                }
                accessibilityState={{
                  expanded:
                    showSettings,
                }}
                aria-expanded={showSettings}
                onPress={() =>
                  setShowSettings(
                    value => !value
                  )
                }
                style={{
                  minHeight: 44,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: heroBorder,
                  backgroundColor:
                    '#FFFFFF12',
                  paddingHorizontal: 10,
                  justifyContent:
                    'center',
                }}
              >
                <T
                  v="caption"
                  bold
                  style={{
                    color: heroText,
                  }}
                >
                  {showSettings
                    ? '✕ Chiudi'
                    : '✎ Modifica'}
                </T>
              </TouchableOpacity>
            </View>

            <T
              v="caption"
              style={{
                color: heroSecondary,
              }}
            >
              {travellerLabel} ·{' '}
              {directionLabel} ·{' '}
              {shortDay(day)} ·{' '}
              {hour}
            </T>
          </View>

          {/* 2. Impostazioni espandibili */}
          {showSettings && (
            <View
              style={{
                gap: 13,
                backgroundColor:
                  c.surface,
                borderWidth: 1,
                borderColor: c.border,
                borderRadius: 15,
                padding: 12,
              }}
            >
              <View style={{ gap: 8 }}>
                <T bold>
                  Chi percorre il tragitto?
                </T>

                <View
                  style={{
                    flexDirection:
                      'row',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  {(
                    [
                      [
                        'me',
                        'Il mio percorso',
                      ],
                      [
                        'partner',
                        'Percorso del partner',
                      ],
                      [
                        'both',
                        'Insieme',
                      ],
                    ] as const
                  ).map(
                    ([value, label]) => (
                      <Chip
                        key={value}
                        label={label}
                        selected={
                          who === value
                        }
                        onPress={
                          busy
                            ? undefined
                            : () =>
                                chooseWho(
                                  value
                                )
                        }
                      />
                    )
                  )}
                </View>
              </View>

              <View style={{ gap: 8 }}>
                <T bold>
                  Direzione
                </T>

                <View
                  style={{
                    flexDirection:
                      'row',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  {(
                    [
                      'out',
                      'back',
                    ] as const
                  ).map(value => (
                    <Chip
                      key={value}
                      label={
                        value === 'out'
                          ? 'Andata / giornata'
                          : 'Ritorno'
                      }
                      selected={
                        direction === value
                      }
                      onPress={
                        busy
                          ? undefined
                            : () => {void changeContext(who,value);}
                      }
                    />
                  ))}
                </View>
              </View>

              <View
                style={{
                  flexDirection:
                    stackedSettings
                      ? 'column'
                      : 'row',
                  gap: 11,
                }}
              >
                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                  }}
                >
                  <DateField
                    label="Giorno del percorso"
                    value={day}
                    disabled={busy}
                    onChange={
                      value => {void changeContext(who,direction,value);}
                    }
                  />
                </View>

                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                  }}
                >
                  <Input
                    label="Partenza · ora italiana (HH:MM)"
                    value={hour}
                    maxLength={5}
                    editable={!busy}
                    onChangeText={
                      value => {
                        setHour(
                          value
                        );
                        invalidate();
                      }
                    }
                  />
                </View>
              </View>

              <T
                v="caption"
                tone="muted"
              >
                Usa due cifre per le ore:
                per esempio 07:10,
                non 7:10.
              </T>

              {/* Opzione originale Ischia */}
              {who === 'me' && (
                <View
                  style={{
                    gap: 10,
                  }}
                >
                  <Chip
                    label="Includi aliscafo Ischia–Beverello: 33 km"
                    selected={island}
                    onPress={
                      busy
                        ? undefined
                        : () => {
                            setIsland(
                              value =>
                                !value
                            );
                            invalidate();
                          }
                    }
                  />

                  <T
                    v="caption"
                    tone="muted"
                  >
                    Riferimento personale
                    di 33 km per direzione.
                    Non è un orario
                    marittimo verificato.
                    La sequenza terrestre
                    usa l’orario scelto
                    sopra.
                  </T>

                  <Button
                    small
                    variant="ghost"
                    label="Usa Beverello come punto terrestre"
                    disabled={busy}
                    onPress={() =>
                      invalidate([
                        beverello,
                        ...points.filter(
                          p =>
                            p.name !==
                            beverello.name
                        ),
                      ])
                    }
                  />
                </View>
              )}
            </View>
          )}

          {/* 3. Timeline compatta A + dettagli B */}
          <View
            style={{
              gap: 9,
              padding: 12,
              backgroundColor:
                c.surface,
              borderWidth: 1,
              borderColor:
                c.border,
              borderRadius: 16,
            }}
          >
            <View
              style={{
                flexDirection:
                  'row',
                alignItems:
                  'center',
                justifyContent:
                  'space-between',
                gap: 8,
              }}
            >
              <T v="title">
                Le vostre tappe
              </T>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Inverti ordine delle tappe"
                accessibilityState={{
                  disabled:
                    busy ||
                    points.length < 2,
                }}
                disabled={
                  busy ||
                  points.length < 2
                }
                onPress={() =>
                  invalidate(
                    [...points].reverse()
                  )
                }
                style={{
                  minHeight: 44,
                  justifyContent:
                    'center',
                }}
              >
                <T
                  v="caption"
                  bold
                  tone="primary"
                >
                  ⇅ Inverti
                </T>
              </TouchableOpacity>
            </View>

            <T
              v="caption"
              tone="muted"
            >
              {points.length}{' '}
              {points.length === 1
                ? 'tappa'
                : 'tappe'} ·{' '}
              {stages.length}{' '}
              {stages.length === 1
                ? 'tratta'
                : 'tratte'}
            </T>

            <View
              style={{
                marginTop: 3,
              }}
            >
              {points.map(
                (point, index) => (
                  <React.Fragment
                    key={`timeline-${index}`}
                  >
                    <StopRow
                      point={point}
                      index={index}
                      total={
                        points.length
                      }
                      hour={hour}
                      busy={busy}
                      menuOpen={
                        openStopMenu ===
                        index
                      }
                      c={c}
                      onMenu={() =>
                        setOpenStopMenu(
                          value =>
                            value === index
                              ? null
                              : index
                        )
                      }
                      onStayChange={
                        value =>
                          updateStay(
                            index,
                            value
                          )
                      }
                      onMoveUp={() =>
                        movePointUp(
                          index
                        )
                      }
                      onRemove={() =>
                        removePoint(
                          index
                        )
                      }
                    />

                    {index <
                      stages.length && (
                      <StagePanel
                        stage={
                          stages[index]
                        }
                        index={index}
                        from={
                          points[index]
                        }
                        to={
                          points[
                            index + 1
                          ]
                        }
                        day={day}
                        busy={busy}
                        expanded={
                          expandedStage ===
                          index
                        }
                        c={c}
                        onToggle={() =>
                          setExpandedStage(
                            value =>
                              value === index
                                ? null
                                : index
                          )
                        }
                        onMode={
                          value =>
                            changeStageMode(
                              index,
                              value
                            )
                        }
                        onOption={
                          choice =>
                            changeStageOption(
                              index,
                              choice
                            )
                        }
                      />
                    )}
                  </React.Fragment>
                )
              )}
            </View>

            <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
              {[ISCHIA_PORT,BEVERELLO_PORT].map(port=><Button key={port.name} label={`Aggiungi ${port.name}`} small variant="secondary" disabled={busy||points.length>=30} onPress={()=>invalidate([...points,{...port}],Math.max(0,points.length-1))}/>)}
            </View>
            {stages.some(stage=>stage.mode==='hydrofoil')&&<T v="caption" tone="muted">Ischia Porto ↔ Molo Beverello: solo aliscafo, riferimento personale di 33 km e durata indicativa di 45 minuti. Nessun orario di navigazione verificato; il mare viene contato una sola volta.</T>}

            {/* 4. Ricerca avanzata:
                tutti, treno, metro */}
            <View
              style={{
                gap: 11,
                marginTop: 9,
                padding: 11,
                backgroundColor:
                  c.surfaceAlt,
                borderWidth: 1,
                borderColor:
                  c.border,
                borderRadius: 12,
              }}
            >
              <View
                style={{
                  flexDirection:
                    'row',
                  justifyContent:
                    'space-between',
                  alignItems:
                    'center',
                  gap: 8,
                }}
              >
                <T bold>
                  + Aggiungi una tappa
                </T>

                <T
                  v="caption"
                  tone="muted"
                >
                  {points.length}/30
                </T>
              </View>

              <Input
                label="Luogo, stazione o locale"
                value={query}
                maxLength={100}
                editable={!busy}
                onChangeText={
                  setQuery
                }
              />

              <T
                v="caption"
                tone="muted"
              >
                Dai priorità al tipo
                di fermata che cerchi.
                Controlla categoria e
                zona prima di
                aggiungerla.
              </T>

              <View
                style={{
                  flexDirection:
                    'row',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                {(
                  [
                    [
                      'all',
                      'Tutti i luoghi',
                    ],
                    [
                      'train',
                      'Stazioni ferroviarie',
                    ],
                    [
                      'metro',
                      'Fermate metro',
                    ],
                  ] as const
                ).map(
                  ([value, label]) => (
                    <Chip
                      key={value}
                      label={label}
                      selected={
                        searchMode ===
                        value
                      }
                      onPress={
                        busy
                          ? undefined
                          : () => {
                              setSearchMode(
                                value
                              );
                              setPlaces(
                                []
                              );
                            }
                      }
                    />
                  )
                )}
              </View>

              <Button
                label="Cerca luogo"
                variant="secondary"
                disabled={
                  busy ||
                  query.trim().length <
                    2
                }
                onPress={() =>
                  run(async () => {
                    setPlaces([]);

                    const data =
                      await api({
                        action:
                          'lookup',
                        text: query,
                        mode:
                          searchMode,
                        near:
                          points.at(
                            -1
                          ) ??
                          central,
                      });

                    setPlaces(
                      data.places.map(
                        (p: Place) => ({
                          ...p,
                          stay: 0,
                        })
                      )
                    );

                    setMessage(
                      data.places.length
                        ? 'Seleziona il luogo corretto.'
                        : 'Nessun luogo trovato. Prova un nome o un indirizzo diverso.'
                    );
                  })
                }
              />

              {/* Risultati reali del servizio:
                  conservano categoria e
                  identificativo fermata. */}
              {places.map(
                (p, i) => (
                  <Button
                    key={i}
                    label={
                      placeLabel(
                        p
                      )
                    }
                    variant="ghost"
                    disabled={
                      busy
                    }
                    onPress={() => {
                      if (
                        points.length >=
                        30
                      ) {
                        setMessage(
                          'Massimo 30 tappe in questa sequenza.'
                        );
                        return;
                      }

                      invalidate(
                        [
                          ...points,
                          p,
                        ],
                        points.length -
                          1,
                        searchMode ===
                          'all'
                          ? 'walk'
                          : searchMode
                      );

                      setExpandedStage(
                        points.length -
                          1
                      );

                      setOpenStopMenu(
                        null
                      );

                      setPlaces(
                        []
                      );

                      setQuery(
                        ''
                      );
                    }}
                  />
                )
              )}
            </View>
          </View>

          {/* 5. Fonti e informazioni */}
          <View
            style={{
              gap: 9,
            }}
          >
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Come funziona il pianificatore e fonti"
              accessibilityState={{
                expanded:
                  showSources,
              }}
              aria-expanded={showSources}
              onPress={() =>
                setShowSources(
                  value => !value
                )
              }
              style={{
                minHeight: 44,
                alignItems:
                  'center',
                justifyContent:
                  'center',
              }}
            >
              <T
                v="caption"
                bold
                tone="primary"
              >
                ⓘ Come funziona ·
                Servizio e fonti{' '}
                {showSources
                  ? '⌃'
                  : '⌄'}
              </T>
            </TouchableOpacity>

            {showSources && (
              <View
                style={{
                  gap: 11,
                  padding: 12,
                  backgroundColor:
                    c.surface,
                  borderWidth: 1,
                  borderColor:
                    c.border,
                  borderRadius: 12,
                }}
              >
                <T tone="muted">
                  Scegli i luoghi in
                  ordine. I tratti
                  insieme contano una
                  sola volta. Andata
                  e ritorno si
                  calcolano
                  separatamente.
                </T>

                <T
                  v="caption"
                  tone="muted"
                >
                  Stime dei percorsi,
                  senza GPS. Servizio
                  volontario: può
                  non coprire tutte
                  le tratte. Dati
                  inviati solo quando
                  cerchi; nessun
                  aggiornamento
                  automatico in
                  background.
                </T>

                <Button
                  small
                  label="Dati Transitous e fonti dei trasporti"
                  variant="ghost"
                  onPress={() =>
                    void Linking.openURL(
                      'https://transitous.org/sources/'
                    )
                  }
                />

                <Button
                  small
                  label="© OpenStreetMap contributors"
                  variant="ghost"
                  onPress={() =>
                    void Linking.openURL(
                      'https://www.openstreetmap.org/copyright'
                    )
                  }
                />
              </View>
            )}
          </View>

          <Button
            variant="ghost"
            label="Chiudi pianificatore"
            disabled={busy}
            onPress={() =>
              setOpened(
                false
              )
            }
          />
        </ScrollView>

        {/* 6. Barra inferiore V3.2 compatta */}
        <View
          style={{
            gap: 9,
            paddingTop: 11,
            paddingHorizontal: 9,
            paddingBottom: 5,
            backgroundColor:
              c.surfaceAlt,
            borderTopWidth: 1,
            borderColor:
              c.border,
          }}
        >
          <View
            style={{
              flexDirection:
                'row',
              alignItems:
                'center',
              justifyContent:
                'space-between',
              gap: 8,
            }}
          >
            <View
              style={{
                flex: 1,
                gap: 4,
              }}
            >
              <T
                v="caption"
                tone="muted"
              >
                RIEPILOGO ·{' '}
                {points.length}{' '}
                {points.length === 1
                  ? 'TAPPA'
                  : 'TAPPE'}
              </T>

              <T
                v="caption"
                bold
              >
                {validCount}/
                {stages.length}{' '}
                tratte valide
              </T>
            </View>

            <T
              v="caption"
              bold
              style={{
                color:
                  canSave
                    ? c.success
                    : c.textMuted,
              }}
            >
              {canSave
                ? '✓ Pronto'
                : '○ Da completare'}
            </T>
          </View>

          {calculatingAt && (
            <View
              style={{
                gap: 6,
              }}
            >
              <T
                v="caption"
                tone="muted"
                accessibilityLiveRegion="polite"
              >
                Calcolo tratto{' '}
                {calculatingAt.current}{' '}
                di{' '}
                {calculatingAt.total}…
              </T>

              <View
                style={{
                  height: 5,
                  borderRadius: 3,
                  backgroundColor:
                    c.border,
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    height: 5,
                    backgroundColor:
                      c.primary,
                    width: `${
                      (
                        calculatingAt.current /
                        calculatingAt.total
                      ) *
                      100
                    }%`,
                  }}
                />
              </View>
            </View>
          )}

          <View
            style={{
              flexDirection:
                'row',
              gap: 8,
            }}
          >
            <View
              style={{
                flex: 0.8,
                minWidth: 0,
              }}
            >
              <Button
                label="Calcola"
                variant="secondary"
                loading={busy}
                disabled={
                  !stages.length
                }
                onPress={calculate}
              />
            </View>

            <View
              style={{
                flex: 1.25,
                minWidth: 0,
              }}
            >
              <Button
                label="Conferma e salva"
                disabled={
                  busy ||
                  !canSave
                }
                onPress={save}
              />
            </View>
          </View>

          {!!message && (
            <T
              v="caption"
              tone="muted"
              accessibilityLiveRegion="polite"
            >
              {message}
            </T>
          )}
        </View>
      </View>
    </Card>
  );
}
