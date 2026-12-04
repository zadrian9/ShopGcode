import type {
  BoundingBox,
  IRCommand,
  PostOptions,
  PostResult,
  ToolpathOperation,
} from './ir';

export function postProcess(op: ToolpathOperation, options: PostOptions): PostResult {
  return postProcessJob([op], options);
}

export function postProcessJob(ops: ToolpathOperation[], options: PostOptions): PostResult {
  if (ops.length === 0) {
    throw new Error('Add at least one operation to generate G-code.');
  }

  const { machine, units, coordMode, subprogramMode } = options;
  const isGrbl = machine.controller === 'grbl';
  const isSiemens = machine.controller === 'siemens';
  const isHeidenhain = machine.controller === 'heidenhain';
  const precision = units === 'inch' ? 4 : 3;
  const padDigits = machine.programNumberDigits ?? (machine.controller.startsWith('haas') ? 5 : 4);
  const useSub = subprogramMode !== 'none' && machine.supportsSubprograms !== false && !isGrbl;
  const wcsList =
    options.workOffsets && options.workOffsets.length > 0
      ? options.workOffsets
      : [options.workOffset || 'G54'];
  const warnings: string[] = [];
  const pushWarning = (msg: string) => {
    if (!warnings.includes(msg)) warnings.push(msg);
  };
  if (subprogramMode !== 'none' && !useSub) {
    if (isSiemens) {
      pushWarning('Siemens 840D uses .SPF / L-subprogram calls rather than M98/M97/O-sub; inlined into main program.');
    } else if (isHeidenhain) {
      pushWarning('Heidenhain ISO uses G98 L# local labels rather than M98/M97/O-sub; inlined into main program.');
    } else {
      pushWarning('GRBL does not support subprograms (M98/M97/O-sub); inlined into main program.');
    }
  } else if (useSub) {
    if (machine.controller === 'fanuc' && subprogramMode === 'm97') {
      pushWarning('Fanuc 0i/31i uses M98 for subprograms; M97 is a Haas local subprogram code — verify MTB support.');
    }
    if (
      (machine.controller === 'fanuc' || machine.controller === 'haas' || machine.controller === 'haas-classic') &&
      subprogramMode === 'linuxcnc'
    ) {
      pushWarning('O-word subprograms (O### sub/call) are LinuxCNC/PathPilot syntax and unsupported on Fanuc/Haas; use M98 or M97.');
    }
    if (machine.controller === 'linuxcnc' && subprogramMode === 'm97') {
      pushWarning('LinuxCNC / PathPilot does not support Haas M97 local subprograms; use LinuxCNC O-sub or M98.');
    }
  }

  const mainLines: string[] = [];
  const allSubBlocks: string[][] = [];

  const round = (n: number): number => {
    const f = Math.pow(10, precision);
    const v = Math.round(n * f) / f;
    return Object.is(v, -0) ? 0 : v;
  };

  const fmt = (n: number): string => {
    const r = round(n);
    const s = r.toFixed(precision).replace(/0+$/, '');
    return s.endsWith('.') ? `${s}0` : s;
  };

  const maxZLimit =
    options.maxZPlane !== undefined && Number.isFinite(options.maxZPlane)
      ? round(options.maxZPlane)
      : undefined;
  if (maxZLimit !== undefined && maxZLimit <= 0) {
    pushWarning(
      `Max Z Plane (${fmt(maxZLimit)} ${units}) is at or below Z0 — verify part top clearance!`
    );
  }

  const clampZ = (z: number, label = 'Z'): number => {
    const rz = round(z);
    if (maxZLimit !== undefined && rz > maxZLimit) {
      pushWarning(
        `MAX Z CLAMP: ${label} ${fmt(rz)} ${units} clamped to Max Z Plane ${fmt(maxZLimit)} ${units}.`
      );
      return maxZLimit;
    }
    return rz;
  };

  const maxRpmLimit =
    machine.maxRpm !== undefined && machine.maxRpm > 0 ? Math.round(machine.maxRpm) : undefined;
  const clampRpm = (rpm: number): number => {
    const rounded = Math.round(rpm);
    if (maxRpmLimit !== undefined && rounded > maxRpmLimit) {
      pushWarning(
        `RPM CLAMP: Requested S${rounded} clamped to ${machine.name} max S${maxRpmLimit}.`
      );
      return maxRpmLimit;
    }
    return rounded;
  };

  const maxFeedLimit =
    machine.maxFeed !== undefined && machine.maxFeed > 0
      ? round(
          machine.defaultUnits === units
            ? machine.maxFeed
            : machine.defaultUnits === 'inch'
            ? machine.maxFeed * 25.4
            : machine.maxFeed / 25.4
        )
      : undefined;
  const clampFeed = (feed: number): number => {
    if (maxFeedLimit !== undefined && feed > maxFeedLimit + 1e-6) {
      pushWarning(
        `FEED CLAMP: Requested F${fmt(feed)} clamped to ${machine.name} max F${fmt(maxFeedLimit)} ${units}/min.`
      );
      return maxFeedLimit;
    }
    return feed;
  };

  const resolveOpSafeZ = (opSafeZ: number, opIdx: number): number => {
    const raw =
      options.globalSafeZ !== undefined && Number.isFinite(options.globalSafeZ)
        ? options.globalSafeZ
        : opSafeZ;
    return clampZ(raw, `Op ${opIdx + 1} Safe Z`);
  };

  const pos = { x: ops[0].datumX, y: ops[0].datumY, z: resolveOpSafeZ(ops[0].safeZ, 0) };
  let activeFeed: number | null = null;
  let activeMotion: 'G00' | 'G01' | 'G02' | 'G03' | null = null;
  let activeTool: number | null = null;
  let activeRpm: number | null = null;
  let estSeconds = 0;
  const minCutZByTool = new Map<number, number>();

  const recordCutZ = (zVal: number) => {
    if (activeTool === null || zVal >= 0) return;
    const prev = minCutZByTool.get(activeTool);
    if (prev === undefined || zVal < prev) {
      minCutZByTool.set(activeTool, zVal);
    }
  };

  const bounds: BoundingBox = {
    minX: Infinity, maxX: -Infinity,
    minY: Infinity, maxY: -Infinity,
    minZ: Infinity, maxZ: -Infinity,
  };

  const fmtComment = (text: string): string => {
    const clean = text.toUpperCase().replace(/[()]/g, '');
    return machine.commentStyle === 'paren' ? `(${clean})` : `; ${clean}`;
  };

  const updateBounds = (x: number, y: number, z: number) => {
    bounds.minX = Math.min(bounds.minX, x);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.minY = Math.min(bounds.minY, y);
    bounds.maxY = Math.max(bounds.maxY, y);
    bounds.minZ = Math.min(bounds.minZ, z);
    bounds.maxZ = Math.max(bounds.maxZ, z);
  };

  const buildAxisWords = (
    targetX?: number,
    targetY?: number,
    targetZ?: number,
    forceMode?: 'G90' | 'G91'
  ): { words: string[]; dist: number } => {
    const mode = forceMode ?? coordMode;
    const words: string[] = [];
    const nextX = targetX !== undefined ? round(targetX) : pos.x;
    const nextY = targetY !== undefined ? round(targetY) : pos.y;
    const nextZ = targetZ !== undefined ? clampZ(targetZ, 'Z move') : pos.z;

    const dx = round(nextX - pos.x);
    const dy = round(nextY - pos.y);
    const dz = round(nextZ - pos.z);
    const dist = Math.hypot(dx, dy, dz);

    if (targetX !== undefined && (mode === 'G90' || dx !== 0)) {
      words.push(`X${fmt(mode === 'G90' ? nextX : dx)}`);
    }
    if (targetY !== undefined && (mode === 'G90' || dy !== 0)) {
      words.push(`Y${fmt(mode === 'G90' ? nextY : dy)}`);
    }
    if (targetZ !== undefined && (mode === 'G90' || dz !== 0)) {
      words.push(`Z${fmt(mode === 'G90' ? nextZ : dz)}`);
    }

    pos.x = nextX;
    pos.y = nextY;
    pos.z = nextZ;
    updateBounds(pos.x, pos.y, pos.z);
    return { words, dist };
  };

  const emitRapid = (buf: string[], x?: number, y?: number, z?: number, forceMode?: 'G90' | 'G91') => {
    const { words, dist } = buildAxisWords(x, y, z, forceMode);
    if (words.length === 0) return;
    const g = activeMotion === 'G00' ? '' : 'G00 ';
    activeMotion = 'G00';
    buf.push(`${g}${words.join(' ')}`);
    estSeconds += (dist / (units === 'inch' ? 400 : 10000)) * 60;
  };

  const emitLinear = (buf: string[], x?: number, y?: number, z?: number, feed?: number) => {
    const { words, dist } = buildAxisWords(x, y, z);
    if (words.length === 0) return;
    if (z !== undefined) recordCutZ(pos.z);
    const g = activeMotion === 'G01' ? '' : 'G01 ';
    activeMotion = 'G01';
    let feedStr = '';
    if (feed !== undefined) {
      const effFeed = clampFeed(feed);
      if (effFeed !== activeFeed) {
        activeFeed = effFeed;
        feedStr = ` F${fmt(effFeed)}`;
      }
    }
    buf.push(`${g}${words.join(' ')}${feedStr}`);
    if (activeFeed && activeFeed > 0) estSeconds += (dist / activeFeed) * 60;
  };

  const emitArc = (buf: string[], cw: boolean, x: number, y: number, cx: number, cy: number, z?: number, feed?: number) => {
    const dxCenter = round(cx - pos.x);
    const dyCenter = round(cy - pos.y);
    const radius = Math.hypot(dxCenter, dyCenter);
    const useAbsIJ = isHeidenhain && coordMode === 'G90';
    const iVal = useAbsIJ ? round(cx) : dxCenter;
    const jVal = useAbsIJ ? round(cy) : dyCenter;
    const isFullCircle = round(x) === pos.x && round(y) === pos.y;
    const emitExplicitFullCircleXY = (isHeidenhain || isSiemens) && coordMode === 'G90';

    const { words } = buildAxisWords(
      isFullCircle && !emitExplicitFullCircleXY ? undefined : x,
      isFullCircle && !emitExplicitFullCircleXY ? undefined : y,
      z
    );
    if (z !== undefined) recordCutZ(pos.z);
    if (isFullCircle) {
      updateBounds(cx - radius, cy - radius, pos.z);
      updateBounds(cx + radius, cy + radius, pos.z);
    }

    const gCode = cw ? 'G02' : 'G03';
    const gPrefix = activeMotion === gCode ? '' : `${gCode} `;
    activeMotion = gCode;
    let feedStr = '';
    if (feed !== undefined) {
      const effFeed = clampFeed(feed);
      if (effFeed !== activeFeed) {
        activeFeed = effFeed;
        feedStr = ` F${fmt(effFeed)}`;
      }
    }
    const xyStr = words.length > 0 ? `${words.join(' ')} ` : '';
    buf.push(`${gPrefix}${xyStr}I${fmt(iVal)} J${fmt(jVal)}${feedStr}`);
    const arcLen = isFullCircle ? 2 * Math.PI * radius : Math.PI * radius * 0.5;
    if (activeFeed && activeFeed > 0) estSeconds += (arcLen / activeFeed) * 60;
  };

  const emitDrillCycle = (buf: string[], cmd: Extract<IRCommand, { type: 'drillCycle' }>, opOrigSafeZ: number, opIdx: number) => {
    const effRPlane = clampZ(cmd.rPlane, 'Drill R-Plane');
    const rawRetractZ =
      options.globalSafeZ !== undefined &&
      Number.isFinite(options.globalSafeZ) &&
      Math.abs(cmd.retractZ - opOrigSafeZ) < 1e-6
        ? options.globalSafeZ
        : cmd.retractZ;
    const effRetractZ = clampZ(rawRetractZ, `Op ${opIdx + 1} Drill Retract`);
    const effFeed = clampFeed(cmd.feed);
    recordCutZ(cmd.zBottom);

    const mustExpand = options.expandCannedCycles || !machine.supportsCannedCycles;
    if (mustExpand) {
      if (cmd.cycle === 'G84') {
        if (isSiemens) {
          pushWarning('Rigid tapping (G84) cannot be safely expanded to G1 moves — use native Siemens CYCLE84.');
        } else if (isHeidenhain) {
          pushWarning('Rigid tapping (G84) cannot be safely expanded to G1 moves — use Heidenhain CYCL DEF 207 or ISO G84 with pitch feed.');
        } else {
          pushWarning('Rigid tapping (G84) cannot be safely expanded to G1 moves.');
        }
      }
      buf.push(fmtComment(`EXPANDED ${cmd.cycle} CYCLE`));
      for (const hole of cmd.holes) {
        emitRapid(buf, hole.x, hole.y);
        emitRapid(buf, undefined, undefined, effRPlane);
        if ((cmd.cycle === 'G83' || cmd.cycle === 'G73') && cmd.peckQ && cmd.peckQ > 0) {
          let curZ = effRPlane;
          while (curZ > cmd.zBottom) {
            curZ = Math.max(cmd.zBottom, round(curZ - cmd.peckQ));
            emitLinear(buf, undefined, undefined, curZ, effFeed);
            if (curZ > cmd.zBottom) {
              const retTo = cmd.cycle === 'G83' ? effRPlane : Math.min(effRPlane, curZ + (units === 'inch' ? 0.03 : 0.75));
              emitRapid(buf, undefined, undefined, retTo);
              if (cmd.cycle === 'G83') {
                emitRapid(buf, undefined, undefined, Math.min(effRPlane, curZ + (units === 'inch' ? 0.02 : 0.5)));
              }
            }
          }
        } else {
          emitLinear(buf, undefined, undefined, cmd.zBottom, effFeed);
          if (cmd.cycle === 'G82' && cmd.dwellP) {
            if (isSiemens || isHeidenhain) {
              buf.push(`G04 F${fmt(cmd.dwellP)}`);
            } else {
              const pVal = machine.controller === 'fanuc' ? Math.round(cmd.dwellP * 1000) : fmt(cmd.dwellP);
              buf.push(`G04 P${pVal}`);
            }
          }
        }
        emitRapid(buf, undefined, undefined, effRetractZ);
      }
      return;
    }

    if (machine.controller === 'linuxcnc' && cmd.cycle === 'G84') {
      pushWarning(
        'LinuxCNC / PathPilot uses G33.1 for rigid tapping (G84 requires a floating tap holder or PathPilot macro); verify before running.'
      );
    }

    if (cmd.cycle === 'G84' && machine.rigidTapRequiresM29 && cmd.rpm) {
      buf.push(`M29 S${clampRpm(cmd.rpm)}`);
    }

    const retractCode = options.drillRetractMode ?? 'G98';
    cmd.holes.forEach((hole, idx) => {
      if (idx === 0) {
        const { words } = buildAxisWords(hole.x, hole.y);
        const rVal = coordMode === 'G90' ? effRPlane : round(effRPlane - pos.z);
        const zVal = coordMode === 'G90' ? cmd.zBottom : round(cmd.zBottom - effRPlane);
        const parts = [retractCode, cmd.cycle, ...words, `Z${fmt(zVal)}`, `R${fmt(rVal)}`];
        if ((cmd.cycle === 'G83' || cmd.cycle === 'G73') && cmd.peckQ) parts.push(`Q${fmt(cmd.peckQ)}`);
        if (cmd.cycle === 'G82' && cmd.dwellP) {
          const pVal = machine.controller === 'fanuc' ? Math.round(cmd.dwellP * 1000) : fmt(cmd.dwellP);
          parts.push(`P${pVal}`);
        }
        parts.push(`F${fmt(effFeed)}`);
        buf.push(parts.join(' '));
        activeMotion = null;
        activeFeed = effFeed;
      } else {
        const { words } = buildAxisWords(hole.x, hole.y);
        buf.push(words.join(' '));
      }
      updateBounds(hole.x, hole.y, cmd.zBottom);
      estSeconds += 3;
    });
    buf.push('G80');
    activeMotion = null;
  };

  const emitCuttingBody = (
    buf: string[],
    op: ToolpathOperation,
    opSafeZ: number,
    opIdx: number,
    cuttingCmds: IRCommand[],
    forSub: boolean
  ) => {
    // Reset tracked pos to datum at start of cutting body
    pos.x = round(op.datumX);
    pos.y = round(op.datumY);
    pos.z = opSafeZ;
    activeMotion = null;
    activeFeed = null;

    if (coordMode === 'G91') {
      buf.push('G91 ' + fmtComment('SWITCH TO INCREMENTAL MODE'));
    }

    for (const cmd of cuttingCmds) {
      switch (cmd.type) {
        case 'comment': buf.push(fmtComment(cmd.text)); break;
        case 'rapid': {
          const targetZ =
            cmd.z !== undefined &&
            options.globalSafeZ !== undefined &&
            Number.isFinite(options.globalSafeZ) &&
            Math.abs(cmd.z - op.safeZ) < 1e-6
              ? opSafeZ
              : cmd.z;
          emitRapid(buf, cmd.x, cmd.y, targetZ);
          break;
        }
        case 'linear': emitLinear(buf, cmd.x, cmd.y, cmd.z, cmd.feed); break;
        case 'arc': emitArc(buf, cmd.cw, cmd.x, cmd.y, cmd.cx, cmd.cy, cmd.z, cmd.feed); break;
        case 'drillCycle': emitDrillCycle(buf, cmd, op.safeZ, opIdx); break;
        case 'cutterComp':
          if (isGrbl) {
            if (cmd.mode !== 'G40') pushWarning('GRBL does not support G41/G42 cutter compensation; skipped.');
          } else {
            buf.push(cmd.mode === 'G40' ? 'G40' : `${cmd.mode} D${cmd.dOffset ?? activeTool ?? 1}`);
          }
          break;
      }
    }

    if (coordMode === 'G91') {
      if (forSub && options.subprogramStartsAtDatum) {
        emitRapid(buf, undefined, undefined, opSafeZ);
        emitRapid(buf, op.datumX, op.datumY);
      }
      buf.push('G90 ' + fmtComment('RESTORE ABSOLUTE MODE'));
      activeMotion = null;
    }
  };

  // --- PROGRAM HEADER & SAFETY DISCLAIMER ---
  const progTitle = ops.length === 1 ? ops[0].name : `MULTI-OP JOB (${ops.length} OPS)`;
  if (isHeidenhain) {
    mainLines.push(`%O${String(options.programNumber).padStart(padDigits, '0')} ${units === 'inch' ? 'G70' : 'G71'}`);
  } else if (machine.usePercentWrapper) {
    mainLines.push('%');
  }
  if (machine.programNumberPrefix === 'O') {
    mainLines.push(`O${String(options.programNumber).padStart(padDigits, '0')} ${fmtComment(progTitle)}`);
  } else {
    mainLines.push(fmtComment(progTitle));
  }
  mainLines.push(fmtComment('NOTICE: DRY RUN AND VERIFY ALL CODE BEFORE CUTTING'));
  mainLines.push(fmtComment('USER ASSUMES ALL LIABILITY FOR CRASHES OR MACHINE DAMAGE'));
  mainLines.push(
    fmtComment(`POST: ${machine.name} | MODE: ${coordMode} | WCS: ${wcsList.join(' ')} | ${units.toUpperCase()}`)
  );

  const toolSummary = new Map<number, string>();
  for (const op of ops) {
    for (const c of op.commands) {
      if (c.type === 'toolChange' && !toolSummary.has(c.toolNumber)) {
        toolSummary.set(c.toolNumber, c.description ?? `TOOL ${c.toolNumber}`);
      }
    }
  }
  toolSummary.forEach((desc, num) => mainLines.push(fmtComment(`T${num}: ${desc}`)));
  const safeStart =
    machine.controller === 'linuxcnc' && units === 'mm'
      ? machine.safeStartLine.replace(/G64\s+P0\.001\b/i, 'G64 P0.025')
      : machine.safeStartLine;
  const unitCode = isSiemens || isHeidenhain ? (units === 'inch' ? 'G70' : 'G71') : units === 'inch' ? 'G20' : 'G21';
  mainLines.push(`${safeStart} ${unitCode}`);

  // --- PROCESS EACH OPERATION (TOOL-FIRST ACROSS ALL SELECTED VISES G54..G59) ---
  ops.forEach((op, opIdx) => {
    const subNum = options.subprogramNumber + opIdx;
    const opSafeZ = resolveOpSafeZ(op.safeZ, opIdx);
    const toolCmd = op.commands.find((c): c is Extract<IRCommand, { type: 'toolChange' }> => c.type === 'toolChange');
    const spindleCmd = op.commands.find((c): c is Extract<IRCommand, { type: 'spindle' }> => c.type === 'spindle');
    const coolantCmd = op.commands.find((c): c is Extract<IRCommand, { type: 'coolant' }> => c.type === 'coolant');
    const cuttingCmds = op.commands.filter(
      (c) => c.type !== 'toolChange' && c.type !== 'spindle' && c.type !== 'coolant'
    );

    mainLines.push('');
    mainLines.push(fmtComment(`OP ${opIdx + 1}: ${op.name}`));

    let needsHeightOffset = false;
    if (toolCmd) {
      const needsChange = activeTool !== toolCmd.toolNumber;
      if (needsChange) {
        if (activeTool !== null) {
          if (machine.supportsCoolant !== false) mainLines.push('M09');
          mainLines.push('M05');
          if (!isGrbl) {
            if (isSiemens) {
              mainLines.push('SUPA G00 Z0 D0');
            } else if (isHeidenhain) {
              mainLines.push('G00 Z0 M91');
            } else {
              mainLines.push(machine.controller === 'haas' ? 'G53 G00 Z0.' : 'G91 G28 Z0.\nG90');
            }
          } else {
            mainLines.push('M00');
            mainLines.push(fmtComment(`MANUAL TOOL CHANGE TO T${toolCmd.toolNumber}`));
            pushWarning('Multi-tool GRBL job: inserted M00 pause for manual tool change (GRBL does not support M06).');
          }
        }
        if (options.optionalStopBeforeTool && !isGrbl) mainLines.push('M01');
        if (toolCmd.description) mainLines.push(fmtComment(`T${toolCmd.toolNumber}: ${toolCmd.description}`));
        if (!isGrbl) mainLines.push(`T${toolCmd.toolNumber} M06`);
        activeTool = toolCmd.toolNumber;
        activeRpm = null;
        needsHeightOffset = true;
      } else {
        mainLines.push(fmtComment(`CONTINUING WITH T${toolCmd.toolNumber}`));
      }
    }

    if (spindleCmd) {
      if (spindleCmd.dir === 'off' || spindleCmd.rpm <= 0) {
        if (activeRpm !== null || spindleCmd.dir === 'off') {
          mainLines.push('M05');
        }
        activeRpm = null;
      } else {
        if (isGrbl && spindleCmd.dir === 'ccw') {
          pushWarning('GRBL M04 is reserved for Laser Mode ($32=1) or reversible spindles; verify spindle direction.');
        }
        const effRpm = clampRpm(spindleCmd.rpm);
        if (activeRpm !== effRpm) {
          mainLines.push(`S${effRpm} ${spindleCmd.dir === 'cw' ? 'M03' : 'M04'}`);
          activeRpm = effRpm;
        }
      }
    }

    // Build subprogram body ONCE per op if subprogram mode is active
    if (useSub && cuttingCmds.length > 0) {
      const subLines: string[] = [];
      if (subprogramMode === 'm98') {
        subLines.push(`O${String(subNum).padStart(padDigits, '0')} ${fmtComment(`SUB OP ${opIdx + 1}: ${op.name}`)}`);
      } else if (subprogramMode === 'm97') {
        subLines.push(`N${subNum} ${fmtComment(`LOCAL SUB OP ${opIdx + 1}: ${op.name}`)}`);
      } else if (subprogramMode === 'linuxcnc') {
        subLines.push(`O${subNum} sub ${fmtComment(`OP ${opIdx + 1}: ${op.name}`)}`);
      }
      emitCuttingBody(subLines, op, opSafeZ, opIdx, cuttingCmds, true);
      subLines.push(subprogramMode === 'linuxcnc' ? `O${subNum} endsub` : 'M99');
      allSubBlocks.push(subLines);
    }

    // Execute across every selected Work Offset (G54, G55, G56...)
    wcsList.forEach((wcs, wcsIdx) => {
      if (wcsList.length > 1) {
        mainLines.push(fmtComment(`VISE ${wcsIdx + 1} (${wcs})`));
      }
      mainLines.push(`G90 ${wcs}`);
      activeMotion = null;
      emitRapid(mainLines, op.datumX, op.datumY, undefined, 'G90');

      if (wcsIdx === 0 && needsHeightOffset && toolCmd && !isGrbl) {
        if (isSiemens) {
          mainLines.push('D1');
          emitRapid(mainLines, undefined, undefined, opSafeZ, 'G90');
        } else if (isHeidenhain) {
          emitRapid(mainLines, undefined, undefined, opSafeZ, 'G90');
        } else {
          mainLines.push(`G43 H${toolCmd.hOffset} Z${fmt(opSafeZ)}`);
          pos.z = opSafeZ;
          updateBounds(pos.x, pos.y, pos.z);
        }
      } else {
        emitRapid(mainLines, undefined, undefined, opSafeZ, 'G90');
      }

      if (wcsIdx === 0 && coolantCmd && machine.supportsCoolant !== false) {
        if (isGrbl && coolantCmd.mode === 'mist') {
          pushWarning('GRBL 1.1 disables M07 mist coolant by default (throws Error 20 unless ENABLE_M7 is compiled); skipped.');
        } else {
          mainLines.push(coolantCmd.mode === 'flood' ? 'M08' : coolantCmd.mode === 'mist' ? 'M07' : 'M09');
        }
      }

      if (useSub) {
        if (subprogramMode === 'm98') mainLines.push(`M98 P${subNum}`);
        else if (subprogramMode === 'm97') mainLines.push(`M97 P${subNum}`);
        else if (subprogramMode === 'linuxcnc') mainLines.push(`O${subNum} call`);
      } else {
        emitCuttingBody(mainLines, op, opSafeZ, opIdx, cuttingCmds, false);
      }

      if (wcsList.length > 1) {
        emitRapid(mainLines, undefined, undefined, opSafeZ, 'G90');
      }
    });
  });

  if (options.toolLibrary && options.toolLibrary.length > 0) {
    minCutZByTool.forEach((minZ, toolNum) => {
      const tool = options.toolLibrary!.find(
        (t) => !t.category.startsWith('lathe-') && t.toolNumber === toolNum
      );
      if (tool?.fluteLength && tool.fluteLength > 0 && Math.abs(minZ) > tool.fluteLength + 1e-4) {
        pushWarning(
          `TOOL LOC WARNING (T${toolNum} ${tool.name}): Cut depth ${fmt(Math.abs(minZ))} ${units} exceeds Flute Length ${fmt(tool.fluteLength)} ${units} — check shank/holder clearance.`
        );
      }
    });
  }

  // --- WORK AREA ENVELOPE CHECK ---
  if (machine.workAreaMm && Number.isFinite(bounds.minX) && Number.isFinite(bounds.maxX)) {
    const toMm = units === 'inch' ? 25.4 : 1;
    const spanX = (bounds.maxX - bounds.minX) * toMm;
    const spanY = (bounds.maxY - bounds.minY) * toMm;
    const spanZ = (bounds.maxZ - bounds.minZ) * toMm;
    const { x: maxX, y: maxY, z: maxZ } = machine.workAreaMm;
    if (spanX > maxX || spanY > maxY || spanZ > maxZ) {
      pushWarning(
        `TRAVEL LIMIT WARNING: Toolpath span (${spanX.toFixed(1)}×${spanY.toFixed(1)}×${spanZ.toFixed(1)} mm) exceeds ${machine.name} work area (${maxX}×${maxY}×${maxZ} mm).`
      );
    }
  }

  // --- PROGRAM FOOTER ---
  mainLines.push('');
  if (machine.supportsCoolant !== false) mainLines.push('M09');
  mainLines.push('M05');
  mainLines.push(...machine.endRetractLine.split('\n'));
  mainLines.push('M30');

  let combined: string[] = [];
  if (subprogramMode === 'linuxcnc' && allSubBlocks.length > 0) {
    for (const sb of allSubBlocks) combined.push(...sb, '');
    combined.push(...mainLines);
  } else if (useSub && allSubBlocks.length > 0) {
    combined.push(...mainLines);
    for (const sb of allSubBlocks) combined.push('', ...sb);
  } else {
    combined = mainLines;
  }

  if (machine.usePercentWrapper) combined.push('%');

  if (options.includeLineNumbers) {
    let n = 10;
    combined = combined.map((line) => {
      if (!line || line.startsWith('%') || line.startsWith('O') || line.startsWith('N')) return line;
      const out = `N${n} ${line}`;
      n += 10;
      return out;
    });
  }

  return { gcode: combined.join('\n'), bounds, estimatedSeconds: Math.ceil(estSeconds), warnings };
}