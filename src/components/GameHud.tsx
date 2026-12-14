import React from 'react';
import { Crosshair, Eye, Heart, Layers, Pause, Plane, Shield, Skull, Volume2, VolumeX, Wind, Zap } from 'lucide-react';
import { SCOPE_ORDER, SCOPES } from '../game/constants';
import { HudSnapshot, ScopeId } from '../game/types';
import { Minimap } from './Minimap';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onSkipWarmup: () => void;
  onJumpFromPlane: () => void;
  onDeployGlooWall: () => void;
  onSelectScope: (scope: ScopeId) => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  onToggleMute,
  onPause,
  onSkipWarmup,
  onJumpFromPlane,
  onDeployGlooWall,
  onSelectScope,
}) => {
  const activeWeapon = hud.weapons[hud.activeSlot];
  const hpStateLabel = hud.hp > 60 ? 'STABLE' : hud.hp > 30 ? 'WOUNDED' : 'CRITICAL';
  const reticleGap = hud.isAds ? 5 : hud.isSprinting ? 14 : 9;
  const activeScopeSpec = SCOPES[hud.activeScope] || SCOPES['2x'];
  const isScopedAds = Boolean(activeWeapon?.id) && hud.isAds && hud.matchPhase === 'COMBAT';
  const hideReticle = hud.matchPhase === 'PLANE' || hud.matchPhase === 'PARACHUTE';

  const scopeTunnelBg =
    hud.activeScope === '8x'
      ? 'radial-gradient(circle at center, transparent 21%, rgba(5,8,13,0.92) 25%, rgba(3,5,9,0.98) 100%)'
      : hud.activeScope === '6x'
        ? 'radial-gradient(circle at center, transparent 25%, rgba(5,8,13,0.86) 30%, rgba(3,5,9,0.97) 100%)'
        : hud.activeScope === '4x'
          ? 'radial-gradient(circle at center, transparent 30%, rgba(5,8,13,0.72) 38%, rgba(3,5,9,0.92) 100%)'
          : 'radial-gradient(circle at center, transparent 38%, rgba(5,8,13,0.42) 56%, rgba(3,5,9,0.78) 100%)';

  const scopeSizeClass =
    hud.activeScope === '8x'
      ? 'w-[48vh] h-[48vh]'
      : hud.activeScope === '6x'
        ? 'w-[44vh] h-[44vh]'
        : hud.activeScope === '4x'
          ? 'w-[40vh] h-[40vh]'
          : 'w-[34vh] h-[34vh]';

  return (
    <div className="fixed inset-0 pointer-events-none z-10 p-4 md:p-5 flex flex-col justify-between">
      {/* Universal 2X / 4X / 6X / 8X Tactical Scope Optic Overlay */}
      {isScopedAds && activeWeapon && (
        <div
          className="fixed inset-0 pointer-events-none flex items-center justify-center"
          style={{ background: scopeTunnelBg }}
        >
          <div
            className={`${scopeSizeClass} rounded-full border-2 relative flex items-center justify-center`}
            style={{ borderColor: `${activeScopeSpec.color}b8` }}
          >
            {/* Top Optic Badge */}
            <div
              className="absolute -top-7 px-2.5 py-0.5 rounded bg-[#0e131a]/95 border text-[10px] font-mono font-bold tracking-widest uppercase"
              style={{
                borderColor: `${activeScopeSpec.color}88`,
                color: activeScopeSpec.color,
              }}
            >
              {activeScopeSpec.label} OPTIC · {activeWeapon.shortName}
            </div>

            {/* Precision SVG Reticle Markings per Scope Tier */}
            <svg className="w-full h-full" viewBox="0 0 200 200">
              {hud.activeScope === '2x' && (
                <g stroke={activeScopeSpec.color} strokeOpacity="0.8" fill="none">
                  <circle cx="100" cy="100" r="34" strokeWidth="1.2" strokeDasharray="6 4" />
                  <line x1="18" y1="100" x2="62" y2="100" strokeWidth="1.4" />
                  <line x1="138" y1="100" x2="182" y2="100" strokeWidth="1.4" />
                  <line x1="100" y1="18" x2="100" y2="62" strokeWidth="1.4" />
                  <line x1="100" y1="138" x2="100" y2="182" strokeWidth="1.4" />
                </g>
              )}
              {hud.activeScope === '4x' && (
                <g stroke={activeScopeSpec.color} strokeOpacity="0.85" fill="none">
                  <line x1="6" y1="100" x2="78" y2="100" strokeWidth="1.3" />
                  <line x1="122" y1="100" x2="194" y2="100" strokeWidth="1.3" />
                  <line x1="100" y1="6" x2="100" y2="78" strokeWidth="1.3" />
                  <line x1="100" y1="120" x2="100" y2="194" strokeWidth="1.3" />
                  <polyline points="92,108 100,100 108,108" strokeWidth="1.6" />
                  <line x1="92" y1="122" x2="108" y2="122" strokeWidth="1.1" />
                  <line x1="94" y1="138" x2="106" y2="138" strokeWidth="1.1" />
                </g>
              )}
              {hud.activeScope === '6x' && (
                <g stroke={activeScopeSpec.color} strokeOpacity="0.82" fill="none">
                  <line x1="4" y1="100" x2="196" y2="100" strokeWidth="0.9" />
                  <line x1="100" y1="4" x2="100" y2="196" strokeWidth="0.9" />
                  {[36, 56, 76, 124, 144, 164].map((p) => (
                    <g key={p}>
                      <line x1={p} y1="96" x2={p} y2="104" strokeWidth="1.2" />
                      <line x1="96" y1={p} x2="104" y2={p} strokeWidth="1.2" />
                    </g>
                  ))}
                  <circle cx="100" cy="100" r="22" strokeWidth="1" strokeOpacity="0.55" />
                </g>
              )}
              {hud.activeScope === '8x' && (
                <g stroke={activeScopeSpec.color} strokeOpacity="0.88" fill="none">
                  <line x1="4" y1="100" x2="196" y2="100" strokeWidth="0.85" />
                  <line x1="100" y1="4" x2="100" y2="196" strokeWidth="0.85" />
                  <line x1="4" y1="100" x2="48" y2="100" strokeWidth="2.4" />
                  <line x1="152" y1="100" x2="196" y2="100" strokeWidth="2.4" />
                  <line x1="100" y1="152" x2="100" y2="196" strokeWidth="2.4" />
                  {[62, 74, 86, 114, 126, 138].map((p) => (
                    <g key={p}>
                      <line x1={p} y1="97" x2={p} y2="103" strokeWidth="1.1" />
                      <line x1="97" y1={p} x2="103" y2={p} strokeWidth="1.1" />
                    </g>
                  ))}
                </g>
              )}
            </svg>

            {/* Bottom Live Rangefinder Readout */}
            <div
              className="absolute -bottom-7 px-2.5 py-0.5 rounded bg-[#0e131a]/95 border border-slate-700/80 text-[10px] font-mono tabular-nums text-slate-200"
            >
              RANGE {hud.aimTargetDist !== null ? `${hud.aimTargetDist}m` : '---'}
            </div>
          </div>
        </div>
      )}
      {/* Screen-space damage vignette */}
      {hud.damageFlash > 0.01 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at center, transparent 42%, rgba(220,38,38,${
              hud.damageFlash * 0.55
            }) 100%)`,
          }}
        />
      )}

      {/* Centered Free Fire-Style 3D Over-the-Shoulder Reticle */}
      {!hideReticle && (
      <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
        <div className="relative w-20 h-20 flex items-center justify-center">
          {/* Headshot Callout */}
          {hud.hitmarkerHeadshot && (
            <div className="absolute -top-7 px-2 py-0.5 rounded bg-red-600/95 text-amber-200 font-display text-xs font-extrabold tracking-widest uppercase shadow">
              HEADSHOT
            </div>
          )}

          {/* Reload progress ring */}
          {hud.isReloading && (
            <svg className="absolute inset-0 w-20 h-20 -rotate-90" viewBox="0 0 64 64">
              <circle
                cx="32"
                cy="32"
                r="20"
                fill="none"
                stroke="rgba(245,158,11,0.9)"
                strokeWidth="2.5"
                strokeDasharray={125.6}
                strokeDashoffset={125.6 * (1 - hud.reloadProgress)}
              />
            </svg>
          )}

          {/* Red target-lock brackets when enemy is inside Free Fire aim cone */}
          {hud.aimLocked && (
            <svg className="absolute w-11 h-11" viewBox="0 0 44 44">
              <g stroke="#ef4444" strokeWidth="1.8" fill="none" strokeLinecap="square">
                <polyline points="11,6 6,6 6,11" />
                <polyline points="33,6 38,6 38,11" />
                <polyline points="6,33 6,38 11,38" />
                <polyline points="38,33 38,38 33,38" />
              </g>
            </svg>
          )}

          {/* Crosshair ticks (RED when locked onto target, crisp white otherwise) */}
          <span
            className={`absolute h-0.5 w-2.5 transition-colors duration-75 ${
              hud.aimLocked ? 'bg-red-500' : 'bg-white/90'
            }`}
            style={{ transform: `translateX(${-reticleGap - 6}px)` }}
          />
          <span
            className={`absolute h-0.5 w-2.5 transition-colors duration-75 ${
              hud.aimLocked ? 'bg-red-500' : 'bg-white/90'
            }`}
            style={{ transform: `translateX(${reticleGap + 6}px)` }}
          />
          <span
            className={`absolute w-0.5 h-2.5 transition-colors duration-75 ${
              hud.aimLocked ? 'bg-red-500' : 'bg-white/90'
            }`}
            style={{ transform: `translateY(${-reticleGap - 6}px)` }}
          />
          <span
            className={`absolute w-0.5 h-2.5 transition-colors duration-75 ${
              hud.aimLocked ? 'bg-red-500' : 'bg-white/90'
            }`}
            style={{ transform: `translateY(${reticleGap + 6}px)` }}
          />
          <span
            className={`w-1.5 h-1.5 rounded-full transition-colors duration-75 ${
              hud.aimLocked ? 'bg-red-500' : 'bg-amber-400'
            }`}
          />

          {/* Target range readout when locked */}
          {hud.aimLocked && hud.aimTargetDist !== null && (
            <span className="absolute -bottom-5 text-[10px] font-mono font-bold tabular-nums text-red-400">
              {hud.aimTargetDist}m
            </span>
          )}

          {/* Hitmarker X */}
          {hud.hitmarkerActive && (
            <svg className="absolute w-8 h-8" viewBox="0 0 32 32">
              <g
                stroke={hud.hitmarkerHeadshot || hud.hitmarkerKill ? '#ef4444' : '#fde047'}
                strokeWidth={hud.hitmarkerHeadshot ? '2.6' : '2.2'}
                strokeLinecap="round"
              >
                <line x1="6" y1="6" x2="12" y2="12" />
                <line x1="26" y1="6" x2="20" y2="12" />
                <line x1="6" y1="26" x2="12" y2="20" />
                <line x1="26" y1="26" x2="20" y2="20" />
              </g>
            </svg>
          )}
        </div>
      </div>
      )}

      {/* Top Row: Minimap (left) · Announcements (center) · Alive & Kill Feed (right) */}
      <div className="relative flex items-start justify-between gap-4">
        {/* Top-Left: Minimap + Zone Clock + Squad Vitals */}
        <div className="flex flex-col gap-1.5">
          <Minimap data={hud.minimap} />
          <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-200 bg-[#0e131a]/92 border border-slate-700/75 px-2.5 py-1 rounded">
            <span className={hud.inStorm ? 'text-amber-400 font-bold' : 'text-slate-400'}>
              {hud.inStorm ? 'IN STORM' : `ZONE ${hud.stormPhase}`}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span>
              {hud.stormState === 'SHRINKING' ? `Closing ${hud.stormTimer}s` : `Next ${hud.stormTimer}s`}
            </span>
          </div>

          {hud.squadMembers.length > 1 && (
            <div className="w-[144px] bg-[#0e131a]/92 border border-slate-700/80 rounded-md p-2 flex flex-col gap-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-semibold">
                Squad ({hud.squadMembers.filter((m) => m.alive).length}/{hud.squadMembers.length})
              </div>
              {hud.squadMembers.map((m) => (
                <div key={m.id} className={`flex flex-col gap-0.5 ${m.alive ? '' : 'opacity-45'}`}>
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className={`truncate max-w-[92px] ${m.isLocal ? 'text-amber-300 font-bold' : 'text-slate-200'}`}>
                      {m.name}
                    </span>
                    <span className="tabular-nums text-slate-400">
                      {m.alive ? `${m.hp}` : 'ELIM'}
                    </span>
                  </div>
                  <div className="h-1 bg-slate-800 rounded-sm overflow-hidden">
                    <div
                      className={`h-full ${m.isLocal ? 'bg-amber-400' : 'bg-emerald-400'}`}
                      style={{ width: `${m.alive ? Math.max(0, Math.round((m.hp / m.maxHp) * 100)) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top-Center: Warmup / Plane / Parachute Status, Announcements & Aim Lock Prompt */}
        <div className="flex flex-col items-center gap-2 pt-1 max-w-lg text-center">
          {hud.matchPhase === 'WARMUP' && (
            <div className="pointer-events-auto flex items-center gap-3 px-4 py-2 bg-[#0e131a]/95 border border-amber-400/60 rounded-lg shadow-lg">
              <div className="text-left">
                <div className="text-[10px] font-mono uppercase tracking-widest text-amber-400">
                  Warmup Staging Lobby · 35 Players
                </div>
                <div className="font-display text-lg font-bold text-white tracking-wide tabular-nums">
                  Flight Launches in {hud.phaseTimer}s
                </div>
              </div>
              <button
                type="button"
                onClick={onSkipWarmup}
                className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer transition-colors"
              >
                Launch Now [Enter]
              </button>
            </div>
          )}

          {hud.matchPhase === 'PLANE' && (
            <div className="flex items-center gap-2.5 px-4 py-2 bg-[#0e131a]/95 border border-sky-400/60 rounded-lg shadow-lg">
              <Plane className="w-4 h-4 text-sky-400" />
              <span className="font-display text-base font-bold text-white tracking-wider uppercase">
                Military Transport · {hud.playersInPlane} On Board
              </span>
            </div>
          )}

          {hud.matchPhase === 'PARACHUTE' && (
            <div className="flex items-center gap-3 px-4 py-1.5 bg-[#0e131a]/95 border border-emerald-400/60 rounded-lg shadow-lg text-xs font-mono">
              <Wind className="w-4 h-4 text-emerald-400" />
              <span className="text-emerald-300 font-bold uppercase">
                {hud.parachuteDeployed ? 'Parachute Open' : 'Freefall'}
              </span>
              <span className="text-slate-600">|</span>
              <span className="text-white font-bold tabular-nums">ALT {hud.altitudeMeters}m</span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-300">WASD Steer</span>
            </div>
          )}

          {hud.announcement && hud.matchPhase !== 'WARMUP' && (
            <div className="px-4 py-1.5 bg-[#0e131a]/94 border border-amber-500/50 rounded text-amber-400 font-display text-xl tracking-wider uppercase font-bold shadow-lg">
              {hud.announcement}
            </div>
          )}
          {hud.inStorm && hud.matchPhase === 'COMBAT' && (
            <div className="px-3 py-1 bg-red-950/95 border border-red-500/70 rounded text-red-200 text-xs font-semibold tracking-wide uppercase">
              Outside Safe Zone — Move Inside Ring
            </div>
          )}
          {!hud.pointerLocked && hud.matchPhase === 'COMBAT' && (
            <div className="px-3 py-1 bg-[#0e131a]/90 border border-slate-700/80 rounded text-xs text-slate-300 font-mono">
              Click arena to aim · Right-Click Scope/ADS · B Cycle Scope (2X–8X) · V Gloo Wall
            </div>
          )}
        </div>

        {/* Top-Right: Alive Counter, Controls, Kill Feed */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-3 bg-[#0e131a]/92 border border-slate-700/80 px-3.5 py-2 rounded text-sm font-mono tabular-nums">
              <div className="flex items-center gap-1.5 text-slate-100">
                <Crosshair className="w-4 h-4 text-amber-400" />
                <span>
                  {hud.aliveCount}/{hud.totalCombatants}
                </span>
                <span className="text-xs text-slate-400 font-sans">Alive</span>
              </div>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <div className="flex items-center gap-1.5 text-slate-100">
                <Skull className="w-4 h-4 text-red-400" />
                <span>{hud.kills}</span>
                <span className="text-xs text-slate-400 font-sans">Elims</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="pointer-events-auto w-9 h-9 flex items-center justify-center rounded bg-[#0e131a]/92 border border-slate-700/80 text-slate-300 hover:text-white hover:border-slate-500 transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onPause}
              aria-label="Pause match"
              className="pointer-events-auto w-9 h-9 flex items-center justify-center rounded bg-[#0e131a]/92 border border-slate-700/80 text-slate-300 hover:text-white hover:border-slate-500 transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {hud.killFeed.length > 0 && (
            <div className="flex flex-col items-end gap-1 mt-1">
              {hud.killFeed.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center gap-1.5 text-xs bg-[#0e131a]/90 border border-slate-800 px-2.5 py-1 rounded text-slate-300"
                >
                  <span className={entry.killerIsPlayer ? 'text-amber-400 font-semibold' : 'text-slate-200'}>
                    {entry.killerName}
                  </span>
                  <span className="text-slate-500">[{entry.weaponName}]</span>
                  <span className={entry.victimIsPlayer ? 'text-red-400 font-semibold' : 'text-slate-300'}>
                    {entry.victimName}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Center Interact / Plane Jump / Parachute / Action Progress Prompt */}
      <div className="relative flex flex-col items-center gap-2 mb-2">
        {hud.matchPhase === 'PLANE' && (
          <button
            type="button"
            onClick={onJumpFromPlane}
            className="pointer-events-auto px-6 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-base font-extrabold tracking-widest uppercase shadow-xl cursor-pointer transition-colors"
          >
            Jump From Plane [SPACE]
          </button>
        )}
        {hud.canOpenParachute && (
          <div className="px-4 py-1.5 bg-[#0e131a]/95 border border-emerald-400/75 rounded text-xs font-bold text-emerald-300 tracking-wider uppercase">
            Press SPACE · Open Parachute (Auto at 38m)
          </div>
        )}
        {hud.isHealing && (
          <div className="w-52 bg-[#0e131a]/94 border border-emerald-500/60 rounded px-3 py-1.5">
            <div className="flex justify-between text-xs text-emerald-300 font-mono mb-1">
              <span>APPLYING MEDKIT</span>
              <span className="tabular-nums">{Math.round(hud.healProgress * 100)}%</span>
            </div>
            <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-[width] duration-75"
                style={{ width: `${Math.round(hud.healProgress * 100)}%` }}
              />
            </div>
          </div>
        )}
        {hud.interactPrompt && (
          <div className="px-3.5 py-1.5 bg-[#0e131a]/95 border border-amber-400/70 rounded text-xs font-semibold text-amber-300 tracking-wide">
            {hud.interactPrompt}
          </div>
        )}
      </div>

      {/* Bottom Row: Vitals & Utility (left) · Weapons & Ammo (right) */}
      <div className="relative flex items-end justify-between gap-4">
        <div className="bg-[#0e131a]/92 border border-slate-700/80 rounded-md p-3 w-[284px] flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-sky-400 shrink-0" />
            <div className="flex-1 h-2 bg-slate-800 rounded-sm overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-[width] duration-100"
                style={{ width: `${Math.round((hud.armor / hud.maxArmor) * 100)}%` }}
              />
            </div>
            <span className="w-10 text-right text-xs font-mono tabular-nums text-sky-300">{hud.armor}</span>
          </div>

          <div className="flex items-center gap-2">
            <Heart className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="flex-1 h-3 bg-slate-800 rounded-sm overflow-hidden">
              <div
                className={`h-full transition-[width] duration-100 ${
                  hud.hp > 55 ? 'bg-emerald-400' : hud.hp > 28 ? 'bg-amber-400' : 'bg-red-500'
                }`}
                style={{ width: `${Math.max(0, Math.round((hud.hp / hud.maxHp) * 100))}%` }}
              />
            </div>
            <span className="w-10 text-right text-xs font-mono tabular-nums text-slate-100 font-bold">
              {hud.hp}
            </span>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-slate-800 text-xs text-slate-300 font-mono tabular-nums">
            <span className="text-[11px] text-slate-400">
              HP {hud.hp}/{hud.maxHp} · {hpStateLabel}
            </span>
            <div className="flex items-center gap-2">
              <span className={hud.medkits > 0 ? 'text-emerald-300' : 'text-slate-600'}>Q Med ×{hud.medkits}</span>
              <span className={hud.grenades > 0 ? 'text-orange-300' : 'text-slate-600'}>G Frag ×{hud.grenades}</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
            <button
              type="button"
              onClick={onDeployGlooWall}
              disabled={hud.glooWalls <= 0 || hud.matchPhase === 'PLANE' || hud.matchPhase === 'PARACHUTE'}
              className={`pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-mono transition-colors cursor-pointer ${
                hud.glooWalls > 0
                  ? 'bg-cyan-950/70 border-cyan-400/70 text-cyan-200 hover:bg-cyan-900/80'
                  : 'bg-slate-900/70 border-slate-800 text-slate-600 cursor-not-allowed'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              <span>V Gloo Wall ×{hud.glooWalls}</span>
            </button>

            <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400 flex-1">
              <Zap className={`w-3.5 h-3.5 shrink-0 ${hud.dashReadyRatio >= 1 ? 'text-amber-400' : 'text-slate-500'}`} />
              <span className="shrink-0">F</span>
              <div className="flex-1 h-1.5 bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className={`h-full ${hud.dashReadyRatio >= 1 ? 'bg-amber-400' : 'bg-slate-500'}`}
                  style={{ width: `${Math.round(hud.dashReadyRatio * 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          {activeWeapon && activeWeapon.id && (
            <>
              <div className="bg-[#0e131a]/92 border border-slate-700/80 rounded-md px-3.5 py-2 flex items-baseline gap-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {hud.isReloading ? 'Reloading...' : activeWeapon.name}
                </span>
                <div className="font-mono tabular-nums">
                  <span className={`text-2xl font-bold ${activeWeapon.ammoInMag === 0 ? 'text-red-400' : 'text-white'}`}>
                    {activeWeapon.ammoInMag}
                  </span>
                  <span className="text-sm text-slate-500 ml-1">/ {activeWeapon.reserveAmmo}</span>
                </div>
              </div>

              {/* Universal 2X / 4X / 6X / 8X Scope Selector Bar */}
              <div className="pointer-events-auto flex items-center gap-1 bg-[#0e131a]/92 border border-slate-700/80 rounded-md p-1">
                <span className="flex items-center gap-1 px-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  <Eye className="w-3 h-3 text-slate-400" />
                  [B]
                </span>
                {SCOPE_ORDER.map((scopeId) => {
                  const spec = SCOPES[scopeId];
                  const selected = hud.activeScope === scopeId;
                  return (
                    <button
                      key={scopeId}
                      type="button"
                      onClick={() => onSelectScope(scopeId)}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold transition-colors cursor-pointer border ${
                        selected
                          ? 'text-slate-950'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-600'
                      }`}
                      style={
                        selected
                          ? { backgroundColor: spec.color, borderColor: spec.color }
                          : undefined
                      }
                    >
                      {spec.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="flex items-center gap-1.5">
            {hud.weapons.map((slot) => {
              const isActive = slot.slot === hud.activeSlot;
              const slotScope = SCOPES[slot.scope] || SCOPES['2x'];
              return (
                <div
                  key={slot.slot}
                  className={`w-26 px-2.5 py-1.5 rounded border text-xs transition-colors ${
                    isActive
                      ? 'bg-[#17202b]/95 border-amber-400 text-white'
                      : 'bg-[#0e131a]/90 border-slate-800 text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[10px] mb-0.5">
                    <span className={isActive ? 'text-amber-400 font-bold' : 'text-slate-500'}>{slot.slot + 1}</span>
                    {slot.id && (
                      <span className="tabular-nums text-slate-300">
                        {slot.ammoInMag}/{slot.reserveAmmo}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold truncate text-[11px]">{slot.shortName}</span>
                    {slot.id && (
                      <span
                        className="text-[9px] font-mono font-bold px-1 rounded bg-slate-900/90 border border-slate-700/80 shrink-0"
                        style={{ color: slotScope.color }}
                      >
                        {slotScope.label}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
