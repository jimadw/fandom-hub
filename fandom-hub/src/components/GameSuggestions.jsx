import { Link, useLocation } from 'react-router-dom';
import { usePlayer } from '../context/PlayerContext';

export default function GameSuggestions() {
  const { currentUser, unlockGame } = usePlayer();
  const location = useLocation();

  const hiddenPaths = ['/', '/shop', '/login', '/home'];
  
  if (!currentUser || hiddenPaths.includes(location.pathname)) {
    return null; 
  }

  const allGames = [
    { id: 'brainglitch', path: '/trivia', name: 'BrainGlitch', desc: 'Test your Pop Culture knowledge', icon: '🧠', color: 'text-purple-400' },
    { id: 'otakueye', path: '/anime', name: 'Otaku Eye', desc: 'Guess the Anime from its synopsis', icon: '👁️', color: 'text-cyan-400' },
    { id: 'shadowdex', path: '/pokemon', name: 'ShadowDex', desc: "Who's that Pokémon?", icon: '⚡', color: 'text-yellow-500' },
    { id: 'westeros-mapper', path: '/westeros-map', name: 'Westeros Mapper', desc: 'Locate strongholds on the map', icon: '🗺️', color: 'text-amber-500', isVip: true, cost: 500 },
    { id: 'lotr-game', path: '/lotr', name: 'Wisdom of Middle-earth', desc: 'Who said the quote?', icon: '🧝', color: 'text-green-500', isVip: true, cost: 500 },
    { id: 'blur-reveal', path: '/vip-blur', name: 'Blur Reveal', desc: 'Guess the hidden anime!', icon: '🔍', color: 'text-red-500', isVip: true, cost: 500 }
  ];

  const suggestedGames = allGames.filter(game => game.path !== location.pathname);

  if (suggestedGames.length === 0) return null;

  return (
    <div className="w-full max-w-4xl mx-auto mt-12 mb-8 animate-fade-in px-4">
      <div className="flex items-center justify-center gap-4 mb-6">
        <div className="h-px bg-slate-800 flex-grow"></div>
        <span className="text-slate-500 text-xs font-bold tracking-widest uppercase">PLAY NEXT</span>
        <div className="h-px bg-slate-800 flex-grow"></div>
      </div>
      
      {/* Ksanavalame to grid-cols-2 pou eixes kai ta mikra koutia */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {suggestedGames.map((game) => {
          
          if (game.isVip) {
            const isUnlocked = currentUser?.unlockedGames?.includes(game.id);
            
            // --- KARTA: KLEIDWMENO VIP ---
            if (!isUnlocked) {
              return (
                <div key={game.id} className="bg-[#1a1721]/60 border border-slate-800 p-4 rounded-2xl flex items-center gap-4 relative opacity-90 transition-all">
                  <div className="absolute top-0 right-0 bg-slate-800 text-slate-400 text-[9px] font-bold px-2 py-0.5 rounded-bl-lg tracking-widest uppercase">LOCKED</div>
                  
                  <div className="w-12 h-12 bg-slate-800 rounded-xl flex items-center justify-center text-2xl shadow-inner grayscale opacity-50">
                    🔒
                  </div>
                  
                  <div className="flex flex-col flex-grow">
                    <span className="text-lg font-bold text-slate-500">{game.name}</span>
                    <span className="text-slate-600 text-[11px] uppercase tracking-wider">VIP Exclusive</span>
                  </div>

                  <button 
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      unlockGame(game.id, game.cost);
                    }}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-1.5 px-3 rounded-lg text-xs transition-colors border border-slate-600 shrink-0 shadow-md cursor-pointer"
                  >
                    🔓 {game.cost}
                  </button>
                </div>
              );
            }

            // --- KARTA: KSEKLEIDWMENO VIP ---
            return (
              <Link 
                key={game.id}
                to={game.path}
                className="bg-[#1a1721] border border-white/5 p-4 rounded-2xl flex items-center gap-4 transition-all hover:scale-105 hover:bg-[#231e2b] cursor-pointer relative overflow-hidden group"
              >
                <div className="absolute top-0 right-0 bg-red-600 text-white text-[9px] font-bold px-2 py-0.5 rounded-bl-lg tracking-widest uppercase shadow-[0_0_10px_rgba(220,38,38,0.5)]">VIP</div>
                <div className="w-12 h-12 bg-[#25212e] rounded-xl flex items-center justify-center text-2xl shadow-inner group-hover:scale-110 transition-transform">
                  {game.icon}
                </div>
                <div className="flex flex-col">
                  <span className={`text-lg font-bold ${game.color}`}>{game.name}</span>
                  <span className="text-slate-400 text-xs">{game.desc}</span>
                </div>
              </Link>
            );
          }

          // --- KARTA: APLO PAIXNIDI ---
          return (
            <Link 
              key={game.id}
              to={game.path}
              className="bg-[#1a1721] border border-white/5 p-4 rounded-2xl flex items-center gap-4 transition-all hover:scale-105 hover:bg-[#231e2b] cursor-pointer group"
            >
              <div className="w-12 h-12 bg-[#25212e] rounded-xl flex items-center justify-center text-2xl shadow-inner group-hover:scale-110 transition-transform">
                {game.icon}
              </div>
              <div className="flex flex-col">
                <span className={`text-lg font-bold ${game.color}`}>{game.name}</span>
                <span className="text-slate-400 text-xs">{game.desc}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}