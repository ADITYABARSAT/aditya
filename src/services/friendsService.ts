import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { CareerStats, FriendRecord, OutfitId, PlayerOnlineStatus, PlayerProfile } from '../game/types';

function sanitizeCallsign(raw: string | null | undefined, fallbackUid: string): string {
  const cleaned = (raw || '')
    .replace(/[^a-zA-Z0-9_\- ]/g, '')
    .trim()
    .slice(0, 20);
  if (cleaned.length >= 2) return cleaned;
  return `OP-${fallbackUid.slice(0, 5).toUpperCase()}`;
}

function generateFriendCode(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 5; i++) {
    suffix += chars[(hash >>> (i * 5)) % chars.length];
  }
  return `VRX-${suffix}`;
}

export async function ensurePlayerProfile(
  user: User,
  outfitId: OutfitId,
  career: CareerStats,
  status: PlayerOnlineStatus = 'in_lobby'
): Promise<PlayerProfile> {
  const path = `players/${user.uid}`;
  const ref = doc(db, 'players', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const profile: PlayerProfile = {
        uid: user.uid,
        callsign: sanitizeCallsign(user.displayName, user.uid),
        friendCode: generateFriendCode(user.uid),
        outfitId,
        vr: Math.max(0, Math.round(career.vr)),
        wins: Math.max(0, Math.round(career.wins)),
        kills: Math.max(0, Math.round(career.totalKills)),
        status,
        isPublic: true,
      };
      await setDoc(ref, {
        ...profile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return profile;
    }

    const existing = snap.data() as PlayerProfile;
    const nextProfile: PlayerProfile = {
      uid: existing.uid,
      callsign: existing.callsign,
      friendCode: existing.friendCode,
      outfitId,
      vr: Math.max(existing.vr || 0, Math.round(career.vr)),
      wins: Math.max(existing.wins || 0, Math.round(career.wins)),
      kills: Math.max(existing.kills || 0, Math.round(career.totalKills)),
      status,
      isPublic: true,
    };

    await updateDoc(ref, {
      outfitId: nextProfile.outfitId,
      vr: nextProfile.vr,
      wins: nextProfile.wins,
      kills: nextProfile.kills,
      status: nextProfile.status,
      updatedAt: serverTimestamp(),
    });
    return nextProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updatePlayerPresence(
  uid: string,
  updates: Partial<Pick<PlayerProfile, 'callsign' | 'outfitId' | 'vr' | 'wins' | 'kills' | 'status'>>
): Promise<void> {
  const path = `players/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.callsign !== undefined) {
      payload.callsign = sanitizeCallsign(updates.callsign, uid);
    }
    if (updates.outfitId !== undefined) payload.outfitId = updates.outfitId;
    if (updates.vr !== undefined) payload.vr = Math.max(0, Math.round(updates.vr));
    if (updates.wins !== undefined) payload.wins = Math.max(0, Math.round(updates.wins));
    if (updates.kills !== undefined) payload.kills = Math.max(0, Math.round(updates.kills));
    if (updates.status !== undefined) payload.status = updates.status;

    await updateDoc(doc(db, 'players', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function findPlayerByCodeOrCallsign(queryText: string): Promise<PlayerProfile[]> {
  const trimmed = queryText.trim();
  if (!trimmed) return [];
  const upper = trimmed.toUpperCase();
  const path = 'players';

  try {
    if (upper.startsWith('VRX-')) {
      const q = query(
        collection(db, path),
        where('isPublic', '==', true),
        where('friendCode', '==', upper),
        limit(5)
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as PlayerProfile);
    }

    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      limit(30)
    );
    const snap = await getDocs(q);
    const needle = trimmed.toLowerCase();
    return snap.docs
      .map((d) => d.data() as PlayerProfile)
      .filter((p) => p.callsign.toLowerCase().includes(needle) || p.friendCode.toLowerCase().includes(needle))
      .slice(0, 8);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listRecentOperators(myUid: string): Promise<PlayerProfile[]> {
  const path = 'players';
  try {
    const q = query(collection(db, path), where('isPublic', '==', true), limit(20));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PlayerProfile)
      .filter((p) => p.uid !== myUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function sendFriendRequest(me: PlayerProfile, target: PlayerProfile): Promise<void> {
  if (me.uid === target.uid) return;
  const [uid1, uid2] = me.uid < target.uid ? [me.uid, target.uid] : [target.uid, me.uid];
  const pairId = `${uid1}_${uid2}`;
  const path = `friendships/${pairId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'friendships', pairId));
    if (existingSnap.exists()) return;

    await setDoc(doc(db, 'friendships', pairId), {
      uid1,
      uid2,
      users: [uid1, uid2],
      requesterUid: me.uid,
      recipientUid: target.uid,
      requesterCallsign: me.callsign.slice(0, 20),
      recipientCallsign: target.callsign.slice(0, 20),
      requesterCode: me.friendCode,
      recipientCode: target.friendCode,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acceptFriendRequest(pairId: string): Promise<void> {
  const path = `friendships/${pairId}`;
  try {
    await updateDoc(doc(db, 'friendships', pairId), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeFriendship(pairId: string): Promise<void> {
  const path = `friendships/${pairId}`;
  try {
    await deleteDoc(doc(db, 'friendships', pairId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

interface RawFriendshipDoc {
  uid1: string;
  uid2: string;
  requesterUid: string;
  recipientUid: string;
  requesterCallsign: string;
  recipientCallsign: string;
  requesterCode: string;
  recipientCode: string;
  status: 'pending' | 'accepted';
}

export function subscribeFriendships(
  myUid: string,
  liveOnlineUids: () => Set<string>,
  onUpdate: (records: FriendRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'friendships';
  const q = query(collection(db, path), where('users', 'array-contains', myUid), limit(50));

  return onSnapshot(
    q,
    async (snapshot) => {
      const onlineSet = liveOnlineUids();
      const rawRows = snapshot.docs.map((d) => ({
        pairId: d.id,
        data: d.data() as RawFriendshipDoc,
      }));

      const resolved: FriendRecord[] = await Promise.all(
        rawRows.map(async ({ pairId, data }) => {
          const isRequester = data.requesterUid === myUid;
          const friendUid = isRequester ? data.recipientUid : data.requesterUid;
          let callsign = isRequester ? data.recipientCallsign : data.requesterCallsign;
          let friendCode = isRequester ? data.recipientCode : data.requesterCode;
          let outfitId: OutfitId = 'apex_vanguard';
          let vr = 1000;
          let wins = 0;
          let kills = 0;
          let status: PlayerOnlineStatus = 'offline';

          try {
            const pSnap = await getDoc(doc(db, 'players', friendUid));
            if (pSnap.exists()) {
              const p = pSnap.data() as PlayerProfile;
              callsign = p.callsign;
              friendCode = p.friendCode;
              outfitId = p.outfitId;
              vr = p.vr;
              wins = p.wins;
              kills = p.kills;
              status = p.status;
            }
          } catch {
            // Fall back to cached friendship fields
          }

          const relation: FriendRecord['relation'] =
            data.status === 'accepted'
              ? 'friend'
              : data.recipientUid === myUid
                ? 'incoming'
                : 'outgoing';

          return {
            pairId,
            friendUid,
            callsign,
            friendCode,
            outfitId,
            vr,
            wins,
            kills,
            status,
            isOnlineLive: onlineSet.has(friendUid),
            relation,
          };
        })
      );

      onUpdate(resolved);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
