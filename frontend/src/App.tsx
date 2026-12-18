import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import type { ReactNode } from 'react';
import AdminLayout from './components/layout/AdminLayout';
import ClienteManager from './components/ClienteManager';
import InventarioManager from './components/InventarioManager';
import CajaManager from './components/CajaManager';
import PedidoManager from './components/PedidoManager';
import Dashboard from './components/Dashboard';
import Login from './components/Login';
import UsuarioManager from './components/UsuarioManager';
import Bitacora from './components/Bitacora';
import GastoManager from './components/GastoManager';
import PersonalManager from './components/PersonalManager';
import DeudasManager from './components/DeudasManager';
import PlanillaManager from './components/PlanillaManager';
import ResultadosManager from './components/ResultadosManager';
import ReporteManager from './components/ReporteManager';
import PagoPublico from './components/PagoPublico';
import { AuthProvider, useAuth, puedeVer, inicioPorRol } from './lib/auth';

// Exige sesión; si el rol no puede ver la ruta, lo lleva a su pantalla de inicio
function Protegida({ ruta, children }: { ruta: string; children: ReactNode }) {
  const { usuario, cargando } = useAuth();
  const location = useLocation();
  if (cargando) {
    return <div className="flex h-screen items-center justify-center text-sm text-slate-500">Cargando…</div>;
  }
  if (!usuario) return <Navigate to="/login" replace state={{ desde: location.pathname }} />;
  if (!puedeVer(usuario.rol, ruta)) return <Navigate to={inicioPorRol(usuario.rol)} replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          {/* Página pública: el cliente paga su pedido con el link recibido (sin sesión) */}
          <Route path="/pagar/:token" element={<PagoPublico />} />
          <Route
            path="/"
            element={
              <Protegida ruta="/inventario">
                <AdminLayout />
              </Protegida>
            }
          >
            <Route index element={<Protegida ruta="/"><Dashboard /></Protegida>} />
            <Route path="pedidos" element={<Protegida ruta="/pedidos"><PedidoManager /></Protegida>} />
            <Route path="clientes" element={<Protegida ruta="/clientes"><ClienteManager /></Protegida>} />
            <Route path="deudas" element={<Protegida ruta="/deudas"><DeudasManager /></Protegida>} />
            <Route path="personal" element={<Protegida ruta="/personal"><PersonalManager /></Protegida>} />
            <Route path="inventario" element={<Protegida ruta="/inventario"><InventarioManager /></Protegida>} />
            <Route path="caja" element={<Protegida ruta="/caja"><CajaManager /></Protegida>} />
            <Route path="gastos" element={<Protegida ruta="/gastos"><GastoManager /></Protegida>} />
            <Route path="planilla" element={<Protegida ruta="/planilla"><PlanillaManager /></Protegida>} />
            <Route path="resultados" element={<Protegida ruta="/resultados"><ResultadosManager /></Protegida>} />
            <Route path="reportes" element={<Protegida ruta="/reportes"><ReporteManager /></Protegida>} />
            <Route path="usuarios" element={<Protegida ruta="/usuarios"><UsuarioManager /></Protegida>} />
            <Route path="bitacora" element={<Protegida ruta="/bitacora"><Bitacora /></Protegida>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster
        position="top-right"
        toastOptions={{ style: { borderRadius: '12px', fontSize: '14px' }, success: { iconTheme: { primary: '#059669', secondary: '#fff' } } }}
      />
    </AuthProvider>
  );
}
