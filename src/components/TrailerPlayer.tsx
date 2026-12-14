import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw, Swords, Volume2, VolumeX } from 'lucide-react';
import { TRAILER_LOOT_ITEMS } from '../game/trailerAssets';
import { TRAILER_DURATION, TrailerStateSnapshot, VoraxTrailerEngine } from '../game/trailer3d';
import { trailerSound } from '../game/trailerAudio';

interface TrailerPlayerProps {
  onPlayLiveGame: () => void;
}

const SCENE_MARKERS = [
  { num: 1, label: 'Lobby', time: 0 },
  { num: 2, label: 'Airplane', time: 5 },
  { num: 3, label: 'Parachute', time: 10 },
  { num: 4, label: 'Loot', time: 14 },
  { num: 5, label: 'Battle', time: 20 },
  { num: 6, label: 'Victory', time: 28 },
];

export const TrailerPlayer: React.FC<TrailerPlayerProps> = ({ onPlayLiveGame }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<VoraxTrailerEngine | null>(null);

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(() => trailerSound.isMuted());
  const [state, setState] = useState<TrailerStateSnapshot>({
    time: 0,
    duration: TRAILER_DURATION,
    playing: true,
    sceneNumber: 1,
    sceneTitle: 'Futuristic Lobby',
    startPressed: false,
    collectedLootCount: 0,
    finished: false,
  });

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new VoraxTrailerEngine(el, (snap) => setState(snap));
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleTogglePlay = () => {
    engineRef.current?.setPlaying(!state.playing);
  };

  const handleSeek = (sec: number) => {
    engineRef.current?.seekTo(sec);
  };

  const handleReplay = () => {
    engineRef.current?.replay();
  };

  const handleToggleMute = () => {
    setMuted(trailerSound.toggleMute());
  };

  const handleEnterGame = () => {
    trailerSound.unlock();
    onPlayLiveGame();
  };

  const formatTime = (s: number) => `00:${Math.floor(s).toString().padStart(2, '0')}`;
  const recentLoot =
    state.sceneNumber === 4 && state.collectedLootCount > 0
      ? TRAILER_LOOT_ITEMS.slice(Math.max(0, state.collectedLootCount - 4), state.collectedLootCount)
      : [];

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b1018] text-slate-100">
      {/* Isolated 3D WebGL Trailer Viewport */}
      <div
        ref={mountRef}
        onClick={() => trailerSound.unlock()}
        className="absolute inset-0"
      />

      {/* Subtle top & bottom cinema letterbox bars */}
      <div className="fixed top-0 inset-x-0 h-10 bg-gradient-to-b from-black/75 to-transparent pointer-events-none z-10" />
      <div className="fixed bottom-0 inset-x-0 h-20 bg-gradient-to-t from-black/80 to-transparent pointer-events-none z-10" />

      {/* Top Overlay Header (Minimal & Unobtrusive) */}
      <div className="fixed top-0 inset-x-0 z-20 px-6 py-4 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
          <span className="font-display text-lg font-extrabold tracking-wider text-white">VORAX ARENA</span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="text-amber-400 font-semibold">
            Scene {state.sceneNumber} · {state.sceneTitle}
          </span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="text-slate-300">
            {formatTime(state.time)} / {formatTime(state.duration)}
          </span>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute trailer audio' : 'Mute trailer audio'}
            className="w-9 h-9 flex items-center justify-center rounded bg-[#0d121a]/90 border border-slate-700/80 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleEnterGame}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs rounded flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Swords className="w-3.5 h-3.5" />
            <span>Play Live Match</span>
          </button>
        </div>
      </div>

      {/* Scene 1 Futuristic Lobby START Button Cue */}
      {state.sceneNumber === 1 && (
        <div className="fixed right-8 bottom-28 z-20 pointer-events-none">
          <div
            className={`px-7 py-3 rounded border font-display text-2xl font-extrabold tracking-widest uppercase transition-all duration-200 ${
              state.startPressed
                ? 'bg-amber-400 border-amber-200 text-slate-950 scale-95 shadow-lg shadow-amber-500/40'
                : 'bg-[#111824]/92 border-amber-500/60 text-amber-400'
            }`}
          >
            {state.startPressed ? 'MATCH STARTING...' : 'START'}
          </div>
        </div>
      )}

      {/* Scene 4 Loot Sweep Feed (15 items) */}
      {state.sceneNumber === 4 && (
        <div className="fixed left-6 bottom-28 z-20 pointer-events-none flex flex-col gap-1.5 max-w-xs">
          <div className="text-xs font-mono text-amber-400 font-bold tracking-wide">
            LOADOUT EQUIPPED ({state.collectedLootCount}/{TRAILER_LOOT_ITEMS.length})
          </div>
          {recentLoot.map((item) => (
            <div
              key={item.key}
              className="px-3 py-1.5 bg-[#0d121a]/92 border border-slate-700/80 rounded flex items-center justify-between gap-4 text-xs"
            >
              <span className="font-semibold text-white">{item.label}</span>
              <span className="font-mono text-[11px] text-slate-400">{item.category}</span>
            </div>
          ))}
        </div>
      )}

      {/* Scene 6 Victory Logo End-Card (28-30s) */}
      {state.sceneNumber === 6 && (
        <div className="fixed inset-x-0 top-20 z-20 flex flex-col items-center text-center px-6 pointer-events-none">
          <svg viewBox="0 0 420 112" className="w-full max-w-[360px] h-auto mb-3" role="img" aria-label="VORAX Arena">
            <polygon points="8,18 32,18 48,66 64,18 88,18 58,94 38,94" fill="#f59e0b" />
            <polygon points="48,48 56,18 40,18" fill="#0b1018" />
            <text
              x="108"
              y="72"
              fill="#f8fafc"
              fontFamily="'Barlow Condensed', sans-serif"
              fontWeight="800"
              fontSize="68"
              letterSpacing="4"
            >
              VORAX
            </text>
            <text
              x="111"
              y="99"
              fill="#f59e0b"
              fontFamily="'Barlow Condensed', sans-serif"
              fontWeight="700"
              fontSize="24"
              letterSpacing="9"
            >
              ARENA
            </text>
          </svg>
          <p className="font-display text-xl md:text-2xl tracking-wide text-slate-100 mb-5">
            Drop. Loot. Survive. Become the Last One Standing.
          </p>
          {state.finished && (
            <div className="flex items-center gap-3 pointer-events-auto">
              <button
                type="button"
                onClick={handleReplay}
                className="px-5 py-2.5 bg-[#111824]/95 border border-slate-600 hover:border-slate-400 text-slate-100 text-sm font-semibold rounded flex items-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Replay Trailer</span>
              </button>
              <button
                type="button"
                onClick={handleEnterGame}
                className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold rounded flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                <span>Play Live Match</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Unified Bottom Cinema Control Dock */}
      <div
        className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(920px,94vw)] transition-transform duration-200 ${
          dockCollapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
        }`}
      >
        <div className="flex justify-center mb-1">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="px-3 py-0.5 bg-[#0d121a]/92 border border-slate-700/80 rounded-t text-[11px] font-mono text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{dockCollapsed ? 'Show Timeline' : 'Hide Timeline'}</span>
          </button>
        </div>

        <div className="bg-[#0d121a]/94 border border-slate-700/80 rounded-md p-3 flex flex-col gap-2.5 shadow-2xl">
          {/* Scrub Progress Bar */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={state.playing ? 'Pause trailer' : 'Play trailer'}
              className="w-8 h-8 flex items-center justify-center rounded bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors shrink-0 cursor-pointer"
            >
              {state.playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleReplay}
              aria-label="Restart trailer"
              className="w-8 h-8 flex items-center justify-center rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <input
              type="range"
              min={0}
              max={TRAILER_DURATION}
              step={0.1}
              value={state.time}
              onChange={(e) => handleSeek(parseFloat(e.target.value))}
              aria-label="Trailer timeline scrubber"
              className="flex-1 accent-amber-500 cursor-pointer"
            />

            <span className="text-xs font-mono tabular-nums text-slate-300 w-24 text-right shrink-0">
              {formatTime(state.time)} / {formatTime(state.duration)}
            </span>
          </div>

          {/* 6 Scene Jump Buttons */}
          <div className="grid grid-cols-3 md:grid-cols-6 gap-1.5">
            {SCENE_MARKERS.map((sc) => {
              const active = state.sceneNumber === sc.num;
              return (
                <button
                  key={sc.num}
                  type="button"
                  onClick={() => handleSeek(sc.time)}
                  className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700/80'
                  }`}
                >
                  {sc.num}. {sc.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
