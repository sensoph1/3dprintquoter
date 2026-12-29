/**
 * Pure Bambu Lab MQTT report parser and state merger.
 * Bambu printers send a full `pushall` snapshot on connect followed by small delta packets,
 * so each incoming message is merged cleanly into the printer's current telemetry state.
 */

const normalizeHexColor = (rawColor) => {
  if (!rawColor || typeof rawColor !== 'string') return null;
  const cleaned = rawColor.replace(/^#/, '').trim();
  if (cleaned.length === 8) {
    // Bambu sends RGBA hex like "FF0000FF" -> "#FF0000"
    return `#${cleaned.slice(0, 6).toUpperCase()}`;
  }
  if (cleaned.length === 6) {
    return `#${cleaned.toUpperCase()}`;
  }
  return null;
};

const parseAmsTrays = (amsObj) => {
  if (!amsObj || !Array.isArray(amsObj.ams)) return null;
  const trays = [];
  for (const unit of amsObj.ams) {
    const unitId = Number(unit.id) || 0;
    for (const tray of unit.tray || []) {
      const slotNum = (unitId * 4) + (Number(tray.id) || 0) + 1;
      const type = String(tray.tray_type || '').trim();
      const color = normalizeHexColor(tray.tray_color);
      if (!type && !color) continue;
      trays.push({
        slot: slotNum,
        type: type || 'Filament',
        subBrand: String(tray.tray_sub_brands || '').trim(),
        color: color || '#94a3b8',
        remainPct: typeof tray.remain === 'number' && tray.remain >= 0 ? tray.remain : null,
      });
    }
  }
  return trays;
};

export const createInitialPrinterState = (config) => ({
  printerKey: String(config.printerId),
  serial: String(config.serial || '').trim(),
  printerName: String(config.name || `Printer ${config.printerId}`).trim(),
  online: false,
  gcodeState: 'IDLE',
  progressPct: 0,
  remainingMinutes: 0,
  currentFile: '',
  subtaskName: '',
  nozzleTemp: null,
  bedTemp: null,
  layerNum: null,
  totalLayerNum: null,
  amsTrays: [],
  updatedAt: new Date().toISOString(),
});

export const mergeBambuReport = (prevState, rawPayload) => {
  let parsed = rawPayload;
  if (Buffer.isBuffer(rawPayload)) {
    try {
      parsed = JSON.parse(rawPayload.toString('utf8'));
    } catch {
      return { state: prevState, stateChanged: false, ignored: true };
    }
  } else if (typeof rawPayload === 'string') {
    try {
      parsed = JSON.parse(rawPayload);
    } catch {
      return { state: prevState, stateChanged: false, ignored: true };
    }
  }

  const print = parsed?.print;
  if (!print || typeof print !== 'object') {
    return { state: prevState, stateChanged: false, ignored: true };
  }

  const next = {
    ...prevState,
    online: true,
    updatedAt: new Date().toISOString(),
  };

  if (typeof print.gcode_state === 'string' && print.gcode_state.trim()) {
    next.gcodeState = print.gcode_state.trim().toUpperCase();
  }

  if (typeof print.mc_percent === 'number' && Number.isFinite(print.mc_percent)) {
    next.progressPct = Math.max(0, Math.min(100, Math.round(print.mc_percent)));
  }

  if (typeof print.mc_remaining_time === 'number' && Number.isFinite(print.mc_remaining_time)) {
    next.remainingMinutes = Math.max(0, Math.round(print.mc_remaining_time));
  }

  if (typeof print.gcode_file === 'string') {
    next.currentFile = print.gcode_file.trim();
  }

  if (typeof print.subtask_name === 'string') {
    next.subtaskName = print.subtask_name.trim();
  }

  if (typeof print.nozzle_temper === 'number' && Number.isFinite(print.nozzle_temper)) {
    next.nozzleTemp = Math.round(print.nozzle_temper * 10) / 10;
  }

  if (typeof print.bed_temper === 'number' && Number.isFinite(print.bed_temper)) {
    next.bedTemp = Math.round(print.bed_temper * 10) / 10;
  }

  if (typeof print.layer_num === 'number' && Number.isFinite(print.layer_num)) {
    next.layerNum = Math.max(0, Math.round(print.layer_num));
  }

  if (typeof print.total_layer_num === 'number' && Number.isFinite(print.total_layer_num)) {
    next.totalLayerNum = Math.max(0, Math.round(print.total_layer_num));
  }

  const parsedTrays = parseAmsTrays(print.ams);
  if (parsedTrays !== null) {
    next.amsTrays = parsedTrays;
  }

  // If printer transitions to IDLE or FINISH, zero out stale remaining time
  if (next.gcodeState === 'IDLE' || next.gcodeState === 'FINISH') {
    if (typeof print.mc_remaining_time !== 'number') {
      next.remainingMinutes = 0;
    }
    if (next.gcodeState === 'FINISH') {
      next.progressPct = 100;
    }
  }

  const stateChanged =
    prevState.gcodeState !== next.gcodeState ||
    prevState.online !== next.online ||
    prevState.subtaskName !== next.subtaskName;

  return { state: next, stateChanged, ignored: false };
};

export const toSupabaseRow = (userId, state) => ({
  user_id: userId,
  printer_key: state.printerKey,
  serial: state.serial,
  printer_name: state.printerName,
  online: Boolean(state.online),
  gcode_state: state.gcodeState,
  progress_pct: state.progressPct,
  remaining_minutes: state.remainingMinutes,
  current_file: state.currentFile,
  subtask_name: state.subtaskName,
  nozzle_temp: state.nozzleTemp,
  bed_temp: state.bedTemp,
  layer_num: state.layerNum,
  total_layer_num: state.totalLayerNum,
  ams_trays: state.amsTrays || [],
  updated_at: state.updatedAt || new Date().toISOString(),
});
