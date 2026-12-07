import { useState } from 'react';
import { buildShareUrl, decodeTokenToFriendTimetable } from '@clashfree/core';
import { Copy, Eye, EyeOff, Plus, Trash2, Users, X } from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';

interface FriendModalProps {
  onClose: () => void;
}

export function FriendModal({ onClose }: FriendModalProps) {
  const timetables = usePlannerStore((s) => s.timetables);
  const selectedPlanIndex = usePlannerStore((s) => s.selectedPlanIndex);
  const friends = usePlannerStore((s) => s.friends);
  const addFriend = usePlannerStore((s) => s.addFriend);
  const toggleFriendVisible = usePlannerStore((s) => s.toggleFriendVisible);
  const removeFriend = usePlannerStore((s) => s.removeFriend);
  const weights = usePlannerStore((s) => s.weights);
  const setWeight = usePlannerStore((s) => s.setWeight);
  const showToast = usePlannerStore((s) => s.showToast);

  const activeTT = timetables[selectedPlanIndex] ?? null;

  const [myNickname, setMyNickname] = useState('Me');
  const [friendName, setFriendName] = useState('');
  const [friendLink, setFriendLink] = useState('');
  const [error, setError] = useState<string | null>(null);

  const myShareUrl = activeTT
    ? buildShareUrl(window.location.href, activeTT, myNickname)
    : '';

  const handleCopyMyLink = () => {
    if (!myShareUrl) return;
    navigator.clipboard?.writeText(myShareUrl).catch(() => {});
    showToast('Copied your compressed ClashFree share link!');
  };

  const handleAddFriend = () => {
    setError(null);
    const { friend, error: decodeErr } = decodeTokenToFriendTimetable(
      friendLink,
      friendName.trim() || 'Friend'
    );
    if (decodeErr || !friend) {
      setError(decodeErr ?? 'Invalid share link.');
      return;
    }
    if (friendName.trim()) {
      friend.name = friendName.trim();
    }
    addFriend(friend);
    setFriendName('');
    setFriendLink('');
    showToast(`Added ${friend.name}'s schedule to Friend Overlay!`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(8px)' }}
      onClick={onClose}
    >
      <div
        id="friend-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Plan With Friends"
        className="glass-modal w-full max-w-xl rounded-[30px] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h2 className="text-base font-bold tracking-tight">Plan With Friends</h2>
          </div>
          <button
            type="button"
            aria-label="Close friends modal"
            onClick={onClose}
            className="glass-pill w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Share Your Current Timetable */}
        <div className="p-3.5 rounded-2xl space-y-2.5 text-xs" style={{ background: 'var(--pill-bg)' }}>
          <div className="font-bold">1. Share Your Active Timetable (Zero-Backend URL)</div>
          <div className="flex flex-wrap gap-2">
            <input
              id="input-my-nickname"
              type="text"
              value={myNickname}
              onChange={(e) => setMyNickname(e.target.value)}
              placeholder="Your nickname"
              className="glass-input px-3 py-1.5 rounded-full w-32"
            />
            <input
              type="text"
              readOnly
              value={myShareUrl || 'Select courses to generate a share link'}
              className="glass-input flex-1 px-3 py-1.5 rounded-full font-mono text-[11px] min-w-[160px]"
            />
            <button
              id="btn-copy-share-url"
              type="button"
              disabled={!myShareUrl}
              onClick={handleCopyMyLink}
              className="px-3.5 py-1.5 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
          </div>
        </div>

        {/* Add Friend's Share Link */}
        <div className="p-3.5 rounded-2xl space-y-2.5 text-xs" style={{ background: 'var(--pill-bg)' }}>
          <div className="font-bold">2. Overlay a Friend&apos;s Timetable</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              id="input-friend-name"
              type="text"
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              placeholder="Friend name (optional)"
              className="glass-input px-3 py-2 rounded-xl"
            />
            <input
              id="input-friend-url"
              type="text"
              value={friendLink}
              onChange={(e) => setFriendLink(e.target.value)}
              placeholder="Paste friend's #plan=... URL"
              className="glass-input sm:col-span-2 px-3 py-2 rounded-xl font-mono text-[11px]"
            />
          </div>
          {error && (
            <div className="p-2 rounded-xl font-medium" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
              {error}
            </div>
          )}
          <div className="flex justify-end">
            <button
              id="btn-add-friend"
              type="button"
              disabled={!friendLink.trim()}
              onClick={handleAddFriend}
              className="px-4 py-1.5 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Friend Overlay</span>
            </button>
          </div>
        </div>

        {/* Friend Sync Priority Slider */}
        {friends.length > 0 && (
          <div className="space-y-3 text-xs">
            <label className="block p-3.5 rounded-2xl space-y-1.5" style={{ background: 'var(--pill-bg)' }}>
              <div className="flex items-center justify-between">
                <span className="font-bold">Solver Friend Sync Weight (Shared Slots &amp; Lunch)</span>
                <span className="font-mono font-bold tabular-nums">{weights.friendSync}</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={weights.friendSync}
                onChange={(e) => setWeight('friendSync', Number(e.target.value))}
                className="w-full accent-[var(--accent)]"
              />
            </label>

            <div className="space-y-1.5">
              <div className="font-bold">Loaded Friends ({friends.length})</div>
              {friends.map((f) => (
                <div
                  key={f.id}
                  className="px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-2"
                  style={{ background: 'var(--pill-bg)' }}
                >
                  <div>
                    <div className="font-bold">{f.name}</div>
                    <div style={{ color: 'var(--text-muted)' }}>{f.slots.length} classes synced</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleFriendVisible(f.id)}
                      className="glass-pill px-2.5 py-1 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {f.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span>{f.visible ? 'Visible' : 'Hidden'}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => removeFriend(f.id)}
                      className="w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer"
                      style={{ color: 'var(--danger)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
