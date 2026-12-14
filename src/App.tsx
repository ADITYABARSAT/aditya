/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { GameHud } from './components/GameHud';
import { GameOverModal, PauseModal } from './components/MatchModal';
import { TitleScreen } from './components/TitleScreen';
import { TrailerPlayer } from './components/TrailerPlayer';
import { auth, signInWithGoogle, signOutPlayer } from './firebase';
import { soundEngine } from './game/audio';
import { Vorax3DEngine } from './game/engine3d';
import { loadSelectedOutfit } from './game/outfits';
import { loadCareerStats } from './game/rank';
import {
  CareerStats,
  Difficulty,
  FriendRecord,
  GameScreen,
  HudSnapshot,
  MatchSummary,
  OutfitId,
  PlayerProfile,
  SquadInvite,
  SquadState,
} from './game/types';
import {
  ensurePlayerProfile,
  subscribeFriendships,
  updatePlayerPresence,
} from './services/friendsService';
import { multiplayerClient } from './services/multiplayerClient';

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-screen h-screen bg-[#0b0e12] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#121821] border border-red-500/50 rounded-lg p-6 text-center space-y-4">
            <h1 className="font-display text-2xl font-bold text-red-400 uppercase">Session Recovery</h1>
            <p className="text-xs text-slate-300 font-mono break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer"
            >
              Reload VORAX Arena
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function getOrCreateGuestUid(): string {
  const key = 'vorax_guest_uid_v1';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const created = `guest_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `guest_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export default function App() {
  const [viewMode, setViewMode] = useState<'TRAILER' | 'GAME'>('GAME');

  return (
    <ErrorBoundary>
      {viewMode === 'TRAILER' ? (
        <TrailerPlayer onPlayLiveGame={() => setViewMode('GAME')} />
      ) : (
        <PlayableArena onBackToTrailer={() => setViewMode('TRAILER')} />
      )}
    </ErrorBoundary>
  );
}

function PlayableArena({ onBackToTrailer }: { onBackToTrailer: () => void }) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Vorax3DEngine | null>(null);

  const [screen, setScreen] = useState<GameScreen>('TITLE_MENU');
  const [difficulty, setDifficulty] = useState<Difficulty>('VETERAN');
  const [fillAiAllies, setFillAiAllies] = useState<boolean>(true);
  const [selectedOutfit, setSelectedOutfit] = useState<OutfitId>(() => loadSelectedOutfit());
  const [career, setCareer] = useState<CareerStats>(() => loadCareerStats());
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [summary, setSummary] = useState<MatchSummary | null>(null);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  // Auth, Friends & Squad state
  const [guestUid] = useState<string>(() => getOrCreateGuestUid());
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [playerProfile, setPlayerProfile] = useState<PlayerProfile | null>(null);
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [squad, setSquad] = useState<SquadState | null>(null);
  const [pendingInvite, setPendingInvite] = useState<SquadInvite | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const onlineUidsRef = useRef<Set<string>>(new Set());
  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;
  const squadRef = useRef<SquadState | null>(squad);
  squadRef.current = squad;

  const localUid = firebaseUser?.uid || guestUid;
  const localUidRef = useRef<string>(localUid);
  localUidRef.current = localUid;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        try {
          const prof = await ensurePlayerProfile(user, selectedOutfit, loadCareerStats(), 'in_lobby');
          setPlayerProfile(prof);
        } catch (err) {
          console.error(err);
        }
      } else {
        setPlayerProfile(null);
        setFriends([]);
      }
    });
    return unsub;
  }, [selectedOutfit]);

  // Live Firestore Friends List subscription
  useEffect(() => {
    if (!authReady || !firebaseUser?.uid) return;
    const unsub = subscribeFriendships(
      firebaseUser.uid,
      () => onlineUidsRef.current,
      (records) => setFriends(records),
      (err) => console.error('Friends sync error:', err)
    );
    return unsub;
  }, [authReady, firebaseUser?.uid]);

  // Connect WebSocket multiplayer & presence client
  useEffect(() => {
    const callsign = playerProfile?.callsign || `Guest-${guestUid.slice(-4).toUpperCase()}`;
    const friendCode = playerProfile?.friendCode || 'VRX-GUEST';

    multiplayerClient.setEvents({
      onOnlineUids: (uids) => {
        onlineUidsRef.current = new Set(uids);
        setFriends((prev) =>
          prev.map((f) => ({
            ...f,
            isOnlineLive: onlineUidsRef.current.has(f.friendUid),
          }))
        );
      },
      onSquadUpdate: (sq) => {
        setSquad(sq);
        setDifficulty(sq.difficulty);
        setFillAiAllies(sq.fillAiAllies);
        engineRef.current?.setLobbySquadMembers(sq.members, localUidRef.current);
      },
      onSquadInvite: (inv) => {
        setPendingInvite(inv);
      },
      onMatchStarted: (payload) => {
        soundEngine.unlock();
        setSummary(null);
        setPendingInvite(null);
        setScreen('PLAYING');
        if (firebaseUser?.uid) {
          void updatePlayerPresence(firebaseUser.uid, { status: 'in_match' }).catch(() => {});
        }
        engineRef.current?.startMatch(payload.difficulty, {
          seed: payload.seed,
          localUid: localUidRef.current,
          squad: payload.squad,
        });
      },
      onRemotePlayerState: (st) => {
        engineRef.current?.applyRemotePlayerState(st);
      },
      onRemoteBotSync: (bots) => {
        engineRef.current?.applyRemoteBotSync(bots);
      },
      onRemoteCrateOpen: (crateId) => {
        engineRef.current?.applyRemoteCrateOpen(crateId);
      },
      onRemoteHit: (payload) => {
        engineRef.current?.applyRemoteHit(payload);
      },
      onErrorToast: (msg) => {
        showToast(msg);
      },
    });

    multiplayerClient.connect({
      uid: localUid,
      callsign,
      friendCode,
      outfitId: selectedOutfit,
    });
  }, [firebaseUser?.uid, guestUid, localUid, playerProfile?.callsign, playerProfile?.friendCode, selectedOutfit, showToast]);

  const handleSelectOutfit = useCallback(
    (id: OutfitId) => {
      setSelectedOutfit(id);
      engineRef.current?.setOutfit(id);
      multiplayerClient.updateOutfit(id);
      if (firebaseUser?.uid) {
        void updatePlayerPresence(firebaseUser.uid, { outfitId: id }).catch(() => {});
      }
    },
    [firebaseUser?.uid]
  );

  const handleSelectDifficulty = useCallback(
    (d: Difficulty) => {
      setDifficulty(d);
      multiplayerClient.setSquadSettings(d, fillAiAllies);
    },
    [fillAiAllies]
  );

  const handleToggleFillAiAllies = useCallback(
    (next: boolean) => {
      setFillAiAllies(next);
      multiplayerClient.setSquadSettings(difficulty, next);
    },
    [difficulty]
  );

  const startMatch = useCallback(
    (diff: Difficulty) => {
      soundEngine.unlock();
      if (multiplayerClient.isConnected() && squadRef.current && squadRef.current.members.length > 1) {
        multiplayerClient.startSquadMatch(diff, fillAiAllies);
        return;
      }
      setSummary(null);
      setScreen('PLAYING');
      if (firebaseUser?.uid) {
        void updatePlayerPresence(firebaseUser.uid, { status: 'in_match' }).catch(() => {});
      }
      engineRef.current?.startMatch(diff, {
        localUid: localUidRef.current,
        squad: squadRef.current
          ? { ...squadRef.current, fillAiAllies }
          : {
              squadId: 'solo',
              code: 'SQ-SOLO',
              leaderUid: localUidRef.current,
              difficulty: diff,
              fillAiAllies,
              members: [
                {
                  uid: localUidRef.current,
                  callsign: playerProfile?.callsign || 'YOU',
                  friendCode: playerProfile?.friendCode || 'VRX-LOCAL',
                  outfitId: selectedOutfit,
                  isLeader: true,
                },
              ],
            },
      });
    },
    [fillAiAllies, firebaseUser?.uid, playerProfile?.callsign, playerProfile?.friendCode, selectedOutfit]
  );

  const handleTogglePause = useCallback(() => {
    if (screenRef.current === 'PLAYING') {
      engineRef.current?.setPaused(true);
      setScreen('PAUSED');
    } else if (screenRef.current === 'PAUSED') {
      engineRef.current?.setPaused(false);
      setScreen('PLAYING');
    }
  }, []);

  const handleMainMenu = useCallback(() => {
    engineRef.current?.enterShowcase();
    setCareer(loadCareerStats());
    setSummary(null);
    setScreen('TITLE_MENU');
    if (firebaseUser?.uid) {
      void updatePlayerPresence(firebaseUser.uid, { status: 'in_lobby' }).catch(() => {});
    }
  }, [firebaseUser?.uid]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
  }, []);

  const handleSignIn = useCallback(async () => {
    setAuthLoading(true);
    try {
      await signInWithGoogle();
      showToast('Signed in! Your Friends List is synced.');
    } catch {
      showToast('Sign-in canceled or blocked.');
    } finally {
      setAuthLoading(false);
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    if (firebaseUser?.uid) {
      await updatePlayerPresence(firebaseUser.uid, { status: 'offline' }).catch(() => {});
    }
    await signOutPlayer();
    showToast('Signed out.');
  }, [firebaseUser?.uid, showToast]);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new Vorax3DEngine(mountEl, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onMatchEnd: (matchSummary) => {
        const updatedCareer = loadCareerStats();
        setCareer(updatedCareer);
        setSummary(matchSummary);
        setScreen('GAME_OVER');
        if (auth.currentUser?.uid) {
          void updatePlayerPresence(auth.currentUser.uid, {
            status: 'in_lobby',
            vr: updatedCareer.vr,
            wins: updatedCareer.wins,
            kills: updatedCareer.totalKills,
          }).catch(() => {});
        }
      },
      onPauseToggle: handleTogglePause,
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleTogglePause]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (screenRef.current === 'TITLE_MENU' && (e.code === 'Enter' || e.code === 'Space')) {
        const isLeader = !squadRef.current || squadRef.current.leaderUid === localUidRef.current;
        if (!isLeader) return;
        e.preventDefault();
        startMatch(difficulty);
      } else if (screenRef.current === 'GAME_OVER' && e.code === 'Enter') {
        e.preventDefault();
        startMatch(difficulty);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [difficulty, startMatch]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b0e12]">
      <div
        ref={canvasMountRef}
        className={`absolute inset-0 ${
          screen === 'PLAYING'
            ? 'cursor-crosshair'
            : screen === 'TITLE_MENU'
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-default'
        }`}
      />

      {screen === 'TITLE_MENU' && (
        <TitleScreen
          career={career}
          difficulty={difficulty}
          onSelectDifficulty={handleSelectDifficulty}
          selectedOutfit={selectedOutfit}
          onSelectOutfit={handleSelectOutfit}
          onStart={() => startMatch(difficulty)}
          onWatchTrailer={onBackToTrailer}
          muted={muted}
          onToggleMute={handleToggleMute}
          localUid={localUid}
          profile={playerProfile}
          authLoading={authLoading}
          friends={friends}
          squad={squad}
          fillAiAllies={fillAiAllies}
          onToggleFillAiAllies={handleToggleFillAiAllies}
          pendingInvite={pendingInvite}
          onAcceptSquadInvite={() => {
            if (pendingInvite) {
              multiplayerClient.joinSquadByCode(pendingInvite.code);
              setPendingInvite(null);
            }
          }}
          onDeclineSquadInvite={() => setPendingInvite(null)}
          onJoinSquadCode={(code) => multiplayerClient.joinSquadByCode(code)}
          onLeaveSquad={() => multiplayerClient.leaveSquad()}
          onInviteFriendToSquad={(uid) => {
            multiplayerClient.inviteFriend(uid);
            showToast('Squad invite sent!');
          }}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          toastMessage={toastMessage}
          onNotify={showToast}
        />
      )}

      {(screen === 'PLAYING' || screen === 'PAUSED') && hud && (
        <GameHud
          hud={hud}
          muted={muted}
          onToggleMute={handleToggleMute}
          onPause={handleTogglePause}
          onSkipWarmup={() => engineRef.current?.skipWarmup()}
          onJumpFromPlane={() => engineRef.current?.jumpFromPlane()}
          onDeployGlooWall={() => engineRef.current?.deployGlooWall()}
          onSelectScope={(scope) => engineRef.current?.setScope(scope)}
        />
      )}

      {screen === 'PAUSED' && (
        <PauseModal
          onResume={handleTogglePause}
          onRestart={() => startMatch(difficulty)}
          onMainMenu={handleMainMenu}
        />
      )}

      {screen === 'GAME_OVER' && summary && (
        <GameOverModal
          summary={summary}
          onPlayAgain={() => startMatch(difficulty)}
          onMainMenu={handleMainMenu}
        />
      )}
    </main>
  );
}
