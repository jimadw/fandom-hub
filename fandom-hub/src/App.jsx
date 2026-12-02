import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { PlayerProvider, usePlayer } from './context/PlayerContext';

import Layout from './components/Layout';
import AdminDebugPanel from './components/AdminDebugPanel';
import AuthPage from './pages/AuthPage';
import MainMenu from './pages/MainMenu';
import TriviaGame from './pages/TriviaGame';
import AnimeGuesser from './pages/AnimeGuesser';
import PokemonShadow from './pages/PokemonShadow';
import VipBlurGame from './pages/VipBlurGame';
import WesterosMap from './pages/WesterosMap';
import LotrGame from './pages/LotrGame';
import Shop from './pages/Shop';

const AppRoutes = () => {
  const { currentUser, loading } = usePlayer();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-purple-400 text-xs font-bold tracking-widest uppercase">
            Loading Player Session...
          </p>
        </div>
      </div>
    );
  }

  // Αν ΔΕΝ είσαι συνδεδεμένος, σε κρατάει στο AuthPage
  if (!currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <AuthPage />
      </div>
    );
  }

  // Αν ΕΙΣΑΙ συνδεδεμένος, φορτώνει κανονικά το Hub
  return (
    <>
      <Layout>
        <Routes>
          <Route path="/" element={<MainMenu />} />
          <Route path="/trivia" element={<TriviaGame />} />
          <Route path="/anime" element={<AnimeGuesser />} />
          <Route path="/pokemon" element={<PokemonShadow />} />
          <Route path="/vip-blur" element={<VipBlurGame />} />
          <Route path="/westeros-map" element={<WesterosMap />} />
          <Route path="/lotr" element={<LotrGame />} />
          <Route path="/shop" element={<Shop />} />
          {/* Αν γράψεις λάθος URL, σε γυρνάει στο κεντρικό μενού */}
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </Layout>
      {currentUser?.role === 'admin' && <AdminDebugPanel />}
    </>
  );
};

export default function App() {
  return (
    <PlayerProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </PlayerProvider>
  );
}
