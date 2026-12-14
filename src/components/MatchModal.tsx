import React from 'react';
import { getRankTier } from '../game/rank';
import { MatchSummary } from '../game/types';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({ onResume, onRestart, onMainMenu }) => {
  return (
    <div className="fixed inset-0 z-30 bg-[#0b0e12]/80 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#121720] border border-slate-700/80 rounded-lg p-6 shadow-2xl">
        <h2 className="font-display text-3xl font-bold tracking-wide text-white uppercase mb-1">Match Paused</h2>
        <p className="text-sm text-slate-400 mb-6">Tactical controls are locked while paused.</p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded transition-colors cursor-pointer"
          >
            Resume Match
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold rounded transition-colors cursor-pointer"
          >
            Restart Match
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="w-full py-2.5 px-4 bg-transparent border border-slate-700 hover:border-slate-500 text-slate-300 font-semibold rounded transition-colors cursor-pointer"
          >
            Return to Lobby
          </button>
        </div>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  summary: MatchSummary;
  onPlayAgain: () => void;
  onMainMenu: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({ summary, onPlayAgain, onMainMenu }) => {
  const rank = getRankTier(summary.newVr);
  const mins = Math.floor(summary.survivalSeconds / 60);
  const secs = summary.survivalSeconds % 60;
  const timeStr = `${mins}:${secs.toString().padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-30 bg-[#0b0e12]/85 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#121720] border border-slate-700/80 rounded-lg p-7 shadow-2xl">
        <div className="flex items-baseline justify-between mb-1">
          <span
            className={`text-xs font-mono font-bold uppercase tracking-wider ${
              summary.won ? 'text-amber-400' : 'text-red-400'
            }`}
          >
            {summary.won ? 'Victory Royale' : `Eliminated · #${summary.placement} of ${summary.totalCombatants}`}
          </span>
          <span className="text-xs font-mono text-slate-400">{summary.difficulty}</span>
        </div>

        <h2 className="font-display text-4xl font-extrabold tracking-wide text-white uppercase mb-2">
          {summary.won ? 'Arena Champion' : 'Match Complete'}
        </h2>
        <p className="text-sm text-slate-400 mb-6">
          {summary.won
            ? 'Last operator standing. Pure skill, positioning, and precision.'
            : summary.eliminatedBy
              ? `Taken down by ${summary.eliminatedBy}. Review your telemetry and drop again.`
              : 'Outlasted the field until the final engagement.'}
        </p>

        {/* Match Stats Grid */}
        <div className="grid grid-cols-4 gap-3 py-4 border-y border-slate-800 mb-6">
          <div>
            <div className="text-xs text-slate-400 mb-1">Placement</div>
            <div className="font-mono text-xl font-bold tabular-nums text-white">#{summary.placement}</div>
          </div>
          <div>
            <div className="text-xs text-slate-400 mb-1">Elims</div>
            <div className="font-mono text-xl font-bold tabular-nums text-amber-400">{summary.kills}</div>
          </div>
          <div>
            <div className="text-xs text-slate-400 mb-1">Damage</div>
            <div className="font-mono text-xl font-bold tabular-nums text-white">{summary.damageDealt}</div>
          </div>
          <div>
            <div className="text-xs text-slate-400 mb-1">Survived</div>
            <div className="font-mono text-xl font-bold tabular-nums text-slate-200">{timeStr}</div>
          </div>
        </div>

        {/* Skill Rank Progression */}
        <div className="bg-[#0d1118] border border-slate-800 rounded-md p-4 mb-6">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className={`font-display text-xl font-bold uppercase tracking-wide ${rank.current.color}`}>
                {rank.current.name}
              </span>
              <span className="font-mono text-sm tabular-nums text-slate-300">
                {summary.newVr.toLocaleString()} VR
              </span>
            </div>
            <span
              className={`font-mono text-sm font-bold tabular-nums ${
                summary.vrDelta >= 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {summary.vrDelta >= 0 ? `+${summary.vrDelta}` : summary.vrDelta} VR
            </span>
          </div>

          <div className="h-2 bg-slate-800 rounded-sm overflow-hidden mb-1.5">
            <div
              className="h-full bg-amber-400 transition-[width] duration-300"
              style={{ width: `${Math.round(rank.progress * 100)}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] font-mono text-slate-400 tabular-nums">
            <span>Accuracy {summary.accuracy}%</span>
            <span>
              {rank.next ? `${rank.next.minVr - summary.newVr} VR to ${rank.next.name}` : 'Max Rank Achieved'}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex-1 py-3 px-5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xl font-bold tracking-wider uppercase rounded transition-colors cursor-pointer"
          >
            Play Again
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="py-3 px-5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
};
