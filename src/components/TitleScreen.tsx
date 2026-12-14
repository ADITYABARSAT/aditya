import React, { useState } from 'react';
import { Check, Copy, Crown, Film, Rotate3d, ShieldCheck, Users, Volume2, VolumeX } from 'lucide-react';
import { OUTFITS } from '../game/outfits';
import { getRankTier } from '../game/rank';
import {
  CareerStats,
  Difficulty,
  FriendRecord,
  OutfitId,
  PlayerProfile,
  SquadInvite,
  SquadState,
} from '../game/types';
import { FriendsPanel } from './FriendsPanel';

interface TitleScreenProps {
  career: CareerStats;
  difficulty: Difficulty;
  onSelectDifficulty: (d: Difficulty) => void;
  selectedOutfit: OutfitId;
  onSelectOutfit: (id: OutfitId) => void;
  onStart: () => void;
  onWatchTrailer: () => void;
  muted: boolean;
  onToggleMute: () => void;
  // Friends & Squad
  localUid: string;
  profile: PlayerProfile | null;
  authLoading: boolean;
  friends: FriendRecord[];
  squad: SquadState | null;
  fillAiAllies: boolean;
  onToggleFillAiAllies: (next: boolean) => void;
  pendingInvite: SquadInvite | null;
  onAcceptSquadInvite: () => void;
  onDeclineSquadInvite: () => void;
  onJoinSquadCode: (code: string) => void;
  onLeaveSquad: () => void;
  onInviteFriendToSquad: (friendUid: string) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  toastMessage: string | null;
  onNotify: (msg: string) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  career,
  difficulty,
  onSelectDifficulty,
  selectedOutfit,
  onSelectOutfit,
  onStart,
  onWatchTrailer,
  muted,
  onToggleMute,
  localUid,
  profile,
  authLoading,
  friends,
  squad,
  fillAiAllies,
  onToggleFillAiAllies,
  pendingInvite,
  onAcceptSquadInvite,
  onDeclineSquadInvite,
  onJoinSquadCode,
  onLeaveSquad,
  onInviteFriendToSquad,
  onSignIn,
  onSignOut,
  toastMessage,
  onNotify,
}) => {
  const [rightTab, setRightTab] = useState<'FRIENDS' | 'DRESSING'>('FRIENDS');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedSquadCode, setCopiedSquadCode] = useState(false);

  const rank = getRankTier(career.vr);
  const members = squad?.members || [];
  const isLeader = !squad || squad.leaderUid === localUid;
  const incomingCount = friends.filter((f) => f.relation === 'incoming').length;
  const onlineFriendCount = friends.filter((f) => f.relation === 'friend' && f.isOnlineLive).length;

  const handleCopySquadCode = () => {
    if (!squad?.code) return;
    navigator.clipboard?.writeText(squad.code);
    setCopiedSquadCode(true);
    window.setTimeout(() => setCopiedSquadCode(false), 1500);
  };

  return (
    <div className="fixed inset-0 z-10 text-slate-100 flex flex-col justify-between overflow-hidden pointer-events-none select-none">
      {/* Subtle edge scrim keeping center 3D squad clear & rotatable */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#090d12]/78 via-transparent to-[#090d12]/78" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#090d12]/82 via-transparent to-[#090d12]/55" />

      {/* Top Lobby Header Bar */}
      <header className="relative z-10 flex items-center justify-between px-6 pt-5 md:px-10">
        <div className="flex items-center gap-4 pointer-events-auto">
          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 40 40" className="w-8 h-8 shrink-0" role="img" aria-label="VORAX Emblem">
              <polygon points="4,8 14,8 20,28 26,8 36,8 24,35 16,35" fill="#f59e0b" />
              <polygon points="20,20 23,8 17,8" fill="#0b0e12" />
            </svg>
            <div>
              <div className="font-display text-2xl font-extrabold tracking-wider text-white leading-none">
                VORAX <span className="text-amber-400">ARENA</span>
              </div>
              <div className="text-[10px] font-mono tracking-widest uppercase text-slate-400">
                35-Player Battlegrounds Lobby
              </div>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-3 bg-[#10161e]/92 border border-slate-700/80 px-3.5 py-1.5 rounded text-xs font-mono tabular-nums text-slate-300">
            <span className={`font-bold ${rank.current.color}`}>{rank.current.name}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span>{career.vr.toLocaleString()} VR</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span>{career.wins} Wins</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span>{career.totalKills} Elims</span>
          </div>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setRightTab('FRIENDS')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
              rightTab === 'FRIENDS'
                ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                : 'bg-[#121821]/92 border-slate-700/80 text-slate-200 hover:border-slate-500'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Friends</span>
            {(incomingCount > 0 || onlineFriendCount > 0) && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px] tabular-nums">
                {incomingCount > 0 ? `+${incomingCount}` : onlineFriendCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onWatchTrailer}
            className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#121821]/92 border border-slate-700/80 hover:border-slate-500 text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <Film className="w-3.5 h-3.5 text-amber-400" />
            <span>Trailer</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="w-9 h-9 flex items-center justify-center rounded-md bg-[#121821]/92 border border-slate-700/80 text-slate-300 hover:text-white hover:border-slate-500 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Live Toast & Incoming Squad Invite Banner */}
      <div className="relative z-20 flex flex-col items-center gap-2 pointer-events-none px-4">
        {pendingInvite && (
          <div className="pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-lg bg-[#111822]/98 border border-amber-400 shadow-2xl">
            <div className="text-xs">
              <span className="font-bold text-amber-400">{pendingInvite.fromCallsign}</span> invited you to Squad{' '}
              <span className="font-mono text-white">{pendingInvite.code}</span>
            </div>
            <button
              type="button"
              onClick={onAcceptSquadInvite}
              className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              Join Squad
            </button>
            <button
              type="button"
              onClick={onDeclineSquadInvite}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
            >
              Decline
            </button>
          </div>
        )}
        {toastMessage && (
          <div className="px-3.5 py-1.5 rounded bg-[#10161e]/95 border border-slate-700 text-xs font-medium text-amber-300 shadow-lg">
            {toastMessage}
          </div>
        )}
      </div>

      {/* Main Lobby Side Panels — Center 3D Squad remains unobstructed & 360° rotatable */}
      <div className="relative z-10 flex-1 flex items-center justify-between px-6 md:px-10 gap-4">
        {/* Left Panel: Squad Roster, Intensity & START */}
        <div className="w-68 md:w-76 bg-[#0d1219]/92 border border-slate-800 rounded-lg p-4 flex flex-col gap-3.5 pointer-events-auto shadow-2xl">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-amber-400">
                35 Players · Battle Royale
              </div>
              <h1 className="font-display text-2xl font-extrabold tracking-wide text-white uppercase leading-tight">
                Squad Deployment
              </h1>
            </div>
            {squad?.code && (
              <button
                type="button"
                onClick={handleCopySquadCode}
                title="Copy Squad Code to invite friends"
                className="px-2 py-1 rounded bg-[#141c27] border border-slate-700 hover:border-amber-400 text-[11px] font-mono text-amber-300 flex items-center gap-1 cursor-pointer"
              >
                {copiedSquadCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{squad.code}</span>
              </button>
            )}
          </div>

          {/* Squad Roster (1-4 Operators) */}
          <div className="bg-[#111720] border border-slate-800/90 rounded-md p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 uppercase">
              <span>Squad ({members.length || 1}/4)</span>
              {members.length > 1 && (
                <button
                  type="button"
                  onClick={onLeaveSquad}
                  className="text-red-400 hover:text-red-300 cursor-pointer"
                >
                  Leave Squad
                </button>
              )}
            </div>

            {(members.length > 0
              ? members
              : [{ uid: localUid, callsign: profile?.callsign || 'YOU', friendCode: '', outfitId: selectedOutfit, isLeader: true }]
            ).map((m) => {
              const outfit = OUTFITS.find((o) => o.id === m.outfitId) || OUTFITS[0];
              return (
                <div key={m.uid} className="flex items-center justify-between text-xs py-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: outfit.swatchHex }}
                    />
                    <span className={`truncate ${m.uid === localUid ? 'text-amber-300 font-semibold' : 'text-slate-200'}`}>
                      {m.callsign} {m.uid === localUid ? '(You)' : ''}
                    </span>
                  </div>
                  {m.isLeader && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                </div>
              );
            })}

            {/* Join Friend by Squad Code */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (joinCodeInput.trim()) {
                  onJoinSquadCode(joinCodeInput);
                  setJoinCodeInput('');
                }
              }}
              className="flex items-center gap-1.5 pt-1.5 mt-1 border-t border-slate-800"
            >
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="Join code (SQ-XXXX)"
                className="flex-1 min-w-0 px-2 py-1 rounded bg-[#0c1016] border border-slate-700/80 focus:border-amber-400 outline-none text-[11px] font-mono text-white placeholder:text-slate-500"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                Join
              </button>
            </form>
          </div>

          {/* Fill AI Allies Toggle */}
          <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer">
            <span>Fill Squad with AI Allies (4v31)</span>
            <input
              type="checkbox"
              checked={fillAiAllies}
              disabled={!isLeader}
              onChange={(e) => onToggleFillAiAllies(e.target.checked)}
              className="accent-amber-500 w-4 h-4 cursor-pointer"
            />
          </label>

          {/* Rival Intensity */}
          <div>
            <div className="text-[11px] font-medium text-slate-400 mb-1.5">Rival Intensity</div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#141b24] border border-slate-800 rounded-md">
              {(['ROOKIE', 'VETERAN', 'LEGEND'] as Difficulty[]).map((tier) => {
                const active = difficulty === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    disabled={!isLeader}
                    onClick={() => onSelectDifficulty(tier)}
                    className={`py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer disabled:opacity-60 ${
                      active
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                    }`}
                  >
                    {tier === 'ROOKIE' ? 'Rookie' : tier === 'VETERAN' ? 'Veteran' : 'Legend'}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            disabled={!isLeader}
            onClick={onStart}
            className="w-full py-3 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-300 active:scale-[0.99] text-slate-950 font-display text-3xl font-extrabold tracking-widest uppercase rounded-md shadow-lg shadow-amber-500/20 transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            {isLeader ? 'START' : 'WAITING FOR LEADER'}
          </button>

          <div className="text-[10px] font-mono text-slate-400 leading-relaxed">
            LMB Shoot · RMB Scope · Drag Up Headshot · WASD Move · Shift Sprint · Space Jump · F Dash
          </div>
        </div>

        {/* Right Panel: Friends List & Tactical Dressing Tabs */}
        <div className="w-72 md:w-80 bg-[#0d1219]/92 border border-slate-800 rounded-lg p-4 flex flex-col gap-3 pointer-events-auto shadow-2xl">
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#121821] border border-slate-800 rounded-md">
            <button
              type="button"
              onClick={() => setRightTab('FRIENDS')}
              className={`py-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                rightTab === 'FRIENDS' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Friends List</span>
            </button>
            <button
              type="button"
              onClick={() => setRightTab('DRESSING')}
              className={`py-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                rightTab === 'DRESSING' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Dressing</span>
            </button>
          </div>

          {rightTab === 'FRIENDS' ? (
            <FriendsPanel
              profile={profile}
              authLoading={authLoading}
              friends={friends}
              squad={squad}
              onSignIn={onSignIn}
              onSignOut={onSignOut}
              onInviteToSquad={onInviteFriendToSquad}
              onNotify={onNotify}
            />
          ) : (
            <div className="flex flex-col gap-2">
              {OUTFITS.map((outfit) => {
                const active = selectedOutfit === outfit.id;
                return (
                  <button
                    key={outfit.id}
                    type="button"
                    onClick={() => onSelectOutfit(outfit.id)}
                    className={`flex items-center gap-3 p-2.5 rounded-md border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-[#17202c] border-amber-400 text-white'
                        : 'bg-[#121821] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    <span
                      className="w-7 h-7 rounded shrink-0 border border-white/15"
                      style={{ backgroundColor: outfit.swatchHex }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold truncate">{outfit.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">{outfit.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom 360° Rotate Hint */}
      <footer className="relative z-10 pb-4 flex items-center justify-center pointer-events-none">
        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded bg-[#0d1219]/85 border border-slate-800 text-xs font-mono text-slate-300">
          <Rotate3d className="w-3.5 h-3.5 text-amber-400" />
          <span>Drag squad to inspect 360°</span>
        </div>
      </footer>
    </div>
  );
};
