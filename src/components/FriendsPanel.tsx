import React, { useEffect, useState } from 'react';
import { Check, Copy, LogIn, LogOut, Search, UserCheck, UserPlus, Users, X } from 'lucide-react';
import { getOutfitById } from '../game/outfits';
import { FriendRecord, PlayerProfile, SquadState } from '../game/types';
import {
  acceptFriendRequest,
  findPlayerByCodeOrCallsign,
  listRecentOperators,
  removeFriendship,
  sendFriendRequest,
} from '../services/friendsService';

interface FriendsPanelProps {
  profile: PlayerProfile | null;
  authLoading: boolean;
  friends: FriendRecord[];
  squad: SquadState | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onInviteToSquad: (friendUid: string) => void;
  onNotify: (msg: string) => void;
}

export const FriendsPanel: React.FC<FriendsPanelProps> = ({
  profile,
  authLoading,
  friends,
  squad,
  onSignIn,
  onSignOut,
  onInviteToSquad,
  onNotify,
}) => {
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const acceptedFriends = friends.filter((f) => f.relation === 'friend');
  const incomingRequests = friends.filter((f) => f.relation === 'incoming');
  const outgoingRequests = friends.filter((f) => f.relation === 'outgoing');

  useEffect(() => {
    if (!profile) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = searchText.trim()
          ? await findPlayerByCodeOrCallsign(searchText)
          : await listRecentOperators(profile.uid);
        if (!cancelled) {
          setSearchResults(res.filter((p) => p.uid !== profile.uid));
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [profile, searchText]);

  const handleCopyCode = () => {
    if (!profile) return;
    navigator.clipboard?.writeText(profile.friendCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1500);
  };

  const handleSendRequest = async (target: PlayerProfile) => {
    if (!profile) return;
    try {
      await sendFriendRequest(profile, target);
      onNotify(`Friend request sent to ${target.callsign}`);
    } catch {
      onNotify('Could not send friend request.');
    }
  };

  const handleAccept = async (pairId: string, name: string) => {
    try {
      await acceptFriendRequest(pairId);
      onNotify(`${name} added to your Friends List`);
    } catch {
      onNotify('Could not accept request.');
    }
  };

  const handleRemove = async (pairId: string) => {
    try {
      await removeFriendship(pairId);
    } catch {
      onNotify('Could not update friendship.');
    }
  };

  if (!profile) {
    return (
      <div className="flex flex-col gap-3 py-2">
        <div className="p-3.5 rounded-md bg-[#121821] border border-slate-800 text-xs text-slate-300 leading-relaxed">
          Sign in with Google to save your permanent <span className="text-amber-400 font-semibold">Friends List</span>, get your unique <span className="font-mono text-white">VRX</span> Friend Code, and send one-click Squad invites.
        </div>
        <button
          type="button"
          disabled={authLoading}
          onClick={onSignIn}
          className="w-full py-2.5 px-3 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-xs rounded-md flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>{authLoading ? 'Signing In...' : 'Sign in with Google'}</span>
        </button>
        <div className="text-[11px] text-slate-400 leading-relaxed">
          Playing as Guest? You can still join a friend&apos;s squad using their <span className="font-mono text-slate-200">SQ-XXXX</span> Squad Code on the left.
        </div>
      </div>
    );
  }

  const knownUids = new Set(friends.map((f) => f.friendUid));
  const squadUids = new Set((squad?.members || []).map((m) => m.uid));

  return (
    <div className="flex flex-col gap-3 max-h-[380px] overflow-y-auto pr-1">
      {/* My Friend Code Strip */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded bg-[#121821] border border-slate-800">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-white truncate">{profile.callsign}</div>
          <div className="text-[10px] font-mono text-amber-400">{profile.friendCode}</div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyCode}
            title="Copy Friend Code"
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-200 flex items-center gap-1 cursor-pointer"
          >
            {copiedCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copiedCode ? 'Copied' : 'Code'}</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign Out"
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <LogOut className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Incoming Friend Requests */}
      {incomingRequests.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400">
            Friend Requests ({incomingRequests.length})
          </div>
          {incomingRequests.map((req) => (
            <div
              key={req.pairId}
              className="flex items-center justify-between gap-2 p-2 rounded bg-[#171f2b] border border-amber-500/40"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{req.callsign}</div>
                <div className="text-[10px] font-mono text-slate-400">{req.friendCode}</div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleAccept(req.pairId, req.callsign)}
                  className="px-2 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-bold cursor-pointer"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => handleRemove(req.pairId)}
                  aria-label="Decline request"
                  className="p-1 rounded bg-slate-800 hover:bg-red-900/70 text-slate-300 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Accepted Friends List */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
          <span className="flex items-center gap-1">
            <Users className="w-3 h-3 text-emerald-400" />
            Friends ({acceptedFriends.length})
          </span>
          <span>{acceptedFriends.filter((f) => f.isOnlineLive).length} Online</span>
        </div>

        {acceptedFriends.length === 0 ? (
          <div className="text-[11px] text-slate-500 py-2 px-2 rounded bg-[#11161e] border border-slate-800/70">
            No friends added yet. Search by <span className="font-mono text-slate-300">VRX-</span> code or callsign below.
          </div>
        ) : (
          acceptedFriends.map((f) => {
            const outfit = getOutfitById(f.outfitId);
            const inSquad = squadUids.has(f.friendUid);
            return (
              <div
                key={f.pairId}
                className="flex items-center justify-between gap-2 p-2 rounded bg-[#121821] border border-slate-800"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: f.isOnlineLive ? '#34d399' : '#475569' }}
                    title={f.isOnlineLive ? 'Online' : 'Offline'}
                  />
                  <span
                    className="w-4 h-4 rounded-sm shrink-0 border border-white/15"
                    style={{ backgroundColor: outfit.swatchHex }}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{f.callsign}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {f.isOnlineLive ? 'Online' : 'Offline'} · {f.vr} VR
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {inSquad ? (
                    <span className="px-2 py-1 rounded bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-mono text-emerald-300">
                      In Squad
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!f.isOnlineLive}
                      onClick={() => onInviteToSquad(f.friendUid)}
                      className="px-2 py-1 rounded bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-[10px] font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      Invite
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemove(f.pairId)}
                    title="Remove friend"
                    className="p-1 rounded bg-slate-800/80 hover:bg-red-950 text-slate-400 hover:text-red-300 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}

        {outgoingRequests.length > 0 && (
          <div className="text-[10px] font-mono text-slate-500 pt-1">
            Pending sent: {outgoingRequests.map((o) => o.callsign).join(', ')}
          </div>
        )}
      </div>

      {/* Add Friend Search & Operator Discovery */}
      <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-800">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Add friend (VRX-code or name)"
            className="w-full pl-8 pr-2.5 py-1.5 rounded bg-[#121821] border border-slate-700/80 focus:border-amber-400 outline-none text-xs text-white placeholder:text-slate-500"
          />
        </div>

        {searching ? (
          <div className="text-[11px] font-mono text-slate-500 px-1">Searching operators...</div>
        ) : (
          searchResults.slice(0, 5).map((op) => {
            const already = knownUids.has(op.uid);
            return (
              <div
                key={op.uid}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#11161e] border border-slate-800/80"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200 truncate">{op.callsign}</div>
                  <div className="text-[10px] font-mono text-slate-500">{op.friendCode}</div>
                </div>
                {already ? (
                  <span className="flex items-center gap-1 text-[10px] font-mono text-slate-400">
                    <UserCheck className="w-3 h-3 text-emerald-400" /> Added
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSendRequest(op)}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-200 text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
