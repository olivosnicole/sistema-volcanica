import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AdminLayout from './components/layout/AdminLayout';
import ClienteManager from './components/ClienteManager';
import InventarioManager from './components/InventarioManager';
import CajaManager from './components/CajaManager';
import PedidoManager from './components/PedidoManager';
import Dashboard from './components/Dashboard';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="pedidos" element={<PedidoManager />} /> {/* <-- NUEVA RUTA */}
          <Route path="clientes" element={<ClienteManager />} />
          <Route path="inventario" element={<InventarioManager />} />
          <Route path="caja" element={<CajaManager />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}