import { useState } from 'react';
import { usePlayer } from '../context/PlayerContext';

const CATALOGUE_GAMES = [
  { id: 'westeros-mapper', label: 'Westeros Mapper' },
  { id: 'lotr-game', label: 'Wisdom of Middle-earth' },
  { id: 'blur-reveal', label: 'Blur Reveal' },
];

const CATALOGUE_THEMES = [
  { id: 'cyberpunk', label: 'Cyberpunk' },
  { id: 'matrix', label: 'The Matrix' },
];

const CATALOGUE_AVATARS = [
  {
    id: 'pikachu',
    label: 'Pikachu',
    icon: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png',
  },
  {
    id: 'charizard',
    label: 'Charizard',
    icon: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/6.png',
  },
  {
    id: 'luffy',
    label: 'Luffy',
    icon: 'https://cdn.myanimelist.net/images/characters/9/310307.jpg',
  },
  { id: 'goku', label: 'Goku', icon: '/avatars/goku.jpg' },
  {
    id: 'jon',
    label: 'Jon Snow',
    icon: 'https://static.hbo.com/content/dam/hbodata/series/game-of-thrones/character/s5/john-snow-1920.jpg',
  },
  { id: 'dany', label: 'Daenerys', icon: '/avatars/dany.jpg' },
  {
    id: 'gandalf',
    label: 'Gandalf',
    icon: 'https://upload.wikimedia.org/wikipedia/en/e/e9/Gandalf600ppx.jpg',
  },
  {
    id: 'aragorn',
    label: 'Aragorn',
    icon: 'https://static.wikia.nocookie.net/lotr/images/b/b6/Aragorn_profile.jpg',
  },
];

export default function AdminDebugPanel() {
  const {
    currentUser,
    adminAdjustTickets,
    adminSetTickets,
    adminToggleUnlock,
    adminResetProfile,
  } = usePlayer();

  const [isOpen, setIsOpen] = useState(false);
  const [customTickets, setCustomTickets] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (currentUser?.role !== 'admin') {
    return null;
  }

  const runAction = async (fn) => {
    if (busy) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await fn();
      if (res && !res.success) {
        setErrorMsg(res.message || 'Action failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSetCustomTickets = (e) => {
    e.preventDefault();
    if (customTickets === '') return;
    const parsed = Math.max(0, Math.floor(Number(customTickets)));
    if (Number.isNaN(parsed)) return;
    void runAction(() => adminSetTickets(parsed));
  };

  const unlockedGames = currentUser.unlockedGames || [];
  const unlockedThemes = currentUser.unlockedThemes || ['default'];
  const unlockedAvatars = currentUser.unlockedAvatars || ['👾'];

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end">
      {isOpen && (
        <div className="mb-3 w-80 sm:w-96 max-h-[80vh] overflow-y-auto bg-slate-950/95 border border-purple-500/60 rounded-2xl p-4 shadow-[0_0_30px_rgba(168,85,247,0.35)] backdrop-blur-md text-xs text-slate-200">
          <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-3">
            <div>
              <span className="font-bold text-purple-400 tracking-widest uppercase">
                Admin Debug Panel
              </span>
              <p className="text-[11px] text-slate-400">
                User: {currentUser.username} · Balance: 🎟️ {currentUser.tickets}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-slate-400 hover:text-white px-2 py-1 rounded bg-slate-800 cursor-pointer"
            >
              ✕
            </button>
          </div>

          {errorMsg && (
            <div className="mb-3 bg-red-900/40 border border-red-500 text-red-300 px-2.5 py-1.5 rounded-lg">
              {errorMsg}
            </div>
          )}

          {/* Tickets Controls */}
          <div className="mb-4">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Tickets
            </h4>
            <div className="grid grid-cols-4 gap-1.5 mb-2">
              {[
                { label: '+100', val: 100 },
                { label: '+500', val: 500 },
                { label: '-100', val: -100 },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  disabled={busy}
                  onClick={() => runAction(() => adminAdjustTickets(btn.val))}
                  className="bg-slate-800 hover:bg-purple-700/60 border border-slate-700 rounded-lg py-1.5 font-bold cursor-pointer disabled:opacity-50"
                >
                  {btn.label}
                </button>
              ))}
              <button
                type="button"
                disabled={busy}
                onClick={() => runAction(() => adminSetTickets(0))}
                className="bg-slate-800 hover:bg-red-800/60 border border-slate-700 rounded-lg py-1.5 font-bold cursor-pointer disabled:opacity-50"
              >
                Zero
              </button>
            </div>

            <form onSubmit={handleSetCustomTickets} className="flex gap-1.5">
              <input
                type="number"
                min="0"
                value={customTickets}
                onChange={(e) => setCustomTickets(e.target.value)}
                placeholder="Custom ticket amount"
                className="flex-grow bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-purple-500"
              />
              <button
                type="submit"
                disabled={busy}
                className="bg-purple-600 hover:bg-purple-500 text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer disabled:opacity-50"
              >
                Set
              </button>
            </form>
          </div>

          {/* VIP Games */}
          <div className="mb-4">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              VIP Games
            </h4>
            <div className="flex flex-col gap-1.5">
              {CATALOGUE_GAMES.map((game) => {
                const isUnlocked = unlockedGames.includes(game.id);
                return (
                  <button
                    key={game.id}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(() => adminToggleUnlock('game', game.id, !isUnlocked))
                    }
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border cursor-pointer disabled:opacity-50 ${
                      isUnlocked
                        ? 'bg-green-900/30 border-green-500/50 text-green-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    <span>{game.label}</span>
                    <span className="font-bold">
                      {isUnlocked ? 'UNLOCKED' : 'LOCKED'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* UI Themes */}
          <div className="mb-4">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              UI Themes
            </h4>
            <div className="grid grid-cols-2 gap-1.5">
              {CATALOGUE_THEMES.map((theme) => {
                const isUnlocked = unlockedThemes.includes(theme.id);
                return (
                  <button
                    key={theme.id}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(() => adminToggleUnlock('theme', theme.id, !isUnlocked))
                    }
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border cursor-pointer disabled:opacity-50 ${
                      isUnlocked
                        ? 'bg-green-900/30 border-green-500/50 text-green-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    <span>{theme.label}</span>
                    <span className="font-bold">{isUnlocked ? 'ON' : 'OFF'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Avatars */}
          <div className="mb-4">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Player Avatars
            </h4>
            <div className="grid grid-cols-2 gap-1.5">
              {CATALOGUE_AVATARS.map((avatar) => {
                const isUnlockedByIcon = unlockedAvatars.includes(avatar.icon);
                const isUnlockedById = unlockedAvatars.includes(avatar.id);
                const isUnlocked = isUnlockedByIcon || isUnlockedById;
                const targetId = isUnlockedById && !isUnlockedByIcon ? avatar.id : avatar.icon;

                return (
                  <button
                    key={avatar.id}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(() => adminToggleUnlock('icon', targetId, !isUnlocked))
                    }
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border cursor-pointer disabled:opacity-50 ${
                      isUnlocked
                        ? 'bg-green-900/30 border-green-500/50 text-green-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    <span>{avatar.label}</span>
                    <span className="font-bold">{isUnlocked ? 'ON' : 'OFF'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Reset */}
          <button
            type="button"
            disabled={busy}
            onClick={() => runAction(() => adminResetProfile())}
            className="w-full bg-red-900/60 hover:bg-red-700/80 border border-red-500/60 text-red-200 font-bold py-2 rounded-lg cursor-pointer disabled:opacity-50"
          >
            Reset Tickets & All Unlocks
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="bg-purple-700 hover:bg-purple-600 border border-purple-400/60 text-white text-xs font-bold px-3.5 py-2 rounded-full shadow-[0_0_15px_rgba(168,85,247,0.45)] cursor-pointer transition-transform hover:scale-105"
        title="Admin Debug Panel"
      >
        🛠️ ADMIN
      </button>
    </div>
  );
}
