import { useState, useEffect } from 'react';
import { Search, Plus, Clock, Truck, CheckCircle, UserPlus, Edit2, XCircle, ArrowRight, Check } from 'lucide-react';
import toast from 'react-hot-toast';

export default function PedidoManager() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [clientesEncontrados, setClientesEncontrados] = useState<any[]>([]);
  const [clienteSeleccionado, setClienteSeleccionado] = useState<any | null>(null);
  
  const [isCreatingCliente, setIsCreatingCliente] = useState(false);
  const [nuevoClienteForm, setNuevoClienteForm] = useState({ direccion: '', telefono: '', tipo: 'Hogar' });
  
  const [pedidoEditandoId, setPedidoEditandoId] = useState<number | null>(null);
  const [cantidadSolicitada, setCantidadSolicitada] = useState<string | number>('1');
  const [precioUnitario, setPrecioUnitario] = useState<string | number>('10');
  
  const [pedidos, setPedidos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // ESTADOS PARA EL MODAL DE CIERRE
  const [isCierreModalOpen, setIsCierreModalOpen] = useState(false);
  const [pedidoACerrar, setPedidoACerrar] = useState<any | null>(null);
  const [yapePendientes, setYapePendientes] = useState<any[]>([]);
  const [pagoYapeId, setPagoYapeId] = useState<string>('');
  const [cierreForm, setCierreForm] = useState({
    entregados: '1',
    devueltos: '1',
    nuevosVendidos: '0',
    precioNuevo: '30',
    metodoPago: 'Efectivo'
  });

  const fetchPedidos = async () => {
    try {
      const res = await fetch('http://localhost:3000/api/pedidos', { cache: 'no-store' });
      const data = await res.json();
      if (Array.isArray(data)) setPedidos(data);
    } catch (error) {
      toast.error('Error al cargar pedidos');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchPedidos(); }, []);

  useEffect(() => {
    const buscarClientes = async () => {
      if (searchTerm.length < 2) { setClientesEncontrados([]); return; }
      try {
        const res = await fetch(`http://localhost:3000/api/clientes/buscar?q=${searchTerm}`);
        setClientesEncontrados(await res.json());
      } catch (error) { console.error(error); }
    };
    const timeoutId = setTimeout(() => {
      if (!clienteSeleccionado && !isCreatingCliente && !pedidoEditandoId) buscarClientes();
    }, 300);
    return () => clearTimeout(timeoutId);
  }, [searchTerm, clienteSeleccionado, isCreatingCliente, pedidoEditandoId]);

  const seleccionarCliente = (cliente: any) => {
    setClienteSeleccionado(cliente);
    setSearchTerm(cliente.nombre);
    setClientesEncontrados([]);
    setIsCreatingCliente(false);
  };

  const limpiarSeleccion = () => {
    setClienteSeleccionado(null);
    setSearchTerm('');
    setIsCreatingCliente(false);
    setPedidoEditandoId(null);
    setCantidadSolicitada('1');
    setPrecioUnitario('10');
  };

  const handleCrearClienteRapido = async () => {
    if (!nuevoClienteForm.direccion || !nuevoClienteForm.telefono) return toast.error('Completa los datos');
    try {
      const res = await fetch('http://localhost:3000/api/clientes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: searchTerm, ...nuevoClienteForm })
      });
      if (res.ok) {
        seleccionarCliente(await res.json());
        toast.success('Cliente registrado');
        setNuevoClienteForm({ direccion: '', telefono: '', tipo: 'Hogar' });
      }
    } catch (error) { toast.error('Error de red'); }
  };

  const handleAbrirEdicion = (pedido: any) => {
    setPedidoEditandoId(pedido.id);
    seleccionarCliente(pedido.cliente);
    setCantidadSolicitada(String(pedido.cantidadSolicitada)); // String para evitar el 0
    setPrecioUnitario(String(pedido.precioUnitarioRecarga)); // String para evitar el 0
    setIsModalOpen(true);
  };

  const handleCancelarPedido = async (id: number) => {
    if (!window.confirm('¿Cancelar este pedido?')) return;
    try {
      const res = await fetch(`http://localhost:3000/api/pedidos/${id}/cancelar`, { method: 'PUT' });
      if (res.ok) { toast.success('Cancelado'); fetchPedidos(); }
      else toast.error((await res.json().catch(() => ({}))).error || 'Error al cancelar');
    } catch (error) { toast.error('Error al cancelar'); }
  };

  const handleMoverARuta = async (id: number) => {
    try {
      const res = await fetch(`http://localhost:3000/api/pedidos/${id}/en-ruta`, { method: 'PUT' });
      if (res.ok) { toast.success('En ruta'); fetchPedidos(); }
      else toast.error((await res.json().catch(() => ({}))).error || 'No se pudo mover a ruta', { duration: 6000 });
    } catch (error) { toast.error('Error de conexión'); }
  };

  const handleGuardarPedido = async () => {
    if (!clienteSeleccionado) return toast.error('Selecciona un cliente');
    const url = pedidoEditandoId ? `http://localhost:3000/api/pedidos/${pedidoEditandoId}` : 'http://localhost:3000/api/pedidos';
    const method = pedidoEditandoId ? 'PUT' : 'POST';
    try {
      const res = await fetch(url, {
        method, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clienteId: clienteSeleccionado.id,
          cantidadSolicitada: Number(cantidadSolicitada),
          precioUnitarioRecarga: Number(precioUnitario)
        })
      });
      if (res.ok) {
        toast.success(pedidoEditandoId ? 'Actualizado' : 'Registrado');
        setIsModalOpen(false); limpiarSeleccion(); fetchPedidos(); 
      }
    } catch (error) { toast.error('Error de red'); }
  };

  useEffect(() => {
    if (cierreForm.metodoPago === 'Yape') {
      fetch('http://localhost:3000/api/pagos/yape-pendientes')
        .then(res => res.json())
        .then(data => {
          if (Array.isArray(data)) {
            setYapePendientes(data);
            if (data.length > 0) setPagoYapeId(String(data[0].id));
          } else {
            setYapePendientes([]);
          }
        })
        .catch(() => {
          toast.error('Error al cargar Yapes');
          setYapePendientes([]);
        });
    }
  }, [cierreForm.metodoPago]);

  // FUNCIONES DEL CIERRE DE PEDIDO
  const abrirModalCierre = (pedido: any) => {
    setPedidoACerrar(pedido);
    setCierreForm({
      entregados: String(pedido.cantidadSolicitada),
      devueltos: String(pedido.cantidadSolicitada),
      nuevosVendidos: '0',
      precioNuevo: '30',
      metodoPago: 'Efectivo'
    });
    setIsCierreModalOpen(true);
  };

  const handleCompletarPedido = async () => {
    try {
      const res = await fetch(`http://localhost:3000/api/pedidos/${pedidoACerrar.id}/completar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cantidadEntregada: Number(cierreForm.entregados),
          vaciosDevueltos: Number(cierreForm.devueltos),
          envasesNuevosVendidos: Number(cierreForm.nuevosVendidos),
          metodoPago: cierreForm.metodoPago,
          pagoId: cierreForm.metodoPago === 'Yape' ? pagoYapeId : undefined
        })
      });
      if (res.ok) {
        toast.success('¡Entrega completada!');
        setIsCierreModalOpen(false);
        fetchPedidos();
      } else {
        toast.error((await res.json().catch(() => ({}))).error || 'Error al completar el pedido', { duration: 6000 });
      }
    } catch (error) {
      toast.error('Error de conexión');
    }
  };

  const pendientes = pedidos.filter(p => p.estado === 'PENDIENTE');
  const enRuta = pedidos.filter(p => p.estado === 'EN_RUTA');
  const completados = pedidos.filter(p => p.estado === 'COMPLETADO');

  // Cálculos dinámicos para el Modal de Cierre
  const entregadosNum = Number(cierreForm.entregados) || 0;
  const devueltosNum = Number(cierreForm.devueltos) || 0;
  const nuevosNum = Number(cierreForm.nuevosVendidos) || 0;
  const precioRecarga = pedidoACerrar ? Number(pedidoACerrar.precioUnitarioRecarga) : 10;
  
  const recargasCobradas = entregadosNum - nuevosNum;
  const deudaGenerada = entregadosNum - devueltosNum - nuevosNum;
  const totalSoles = (recargasCobradas * precioRecarga) + (nuevosNum * Number(cierreForm.precioNuevo));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-white p-6 rounded-xl shadow-sm border border-gray-100">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">Gestión de Pedidos (POS)</h2>
          <p className="text-sm text-gray-500 mt-1">Registra ventas, asigna a ruta y concilia pagos con Yape.</p>
        </div>
        <button onClick={() => { limpiarSeleccion(); setIsModalOpen(true); }} className="flex items-center gap-2 bg-blue-800 text-white px-5 py-2.5 rounded-lg hover:bg-blue-900 shadow-sm font-medium">
          <Plus size={20} /> Nuevo Pedido
        </button>
      </div>

      {loading ? ( <div className="text-center p-8">Cargando...</div> ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          {/* PENDIENTES */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="bg-yellow-50 px-4 py-3 border-b border-yellow-100 flex justify-between items-center">
              <h3 className="font-bold text-yellow-800 flex items-center gap-2"><Clock size={18}/> Pendientes</h3>
              <span className="bg-yellow-200 text-yellow-800 text-xs font-bold px-2 py-1 rounded-full">{pendientes.length}</span>
            </div>
            <div className="p-4 flex flex-col gap-3 min-h-[300px]">
              {pendientes.map(p => (
                <div key={p.id} className="bg-white border border-gray-200 p-4 rounded-lg shadow-sm">
                  <div className="flex justify-between items-start mb-2">
                    <p className="font-bold text-gray-800 uppercase">{p.cliente.nombre}</p>
                    <span className="bg-gray-100 text-xs px-2 py-1 rounded font-bold">{p.cantidadSolicitada} Und</span>
                  </div>
                  <div className="flex gap-2 pt-3 border-t border-gray-100">
                    <button onClick={() => handleAbrirEdicion(p)} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded"><Edit2 size={16}/></button>
                    <button onClick={() => handleCancelarPedido(p.id)} className="p-1.5 text-red-600 hover:bg-red-50 rounded"><XCircle size={16}/></button>
                    <div className="flex-1"></div>
                    <button onClick={() => handleMoverARuta(p.id)} className="flex items-center gap-1 bg-blue-800 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-blue-900">
                      A Ruta <ArrowRight size={14}/>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* EN RUTA */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="bg-blue-50 px-4 py-3 border-b border-blue-100 flex justify-between items-center">
              <h3 className="font-bold text-blue-800 flex items-center gap-2"><Truck size={18}/> En Ruta</h3>
              <span className="bg-blue-200 text-blue-800 text-xs font-bold px-2 py-1 rounded-full">{enRuta.length}</span>
            </div>
            <div className="p-4 flex flex-col gap-3 min-h-[300px]">
               {enRuta.map(p => (
                  <div key={p.id} className="bg-white border border-blue-200 p-4 rounded-lg shadow-sm border-l-4 border-l-blue-500">
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <p className="font-bold text-gray-800 uppercase">{p.cliente.nombre}</p>
                        <p className="text-xs text-gray-500 line-clamp-1">{p.cliente.direccion}</p>
                      </div>
                      <span className="bg-gray-100 text-xs px-2 py-1 rounded font-bold">{p.cantidadSolicitada} Und</span>
                    </div>
                    {/* BOTÓN PARA ABRIR MODAL DE CIERRE */}
                    <button onClick={() => handleCancelarPedido(p.id)} className="px-3 py-2 text-red-600 hover:bg-red-50 rounded border border-red-200" title="Cancelar Pedido">
                        <XCircle size={16}/>
                      </button>
                    <button onClick={() => abrirModalCierre(p)} className="w-full flex items-center justify-center gap-2 bg-green-600 text-white py-2 rounded text-sm font-medium hover:bg-green-700">
                      <Check size={16}/> Finalizar Entrega
                    </button>
                  </div>
               ))}
            </div>
          </div>

          {/* COMPLETADOS */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="bg-green-50 px-4 py-3 border-b border-green-100 flex justify-between items-center">
              <h3 className="font-bold text-green-800 flex items-center gap-2"><CheckCircle size={18}/> Completados</h3>
              <span className="bg-green-200 text-green-800 text-xs font-bold px-2 py-1 rounded-full">{completados.length}</span>
            </div>
            <div className="p-4 flex flex-col gap-3 min-h-[300px]">
               {completados.map(p => (
                  <div key={p.id} className="bg-gray-50 border border-gray-200 p-3 rounded-lg flex justify-between items-center opacity-75">
                     <p className="font-bold text-gray-700 uppercase text-xs">{p.cliente.nombre}</p>
                     <span className="text-xs font-bold text-green-700 bg-green-100 px-2 py-1 rounded">{p.metodoPago || 'Pagado'}</span>
                  </div>
               ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL PRINCIPAL (NUEVO/EDITAR) */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="font-bold text-lg text-gray-800">
                {pedidoEditandoId ? 'Editar Pedido' : 'Registrar Pedido Rápido'}
              </h3>
              <button onClick={() => { setIsModalOpen(false); limpiarSeleccion(); }} className="text-gray-400 hover:text-gray-600">&times;</button>
            </div>
            
            <div className="p-6 space-y-4">
              <div className="relative">
                <label className="block text-sm font-medium text-gray-700 mb-1">Cliente</label>
                
                {clienteSeleccionado ? (
                  <div className="flex items-center justify-between bg-blue-50 border border-blue-200 p-3 rounded-lg">
                    <div>
                      <p className="font-bold text-blue-900">{clienteSeleccionado.nombre}</p>
                      <p className="text-xs text-blue-700">{clienteSeleccionado.direccion}</p>
                      {clienteSeleccionado.bidonesPrestados > 0 && (
                        <p className="text-xs font-bold text-red-600 mt-1">⚠️ DEBE {clienteSeleccionado.bidonesPrestados} BIDONES</p>
                      )}
                    </div>
                    {!pedidoEditandoId && (
                      <button onClick={limpiarSeleccion} className="text-blue-500 hover:text-blue-700 text-sm font-medium">Cambiar</button>
                    )}
                  </div>
                ) : isCreatingCliente ? (
                  <div className="bg-gray-50 border border-gray-200 p-4 rounded-lg space-y-3 animate-in fade-in">
                    <div>
                      <label className="text-xs font-medium text-gray-500">Nombre (Nuevo)</label>
                      <p className="font-bold text-gray-800">{searchTerm}</p>
                    </div>
                    <div>
                      <input type="text" placeholder="Dirección de entrega..." className="w-full border border-gray-300 p-2 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 text-sm"
                        value={nuevoClienteForm.direccion} onChange={e => setNuevoClienteForm({...nuevoClienteForm, direccion: e.target.value})} />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input type="text" placeholder="Teléfono..." className="w-full border border-gray-300 p-2 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 text-sm"
                        value={nuevoClienteForm.telefono} onChange={e => setNuevoClienteForm({...nuevoClienteForm, telefono: e.target.value})} />
                      <select className="w-full border border-gray-300 p-2 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 text-sm bg-white"
                        value={nuevoClienteForm.tipo} onChange={e => setNuevoClienteForm({...nuevoClienteForm, tipo: e.target.value})}>
                        <option value="Hogar">Hogar</option>
                        <option value="Empresa">Empresa</option>
                      </select>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button onClick={() => setIsCreatingCliente(false)} className="flex-1 bg-white border border-gray-300 text-gray-600 py-1.5 rounded text-sm hover:bg-gray-100 font-medium">Cancelar</button>
                      <button onClick={handleCrearClienteRapido} className="flex-1 bg-green-600 text-white py-1.5 rounded text-sm hover:bg-green-700 font-medium">Guardar y Seleccionar</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="absolute inset-y-0 left-0 top-6 pl-3 flex items-center pointer-events-none">
                      <Search size={18} className="text-gray-400" />
                    </div>
                    <input
                      type="text"
                      placeholder="Nombre o teléfono (Ej: Delia...)"
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-800"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                    
                    {searchTerm.length >= 2 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg">
                        {clientesEncontrados.map(cliente => (
                          <div key={cliente.id} onClick={() => seleccionarCliente(cliente)} className="p-3 hover:bg-gray-50 cursor-pointer border-b border-gray-100 last:border-0">
                            <p className="font-medium text-gray-800">{cliente.nombre}</p>
                            <p className="text-xs text-gray-500">{cliente.telefono} - {cliente.direccion}</p>
                          </div>
                        ))}
                        <div onClick={() => setIsCreatingCliente(true)} className="p-3 bg-gray-50 text-blue-600 font-medium cursor-pointer hover:bg-blue-100 flex items-center gap-2 rounded-b-lg transition-colors">
                          <UserPlus size={16}/> Registrar "{searchTerm}" como nuevo cliente
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Bidones Solicitados</label>
                  <input 
                    type="number" 
                    value={cantidadSolicitada}
                    onChange={(e) => setCantidadSolicitada(e.target.value)}
                    className="w-full border border-gray-300 p-2.5 rounded-lg text-center font-bold" 
                    min="1"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Precio Unit. (S/)</label>
                  <input 
                    type="number" 
                    value={precioUnitario}
                    onChange={(e) => setPrecioUnitario(e.target.value)}
                    step="0.10" 
                    className="w-full border border-gray-300 p-2.5 rounded-lg text-center font-bold" 
                  />
                </div>
              </div>

              <button 
                onClick={handleGuardarPedido}
                disabled={!clienteSeleccionado}
                className="w-full bg-blue-800 text-white font-medium py-3 rounded-lg hover:bg-blue-900 transition-colors mt-4 disabled:bg-gray-300 disabled:cursor-not-allowed"
              >
                {pedidoEditandoId ? 'Guardar Cambios' : 'Generar Pedido'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CIERRE DE PEDIDO (MATEMÁTICA Y CONCILIACIÓN) */}
      {isCierreModalOpen && pedidoACerrar && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="font-bold text-lg text-gray-800">Finalizar Entrega</h3>
              <button onClick={() => setIsCierreModalOpen(false)} className="text-gray-400 hover:text-gray-600">&times;</button>
            </div>
            
            <div className="p-6 space-y-4">
              <div className="bg-blue-50 p-3 rounded-lg border border-blue-100">
                <p className="font-bold text-blue-900 uppercase">{pedidoACerrar.cliente.nombre}</p>
                <p className="text-sm text-blue-700">Pedido Original: <b>{pedidoACerrar.cantidadSolicitada} bidones</b> a S/ {pedidoACerrar.precioUnitarioRecarga}</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Bidones Entregados</label>
                  <input type="number" value={cierreForm.entregados} onChange={(e) => setCierreForm({...cierreForm, entregados: e.target.value})} className="w-full border border-gray-300 p-2.5 rounded-lg text-center font-bold" min="0"/>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Vacíos Devueltos</label>
                  <input type="number" value={cierreForm.devueltos} onChange={(e) => setCierreForm({...cierreForm, devueltos: e.target.value})} className="w-full border border-gray-300 p-2.5 rounded-lg text-center font-bold" min="0"/>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nuevos Vendidos (S/ 30)</label>
                  <input type="number" value={cierreForm.nuevosVendidos} onChange={(e) => setCierreForm({...cierreForm, nuevosVendidos: e.target.value})} className="w-full border border-green-300 bg-green-50 p-2.5 rounded-lg text-center font-bold text-green-700" min="0"/>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Método de Pago</label>
                  <select value={cierreForm.metodoPago} onChange={(e) => setCierreForm({...cierreForm, metodoPago: e.target.value})} className="w-full border border-gray-300 p-2.5 rounded-lg bg-white font-medium">
                    <option value="Efectivo">Efectivo</option>
                    <option value="Yape">Yape</option>
                    <option value="Transferencia">Transferencia</option>
                  </select>
                </div>
              </div>

              {cierreForm.metodoPago === 'Yape' && (
                <div className="bg-purple-50 p-4 rounded-xl border border-purple-200 mt-4 animate-in fade-in">
                  <label className="block text-sm font-bold text-purple-900 mb-2">Selecciona el Yape detectado:</label>
                  {yapePendientes.length === 0 ? (
                    <p className="text-sm text-purple-700 italic">No hay pagos nuevos sin asignar.</p>
                  ) : (
                    <select 
                      value={pagoYapeId} 
                      onChange={(e) => setPagoYapeId(e.target.value)}
                      className="w-full border border-purple-300 p-2.5 rounded-lg bg-white text-sm focus:ring-2 focus:ring-purple-500"
                    >
                      {yapePendientes.map(y => (
                        <option key={y.id} value={y.id}>
                          S/ {Number(y.monto).toFixed(2)} - {y.remitente || 'Anónimo'} ({new Date(y.fechaHora).toLocaleTimeString()})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* PANEL DE RESULTADOS EN VIVO */}
              <div className="bg-gray-50 p-4 rounded-xl border border-gray-200 mt-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Recargas ({recargasCobradas}):</span>
                  <span className="font-medium">S/ {(recargasCobradas * precioRecarga).toFixed(2)}</span>
                </div>
                {nuevosNum > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Envases Nuevos ({nuevosNum}):</span>
                    <span className="font-medium">S/ {(nuevosNum * Number(cierreForm.precioNuevo)).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-lg font-bold pt-2 border-t border-gray-200">
                  <span className="text-gray-800">Total a Cobrar:</span>
                  <span className="text-green-600">S/ {totalSoles.toFixed(2)}</span>
                </div>
                
                {deudaGenerada !== 0 && (
                  <div className={`mt-2 p-2 rounded text-sm font-bold text-center ${deudaGenerada > 0 ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                    {deudaGenerada > 0 ? `⚠️ EL CLIENTE QUEDARÁ DEBIENDO ${deudaGenerada} ENVASE(S)` : `⚠️ EL CLIENTE ENTREGÓ ${Math.abs(deudaGenerada)} ENVASE(S) DE MÁS`}
                  </div>
                )}
              </div>

              <button onClick={handleCompletarPedido} className="w-full bg-green-600 text-white font-bold py-3 rounded-xl hover:bg-green-700 transition-colors mt-2">
                Confirmar y Cerrar Pedido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}