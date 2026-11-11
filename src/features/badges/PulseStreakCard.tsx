import React from 'react';
import {
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useAppDataFields } from '../../state/AppData';
import { Card, Button, T } from '../../ui/primitives';
import { useTheme } from '../../theme/ThemeProvider';
import { MIN_TOUCH } from '../../theme/tokens';
import { useBadges } from './Badges';

type StreakData = ReturnType<
  typeof useBadges
>['metrics']['pulseStreak'];

type VisualState =
  | 'complete'
  | 'pending'
  | 'frozen'
  | 'lost'
  | 'new';

function visualState(s: StreakData): VisualState {
  if (s.todayComplete) return 'complete';
  if (s.frozen) return 'frozen';

  if (s.current === 0) {
    return s.best > 0 ? 'lost' : 'new';
  }

  return 'pending';
}

function FlameSymbol({
  state,
  size = 24,
}: {
  state: VisualState;
  size?: number;
}) {
  if (state === 'complete') {
    return (
      <Text
        accessible={false}
        style={{ fontSize: size, lineHeight: size + 4 }}
      >
        🔥
      </Text>
    );
  }

  if (state === 'frozen') {
    return (
      <Text
        accessible={false}
        style={{ fontSize: size, lineHeight: size + 4 }}
      >
        ❄️
      </Text>
    );
  }

  const color =
    state === 'lost'
      ? '#817A87'
      : state === 'new'
        ? '#938A98'
        : '#B5A7B5';

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      accessibilityLabel={
        state === 'lost'
          ? 'Fiamma spenta, streak interrotta'
          : 'Fiamma spenta'
      }
    >
      <Path
        d={
          'M12 22c4.4 0 8-3.6 8-8 ' +
          '0-4-2.5-7.6-6-11 ' +
          '-.4 3.7-2 5.4-4.2 7.3 ' +
          'C9.4 7.8 8.3 5.7 7 4 ' +
          '6.7 8.4 4 10.4 4 14 ' +
          'c0 4.4 3.6 8 8 8Z'
        }
        fill={color}
      />

      {state === 'lost' && (
        <Path
          d="M4 21L20 3"
          stroke="#D6C9D5"
          strokeWidth={2.2}
          strokeLinecap="round"
        />
      )}
    </Svg>
  );
}

function stateText(
  s: StreakData,
  userId: string,
  partnerId: string,
  partnerName: string,
) {
  const state = visualState(s);
  const mine = s.todaySenderIds.includes(userId);
  const partner = s.todaySenderIds.includes(partnerId);

  if (state === 'complete') {
    return {
      title: 'Streak accesa!',
      description:
        'Oggi vi siete cercati entrambi. Giornata completata!',
    };
  }

  if (state === 'frozen') {
    return {
      title: 'Streak congelata',
      description:
        'Avete saltato una giornata. Il conteggio è conservato: ' +
        'inviate entrambi un Pulse oggi per riaccenderla.',
    };
  }

  if (state === 'lost') {
    return {
      title: 'Streak interrotta',
      description:
        'Due giornate consecutive saltate hanno azzerato ' +
        'la streak. Potete ripartire insieme.',
    };
  }

  if (state === 'new') {
    return {
      title: 'Accendete la vostra streak',
      description:
        'La streak parte quando entrambi inviate un Pulse.',
    };
  }

  if (mine && !partner) {
    return {
      title: 'Oggi manca un Pulse',
      description:
        `Hai già inviato il tuo Pulse. Manca quello di ${partnerName}.`,
    };
  }

  if (!mine && partner) {
    return {
      title: 'Tocca a te!',
      description:
        `${partnerName} ha già inviato un Pulse. Ora manchi tu.`,
    };
  }

  return {
    title: 'Giornata ancora aperta',
    description:
      'Oggi non avete ancora inviato entrambi un Pulse.',
  };
}

/**
 * Piccolo indicatore da mettere nella Header della Home.
 *
 * Mostra solo simbolo + numero e non modifica la streak.
 */
export function PulseStreakHeaderButton({
  expanded,
  onPress,
}: {
  expanded: boolean;
  onPress: () => void;
}) {
  const { c, r } = useTheme();
  const { metrics, loading, error, serverDay } = useBadges();

  const ready = !loading && !!serverDay && !error;
  const streak = metrics.pulseStreak;
  const state = ready ? visualState(streak) : 'new';

  const statusLabel = !ready
    ? error
      ? 'streak non disponibile'
      : 'streak in caricamento'
    : state === 'complete'
      ? 'streak accesa'
      : state === 'frozen'
        ? 'streak congelata'
        : state === 'lost'
          ? 'streak interrotta'
          : state === 'new'
            ? 'streak non ancora iniziata'
            : 'giornata ancora incompleta';

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={
        `Apri il riepilogo della streak: ${statusLabel}` +
        (ready ? `, ${streak.current} giorni` : '')
      }
      accessibilityState={{ expanded }}
      aria-expanded={expanded}
      activeOpacity={0.8}
      onPress={onPress}
      style={{
        minHeight: MIN_TOUCH,
        minWidth: 57,
        paddingHorizontal: 7,
        marginHorizontal: 2,
        borderRadius: r.pill,
        borderWidth: 1,
        borderColor: expanded ? c.primary : c.border,
        backgroundColor: expanded
          ? c.primarySoft
          : c.surface,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
        }}
      >
        <FlameSymbol state={state} size={21} />

        <T
          bold
          style={{
            fontSize: 14,
            color: c.text,
            fontVariant: ['tabular-nums'],
          }}
        >
          {ready ? streak.current : '…'}
        </T>
      </View>
    </TouchableOpacity>
  );
}

/**
 * Riepilogo aperto al tocco dell'indicatore.
 *
 * Viene mostrato sotto l'Header, prima del resto
 * della Home. Nessuna scrittura, nessuna RPC nuova.
 */
export function PulseStreakSummary({
  onClose,
}: {
  onClose: () => void;
}) {
  const { c, s, r } = useTheme();
  const { metrics, loading, error, serverDay } = useBadges();

  const d = useAppDataFields([
    'names',
    'userId',
    'partnerId',
  ]);

  const streak = metrics.pulseStreak;
  const ready = !loading && !!serverDay && !error;

  if (!ready) {
    return (
      <Card>
        <View style={{ gap: s.md }}>
          <T v="title">La vostra streak</T>

          <T tone="muted">
            {error
              ? 'Conteggio da aggiornare. Riprova dalla schermata Traguardi.'
              : 'In attesa del giorno italiano dal server…'}
          </T>

          <Button
            label="Chiudi"
            variant="secondary"
            onPress={onClose}
          />
        </View>
      </Card>
    );
  }

  const state = visualState(streak);
  const partnerName = d.names[d.partnerId] || 'Partner';

  const mine = streak.todaySenderIds.includes(d.userId);
  const partner = streak.todaySenderIds.includes(
    d.partnerId,
  );

  const content = stateText(
    streak,
    d.userId,
    d.partnerId,
    partnerName,
  );

  const color =
    state === 'frozen'
      ? '#91C8F0'
      : state === 'complete'
        ? c.primary
        : state === 'lost'
          ? c.textMuted
          : c.text;

  return (
    <Card
      style={{
        borderWidth: 1,
        borderColor:
          state === 'frozen' ? '#627F99' : c.border,
        borderRadius: r.lg,
      }}
    >
      <View style={{ gap: s.md }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: s.md,
          }}
        >
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: r.md,
              backgroundColor: c.surfaceAlt,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <FlameSymbol state={state} size={29} />
          </View>

          <View style={{ flex: 1, gap: 4 }}>
            <T
              v="title"
              style={{ color }}
            >
              {content.title}
            </T>

            <T tone="muted" v="caption">
              {streak.current}{' '}
              {streak.current === 1 ? 'giorno' : 'giorni'}
              {state === 'frozen' ? ' · congelati' : ''}
            </T>
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Chiudi riepilogo streak"
            onPress={onClose}
            style={{
              minHeight: MIN_TOUCH,
              minWidth: MIN_TOUCH,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <T tone="muted" bold>
              ✕
            </T>
          </TouchableOpacity>
        </View>

        <T>{content.description}</T>

        <View
          style={{
            height: 1,
            backgroundColor: c.border,
          }}
        />

        <View
          style={{
            flexDirection: 'row',
            gap: s.md,
            justifyContent: 'space-between',
          }}
        >
          <View
            style={{
              flex: 1,
              gap: 4,
            }}
          >
            <T bold>
              <T
                style={{
                  color: mine ? c.success : c.textMuted,
                }}
              >
                {mine ? '✓' : '○'}{' '}
              </T>
              Tu
            </T>

            <T tone="muted" v="caption">
              {mine ? 'Pulse inviato' : 'Da inviare'}
            </T>
          </View>

          <View
            style={{
              flex: 1,
              gap: 4,
            }}
          >
            <T bold numberOfLines={1}>
              <T
                style={{
                  color: partner
                    ? c.success
                    : c.textMuted,
                }}
              >
                {partner ? '✓' : '○'}{' '}
              </T>
              {partnerName}
            </T>

            <T tone="muted" v="caption">
              {partner ? 'Pulse inviato' : 'Da inviare'}
            </T>
          </View>
        </View>

        <View
          style={{
            backgroundColor: c.surfaceAlt,
            borderRadius: r.md,
            padding: s.md,
            gap: s.xs,
          }}
        >
          <T bold v="caption">
            Come funziona
          </T>

          <T tone="muted" v="caption">
            La giornata si completa quando entrambi
            inviate un Pulse. Un giorno saltato congela
            il conteggio. Due giorni consecutivi
            saltati lo azzerano al termine del secondo.
          </T>
        </View>
      </View>
    </Card>
  );
}

/**
 * Componente originale mantenuto per compatibilità.
 * Non viene più mostrato nella nuova Home.
 */
export function PulseStreakCard() {
  const { metrics, loading, error, serverDay } = useBadges();
  const d = useAppDataFields([
    'names',
    'userId',
    'partnerId',
  ]);

  const streak = metrics.pulseStreak;

  return (
    <Card>
      <T v="title">
        {streak.frozen ? '❄️' : '🔥'} La vostra streak ·{' '}
        {streak.current}{' '}
        {streak.current === 1 ? 'giorno' : 'giorni'}
      </T>

      <T tone="muted">
        {loading || !serverDay
          ? 'In attesa del giorno italiano dal server…'
          : error
            ? 'Conteggio da aggiornare. Riprova dalla schermata Traguardi.'
            : streak.todayComplete
              ? 'Oggi vi siete cercati entrambi. Giornata completata!'
              : streak.frozen
                ? 'Un giorno saltato: conteggio congelato. Inviate entrambi un Pulse oggi per continuare.'
                : 'Per completare oggi serve almeno un Pulse da ciascuno.'}
      </T>

      {!loading && !error && serverDay && (
        <>
          <T>
            Tu:{' '}
            {streak.todaySenderIds.includes(d.userId)
              ? '✓ Pulse inviato'
              : 'da inviare'}
            {' · '}
            {d.names[d.partnerId] || 'Partner'}:{' '}
            {streak.todaySenderIds.includes(d.partnerId)
              ? '✓ Pulse inviato'
              : 'da inviare'}
          </T>

          <T tone="muted">
            Un giorno saltato non aumenta il conteggio.
            Due giorni consecutivi saltati lo azzerano,
            al termine del secondo giorno.
          </T>
        </>
      )}
    </Card>
  );
}
