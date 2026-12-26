// -----------------------------------------------------------------------------
// Dashboard widget: the tariff and the Heartbeat at a glance. Content is
// DECLARATIVE (value, status, button...): the core renders it with its own
// theme and translations. Check it with `validateWidgetContent` in the tests.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { dynamicPulse, FEATURE } from './devices/dynamicPulse.js';
import { t } from './i18n.js';

const logger = createLogger({ name: 'widgets' });

export const ENERGY_OVERVIEW_WIDGET = 'energy_overview';
export const WIDGET_ACTIONS = { REFRESH: 'refresh', AUTO_MODE: 'enable_auto_mode' };

const yesNo = (flag, yes, no) => ({
  value: flag ? yes : no,
  color: flag ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.NEUTRAL,
});

// Intl formatters hold native memory the GC does not see: build one per
// language once and reuse it, rather than at every widget render.
const timeFormats = new Map();

function formatTime(date, language) {
  let format = timeFormats.get(language);
  if (!format) {
    format = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' });
    timeFormats.set(language, format);
  }
  return format.format(date);
}

export const WIDGETS = {
  [ENERGY_OVERVIEW_WIDGET]: {
    async get(gladys, { language = 'en', runtime }) {
      logger.debug(`onWidgetGet <- ${ENERGY_OVERVIEW_WIDGET}`);
      const system = await runtime.systemFor();
      const snapshot = system ? runtime.snapshotFor(system.id) : null;
      if (!system || !snapshot) {
        return {
          ttl_seconds: 60,
          components: [
            {
              type: 'text',
              text: t(
                'No data yet: set the refresh token in the integration settings.',
                'Pas encore de données : renseignez le jeton de rafraîchissement dans la configuration.',
                'Noch keine Daten: Refresh-Token in den Einstellungen eintragen.',
                'Aún no hay datos: indique el token de actualización en la configuración.',
              ),
            },
          ],
        };
      }
      const ids = gladys.externalIds('dynamic-pulse', system.id);
      const { analysis } = snapshot;
      const items = [];
      if (analysis) {
        items.push(
          {
            label: t(
              'Below 24 h average',
              'Sous la moyenne 24 h',
              'Unter 24-h-Schnitt',
              'Bajo la media 24 h',
            ),
            icon: 'trending-down',
            ...yesNo(
              analysis.belowAverage,
              t('Yes', 'Oui', 'Ja', 'Sí'),
              t('No', 'Non', 'Nein', 'No'),
            ),
          },
          {
            label: t(
              'Cheapest window',
              'Créneau le moins cher',
              'Günstigstes Fenster',
              'Franja más barata',
            ),
            icon: 'clock',
            value: analysis.cheapest
              ? `${formatTime(analysis.cheapest.start, language)} – ${formatTime(analysis.cheapest.end, language)}`
              : '–',
            color: analysis.cheapestNow ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.NEUTRAL,
          },
        );
      }
      if (snapshot.live) {
        items.push({
          label: t('Heartbeat', 'Heartbeat', 'Heartbeat', 'Heartbeat'),
          icon: 'activity',
          ...(snapshot.live.online
            ? { value: t('Online', 'En ligne', 'Online', 'En línea'), color: WIDGET_COLORS.SUCCESS }
            : {
                value: t('Offline', 'Hors ligne', 'Offline', 'Sin conexión'),
                color: WIDGET_COLORS.DANGER,
              }),
        });
      }
      return {
        // The tiles follow the published states live; this only carries the
        // computed rows, refreshed with the polls.
        ttl_seconds: 300,
        components: [
          {
            type: 'value',
            label: t('Current price', 'Prix actuel', 'Aktueller Preis', 'Precio actual'),
            icon: 'zap',
            device_feature: ids.feature(FEATURE.PRICE),
          },
          {
            type: 'value',
            label: t('Solar', 'Solaire', 'Solar', 'Solar'),
            icon: 'sun',
            device_feature: ids.feature(FEATURE.PV_POWER),
          },
          {
            type: 'value',
            label: t('Battery', 'Batterie', 'Batterie', 'Batería'),
            icon: 'battery',
            device_feature: ids.feature(FEATURE.BATTERY_LEVEL),
          },
          { type: 'status', items },
          {
            type: 'button',
            label: t('Refresh', 'Actualiser', 'Aktualisieren', 'Actualizar'),
            icon: 'refresh-cw',
            style: 'secondary',
            action: {
              key: WIDGET_ACTIONS.REFRESH,
              params: { device: dynamicPulse.deviceExternalId(gladys, system.id) },
            },
          },
          {
            type: 'button',
            label: t(
              'Heartbeat auto mode',
              'Mode auto Heartbeat',
              'Heartbeat-Automatik',
              'Modo auto Heartbeat',
            ),
            icon: 'cpu',
            style: 'secondary',
            action: {
              key: WIDGET_ACTIONS.AUTO_MODE,
              params: { device: dynamicPulse.deviceExternalId(gladys, system.id) },
            },
          },
        ],
      };
    },

    // `params` were declared in the content above: never user input.
    async action(gladys, { actionKey, params, runtime }) {
      logger.info(`onWidgetAction <- ${ENERGY_OVERVIEW_WIDGET}.${actionKey}`);
      const system = await runtime.systemFor(params.device);
      if (!system) throw new Error('Unknown system');
      if (actionKey === WIDGET_ACTIONS.REFRESH) {
        await runtime.refresh(system);
        return t(
          'Data refreshed.',
          'Données actualisées.',
          'Daten aktualisiert.',
          'Datos actualizados.',
        );
      }
      if (actionKey === WIDGET_ACTIONS.AUTO_MODE) {
        await runtime.api.setAutoMode(system.id, true);
        return t(
          'Heartbeat automatic mode enabled.',
          'Mode automatique Heartbeat activé.',
          'Heartbeat-Automatikmodus aktiviert.',
          'Modo automático de Heartbeat activado.',
        );
      }
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};

/** Ask the core to re-pull every widget now instead of waiting for the TTL. */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) gladys.requestWidgetRefresh(key);
}
