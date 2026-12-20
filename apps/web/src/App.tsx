import { Navigate, Route, Routes } from 'react-router-dom';
import { Launcher } from './pages/Launcher';
import { StaffQueue } from './pages/StaffQueue';
import { BoothPage } from './pages/BoothPage';
import { Settings } from './pages/Settings';
import { PublicShare } from './pages/PublicShare';
import { DisplayPage } from './pages/DisplayPage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Launcher />} />
      <Route path="/staff" element={<StaffQueue />} />
      <Route path="/dashboard" element={<Navigate to="/staff" replace />} />
      <Route path="/booth" element={<BoothPage />} />
      <Route path="/booth/:step" element={<BoothPage />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="/display" element={<DisplayPage />} />
      <Route path="/p/:token" element={<PublicShare />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
