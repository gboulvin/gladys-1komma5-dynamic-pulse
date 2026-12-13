// -----------------------------------------------------------------------------
// Entry point of the Gladys external integration: SDK wiring only. The logic
// lives in src/ (runtime, devices, scenes, widgets). Handlers are registered
// BEFORE connect().
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { DEVICE_BLUEPRINTS } from './src/devices/index.js';
import { createRuntime } from './src/runtime.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { WIDGETS, refreshWidgets } from './src/widgets.js';
import { t } from './src/i18n.js';

const gladys = new GladysIntegration();
const runtime = createRuntime({ gladys });

// --- Discovery: Gladys asks for the list of devices --------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> publishing discovered devices');
  await gladys.publishDiscoveredDevices(await runtime.discoveredDevices());
});

// --- Polling: Gladys asks to refresh a device --------------------------------
gladys.onPoll(async (device) => {
  if (!(await runtime.pollDevice(device))) {
    logger.debug(`onPoll skipped for ${device.external_id}`);
  }
});

// All the states are read-only sensors: no onSetValue.

// --- Manifest actions: buttons of the Configuration screen -------------------
for (const blueprint of DEVICE_BLUEPRINTS) {
  for (const [actionKey, handler] of Object.entries(blueprint.actions ?? {})) {
    gladys.onAction(actionKey, (fields) => handler(gladys, { fields, runtime }));
  }
}

// --- Scene actions -----------------------------------------------------------
// Scene TRIGGERS need no handler: runtime.refresh fires them (publishSceneEvent).
for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(actionKey, (fields) => handler(gladys, { fields, runtime }));
}

// --- Dashboard widgets -------------------------------------------------------
for (const [widgetKey, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(widgetKey, (request) => widget.get(gladys, { ...request, runtime }));
  if (typeof widget.action === 'function') {
    gladys.onWidgetAction(widgetKey, (actionKey, params) =>
      widget.action(gladys, { actionKey, params, runtime }),
    );
  }
}

// Report the cloud status shown in the Configuration screen.
async function reportStatus() {
  if (!runtime.config.refresh_token) {
    await gladys.setConnectionStatus(
      false,
      t(
        'Set the refresh token in the settings.',
        'Renseignez le jeton de rafraîchissement dans la configuration.',
        'Refresh-Token in den Einstellungen eintragen.',
        'Indique el token de actualización en la configuración.',
      ),
    );
    return;
  }
  try {
    await runtime.listSystems();
    await gladys.setConnectionStatus(true);
  } catch (err) {
    logger.error('1KOMMA5° connection failed', err.message);
    await gladys.setConnectionStatus(
      false,
      t(
        'The 1KOMMA5° cloud refused the connection: check the refresh token.',
        'Le cloud 1KOMMA5° a refusé la connexion : vérifiez le jeton.',
        'Die 1KOMMA5°-Cloud hat die Verbindung abgelehnt: Token prüfen.',
        'La nube de 1KOMMA5° rechazó la conexión: compruebe el token.',
      ),
    );
  }
}

gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  runtime.setConfig(newConfig);
  await reportStatus();
  refreshWidgets(gladys);
});

gladys.on('connected', async () => {
  try {
    runtime.setConfig(await gladys.getConfig());
    await reportStatus();
    if (runtime.config.refresh_token) {
      await gladys.publishDiscoveredDevices(await runtime.discoveredDevices()).catch((err) => {
        logger.error('Publishing devices failed', err.message);
      });
    }
    refreshWidgets(gladys);
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
  }
});

gladys.handleShutdown((signal) => logger.info(`Received ${signal} -> graceful shutdown`));

logger.info('Starting the 1KOMMA5° Dynamic Pulse integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
