import './index.css';
import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useCreateOrder } from './hooks/useCreateOrder';
import { useGetTickets } from './hooks/useGetTickets';
import type { Ticket } from './hooks/useGetTickets';
import { PrintModal } from './components/PrintModal';
import type { PrintModalRef } from './components/PrintModal';
import type { GeneratedTicket } from './hooks/useCreateOrder';
import { useAuth } from './contexts/AuthContext';
import UltimasVendas from './components/UltimasVendas';
import { PaymentPixModal } from './components/PaymentPixModal';
import { PaymentTefModal } from './components/PaymentTefModal';
import { hasPdvPermission, pdvPermissionDeniedMessage } from './security/pdvPermissions';

interface CartItem extends Ticket { quantity: number; }
type PdvView = 'venda' | 'operacao';
const card = 'bg-white rounded-xl border border-slate-200 shadow-sm p-5';
const input = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-slate-700 mb-1';

function App() {
  const { token, user, logout } = useAuth();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [printData, setPrintData] = useState<{ tickets: GeneratedTicket[]; orderId: string } | null>(null);
  const [vendasPausadas, setVendasPausadas] = useState(false);
  const [caixaAberto, setCaixaAberto] = useState(false);
  const [showUltimasVendas, setShowUltimasVendas] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string>('PIX');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('TODAS');
  const [criticalNotice, setCriticalNotice] = useState<string | null>(null);
  const [criticalHot, setCriticalHot] = useState(false);
  const [pdvAlerted, setPdvAlerted] = useState<Record<string, boolean>>({});
  const [sessionExpired, setSessionExpired] = useState(false);
  const [activeView, setActiveView] = useState<PdvView>('venda');
  const pdvAlertedRef = useRef<Record<string, boolean>>({});
  const printModalRef = useRef<PrintModalRef>(null);
  const checkoutInFlightRef = useRef(false);
  const paymentFinalizeInFlightRef = useRef(false);
  const handledPaymentTransactionsRef = useRef<Set<string>>(new Set());
  const pdvAlertStorageKey = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return `pdv_critical_alerted_${today}`;
  }, []);

  const createOrderMutation = useCreateOrder();
  const { data: availableTickets, isLoading: isLoadingTickets, error: ticketsError } = useGetTickets(token || undefined);

  useEffect(() => {
    if (printData && printModalRef.current) {
      printModalRef.current.handlePrint();
    }
  }, [printData]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(pdvAlertStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      pdvAlertedRef.current = parsed;
      setPdvAlerted(parsed);
    } catch {
      // ignore
    }
  }, [pdvAlertStorageKey]);

  useEffect(() => {
    pdvAlertedRef.current = pdvAlerted;
  }, [pdvAlerted]);

  useEffect(() => {
    try {
      localStorage.setItem(pdvAlertStorageKey, JSON.stringify(pdvAlerted));
    } catch {
      // ignore
    }
  }, [pdvAlerted, pdvAlertStorageKey]);

  const playSoftCriticalAlert = useCallback(() => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 720;
      gain.gain.value = 0.02;
      oscillator.connect(gain);
      gain.connect(audioCtx.destination);
      oscillator.start();
      oscillator.stop(audioCtx.currentTime + 0.12);
    } catch {
      // browser can block autoplay sound
    }
  }, []);

  const triggerCriticalNotice = useCallback(
    (code: string, text: string) => {
      if (pdvAlertedRef.current[code]) return;
      const next = { ...pdvAlertedRef.current, [code]: true };
      pdvAlertedRef.current = next;
      setPdvAlerted(next);
      setCriticalNotice(text);
      setCriticalHot(true);
      playSoftCriticalAlert();
      window.setTimeout(() => setCriticalHot(false), 8000);
    },
    [playSoftCriticalAlert]
  );

  useEffect(() => {
    const checkVendasStatus = async () => {
      try {
        const response = await fetch('http://localhost:3000/dashboard/metrics', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (response.ok) {
          const data = await response.json();
          setVendasPausadas(data.vendasPausadas);
        } else if (response.status === 401) {
          setSessionExpired(true);
          logout();
          return;
        } else {
          triggerCriticalNotice('dashboard_unavailable', 'Nao foi possivel validar status do dashboard.');
        }

        const caixaResponse = await fetch('http://localhost:3000/caixa/resumo', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (caixaResponse.ok) {
          setCaixaAberto(true);
          return;
        }

        if (caixaResponse.status === 409) {
          setCaixaAberto(false);
          return;
        }

        if (caixaResponse.status === 401) {
          setSessionExpired(true);
          logout();
          return;
        }

        setCaixaAberto(false);
        triggerCriticalNotice('caixa_status_error', 'Nao foi possivel validar status do caixa.');
      } catch (error) {
        console.error('Erro ao verificar status de vendas:', error);
        setCaixaAberto(false);
        triggerCriticalNotice('backend_unreachable', 'PDV sem conexao com o servidor. Revise rede e API.');
      }
    };

    if (token) {
      checkVendasStatus();
      const interval = setInterval(checkVendasStatus, 5000);
      return () => clearInterval(interval);
    }
  }, [token, triggerCriticalNotice, logout]);

  const total = cart.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const totalEntradas = cart.reduce((acc, item) => acc + item.quantity * item.ticketsPerUnit, 0);
  const ticketCategories = useMemo(() => {
    const set = new Set<string>();
    (availableTickets || []).forEach((ticket) => {
      const category = (ticket.category || 'Sem categoria').trim() || 'Sem categoria';
      set.add(category);
    });
    return ['TODAS', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'))];
  }, [availableTickets]);
  const filteredTickets = useMemo(
    () =>
      (availableTickets || []).filter((ticket) => {
        if (selectedCategory === 'TODAS') return true;
        const category = (ticket.category || 'Sem categoria').trim() || 'Sem categoria';
        return category === selectedCategory;
      }),
    [availableTickets, selectedCategory]
  );
  const canSell = hasPdvPermission(user?.role ?? null, 'pdv.sell');
  const paymentSelectDisabled =
    cart.length === 0 ||
    createOrderMutation.isPending ||
    checkoutInFlightRef.current ||
    paymentFinalizeInFlightRef.current ||
    vendasPausadas ||
    !caixaAberto ||
    !canSell;
  const paymentSelectDisabledReason = !caixaAberto
    ? 'Caixa fechado. Abra o caixa para selecionar o pagamento.'
    : !canSell
      ? pdvPermissionDeniedMessage('pdv.sell')
    : vendasPausadas
      ? 'Vendas pausadas. Pagamento temporariamente bloqueado.'
      : createOrderMutation.isPending || checkoutInFlightRef.current || paymentFinalizeInFlightRef.current
        ? 'Processando venda. Aguarde para alterar o pagamento.'
        : cart.length === 0
          ? 'Adicione itens ao carrinho para escolher o pagamento.'
          : null;
  const finalizeDisabled =
    cart.length === 0 ||
    createOrderMutation.isPending ||
    checkoutInFlightRef.current ||
    paymentFinalizeInFlightRef.current ||
    vendasPausadas ||
    !caixaAberto ||
    !canSell;
  const finalizeDisabledReason = !caixaAberto
    ? 'Caixa fechado. Abra o caixa antes de finalizar a venda.'
    : !canSell
      ? pdvPermissionDeniedMessage('pdv.sell')
    : vendasPausadas
      ? 'Vendas pausadas. Contate a administracao.'
      : createOrderMutation.isPending || checkoutInFlightRef.current || paymentFinalizeInFlightRef.current
        ? 'Processamento em andamento. Aguarde a conclusao.'
        : cart.length === 0
          ? 'Carrinho vazio. Adicione ingressos para finalizar.'
          : null;

  const addToCart = useCallback((ticket: Ticket) => {
    setCart((currentCart) => {
      const existingItem = currentCart.find((item) => item.id === ticket.id);
      const maxPerOrder = ticket.maxPerOrder || Number.MAX_SAFE_INTEGER;
      if (existingItem) {
        if (existingItem.quantity >= maxPerOrder) {
          return currentCart;
        }
        return currentCart.map((item) =>
          item.id === ticket.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...currentCart, { ...ticket, quantity: 1 }];
    });
  }, []);

  const removeFromCart = useCallback((ticketId: string) => {
    setCart((currentCart) => {
      const existingItem = currentCart.find((item) => item.id === ticketId);
      if (existingItem && existingItem.quantity > 1) {
        return currentCart.map((item) =>
          item.id === ticketId ? { ...item, quantity: item.quantity - 1 } : item
        );
      }
      return currentCart.filter((item) => item.id !== ticketId);
    });
  }, []);

  const handleCheckout = useCallback(() => {
    if (
      cart.length === 0 ||
      createOrderMutation.isPending ||
      checkoutInFlightRef.current ||
      paymentFinalizeInFlightRef.current ||
      !user
    ) {
      return;
    }
    checkoutInFlightRef.current = true;
    if (!hasPdvPermission(user.role, 'pdv.sell')) {
      alert(pdvPermissionDeniedMessage('pdv.sell'));
      return;
    }
    if (!caixaAberto) {
      triggerCriticalNotice('caixa_fechado', 'Caixa fechado detectado no PDV.');
      alert('Caixa fechado. Abra o caixa em "Fechamento de Caixa" antes de vender.');
      window.location.href = '/fechamento-caixa';
      return;
    }

    // Para dinheiro: cria pedido diretamente (pagamento ja confirmado)
    if (paymentMethod === 'DINHEIRO') {
      const payload = {
        userId: user.id,
        items: cart.map(({ id, quantity }) => ({ ticketId: id, quantity })),
        paymentMethod,
        token: token || undefined,
      };

      createOrderMutation.mutate(payload, {
        onSuccess: (data) => {
          console.log('Venda criada (DINHEIRO), acionando impressao:', data);
          setPrintData({ tickets: data.tickets, orderId: data.orderId });
          setCart([]);
          checkoutInFlightRef.current = false;
        },
        onError: (error: any) => {
          console.error('Falha ao criar venda:', error);
          if (error.response?.status === 403) {
            triggerCriticalNotice('vendas_pausadas', 'Vendas pausadas no servidor. Operacao bloqueada para o caixa.');
            alert('VENDAS PAUSADAS\n\nAs vendas estao temporariamente pausadas. Contate o gerente ou acesse o Dashboard para retomar as vendas.');
          } else if (error.response?.status === 409 && `${error.response?.data?.error || ''}`.toLowerCase().includes('caixa')) {
            triggerCriticalNotice('caixa_fechado', 'Caixa fechado detectado no PDV.');
            alert('Caixa fechado. Abra o caixa em "Fechar Caixa" antes de realizar vendas.');
          } else if (error.response?.data?.error) {
            alert(`Erro ao criar a venda:\n${error.response.data.error}`);
          } else {
            alert(`Erro ao criar a venda:\n${error.message}`);
          }
          checkoutInFlightRef.current = false;
        },
      });
      return;
    }

    // Para PIX/CREDITO/DEBITO: abre modal de pagamento antes
    const tempOrderId = `temp_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    setPendingOrderId(tempOrderId);
    setShowPaymentModal(true);
    checkoutInFlightRef.current = false;

    console.log(`[PDV] Abrindo modal de pagamento - Metodo: ${paymentMethod}, OrderID: ${tempOrderId}`);
  }, [cart, createOrderMutation, user, paymentMethod, token, caixaAberto, triggerCriticalNotice]);

  // Callback quando pagamento e aprovado
  const handlePaymentSuccess = useCallback((transactionId: string) => {
    if (!transactionId || handledPaymentTransactionsRef.current.has(transactionId) || paymentFinalizeInFlightRef.current) {
      return;
    }
    paymentFinalizeInFlightRef.current = true;
    handledPaymentTransactionsRef.current.add(transactionId);

    if (!user) {
      paymentFinalizeInFlightRef.current = false;
      return;
    }
    if (!hasPdvPermission(user.role, 'pdv.sell')) {
      setShowPaymentModal(false);
      alert(pdvPermissionDeniedMessage('pdv.sell'));
      paymentFinalizeInFlightRef.current = false;
      return;
    }
    if (!caixaAberto) {
      setShowPaymentModal(false);
      triggerCriticalNotice('caixa_fechado', 'Caixa fechado detectado no PDV.');
      alert('Caixa fechado. Abra o caixa antes de concluir a venda.');
      window.location.href = '/fechamento-caixa';
      paymentFinalizeInFlightRef.current = false;
      return;
    }

    const payload = {
      userId: user.id,
      items: cart.map(({ id, quantity }) => ({ ticketId: id, quantity })),
      paymentMethod,
      transactionId,
      token: token || undefined,
    };

    createOrderMutation.mutate(payload, {
      onSuccess: (data) => {
        console.log('Venda criada apos pagamento aprovado:', data);
        setPrintData({ tickets: data.tickets, orderId: data.orderId });
        setCart([]);
        setShowPaymentModal(false);
        setPendingOrderId('');
        paymentFinalizeInFlightRef.current = false;
      },
      onError: (error: any) => {
        console.error('Falha ao criar venda apos pagamento:', error);
        setShowPaymentModal(false);
        if (error.response?.status === 409 && `${error.response?.data?.error || ''}`.toLowerCase().includes('caixa')) {
          triggerCriticalNotice('caixa_fechado', 'Caixa fechado detectado no PDV.');
          alert('Caixa fechado. Abra o caixa em "Fechar Caixa" antes de realizar vendas.');
          paymentFinalizeInFlightRef.current = false;
          return;
        }
        handledPaymentTransactionsRef.current.delete(transactionId);
        paymentFinalizeInFlightRef.current = false;
        triggerCriticalNotice('finalizacao_falhou', 'Falha critica ao finalizar venda apos pagamento.');
        alert(`Erro ao finalizar venda:\n${error.response?.data?.error || error.message}`);
      },
    });
  }, [cart, user, paymentMethod, token, createOrderMutation, triggerCriticalNotice, caixaAberto]);

  // Callback quando pagamento e cancelado
  const handlePaymentCancel = useCallback(() => {
    setShowPaymentModal(false);
    setPendingOrderId('');
    paymentFinalizeInFlightRef.current = false;
  }, []);

  useHotkeys('f1', () => filteredTickets && filteredTickets[0] && addToCart(filteredTickets[0]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[0] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys('f2', () => filteredTickets && filteredTickets[1] && addToCart(filteredTickets[1]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[1] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys('f3', () => filteredTickets && filteredTickets[2] && addToCart(filteredTickets[2]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[2] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys('f4', () => filteredTickets && filteredTickets[3] && addToCart(filteredTickets[3]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[3] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys('f8', handleCheckout, { preventDefault: true, enabled: cart.length > 0 && !createOrderMutation.isPending && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current && caixaAberto && canSell }, [handleCheckout, cart.length, createOrderMutation.isPending, caixaAberto, canSell]);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      {sessionExpired && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800">
          Sessao expirada. Faca login novamente.
        </div>
      )}
      <div className={card}>
        <div className="max-w-7xl mx-auto flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700 text-xl">P</span>
            <div>
              <h1 className="text-xl font-bold text-slate-900">PDV Bilheteria</h1>
              <p className="text-sm text-slate-600">Venda presencial com controle de caixa</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowUltimasVendas(true)}
              className="px-4 py-2 rounded-lg text-sm font-semibold border bg-slate-800 text-white border-slate-800 hover:bg-slate-700"
            >
              Ultimas Vendas
            </button>

            {vendasPausadas && (
                <span className="text-xs px-2 py-1 rounded border border-red-300 bg-red-100 text-red-800 font-semibold">
                  Vendas pausadas
                </span>
              )}
            {!caixaAberto && (
              <span className="text-xs px-2 py-1 rounded border border-amber-300 bg-amber-100 text-amber-800 font-semibold">
                Caixa fechado
              </span>
            )}
          </div>
        </div>
      </div>

      {criticalNotice && (
        <div
          className={`rounded-lg border px-4 py-2 text-sm font-semibold transition-all ${
            criticalHot
              ? 'border-red-400 bg-red-50 text-red-900 animate-pulse'
              : 'border-red-300 bg-red-50 text-red-800'
          }`}
        >
          {`Alerta critico PDV: ${criticalNotice}`}
        </div>
      )}

      <section className={card}>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'venda', label: 'Operacao de Venda' },
            { id: 'operacao', label: 'Monitor Operacional' },
          ].map((view) => (
            <button
              key={view.id}
              onClick={() => setActiveView(view.id as PdvView)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border transition-all ${
                activeView === view.id
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {view.label}
            </button>
          ))}
        </div>
      </section>

      {activeView === 'venda' && (
      <main className="max-w-7xl mx-auto">
        <div className="max-w-7xl mx-auto grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className={`${card} xl:col-span-2`}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Catalogo de ingressos</h2>
              <div className="flex items-center gap-2">
                <select
                  className="border border-slate-300 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 bg-white"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                >
                  {ticketCategories.map((category) => (
                    <option key={category} value={category}>
                      {category === 'TODAS' ? 'Todas categorias' : category}
                    </option>
                  ))}
                </select>
                <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                  Atalhos F1-F4
                </span>
              </div>
            </div>
            {vendasPausadas && (
              <div className="mb-4 p-4 rounded-lg border border-red-300 bg-red-50 text-red-800 text-sm">
                <p className="font-semibold">Vendas temporariamente pausadas.</p>
                <p className="mt-1">
                  Contate o gerente ou acesse o Dashboard para retomar as vendas.
                </p>
              </div>
            )}
            {!caixaAberto && (
              <div className="mb-4 p-4 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-sm">
                <p className="font-semibold">Caixa fechado.</p>
                <p className="mt-1">Abra o caixa para habilitar a bilheteria.</p>
                <button
                  onClick={() => (window.location.href = '/fechamento-caixa')}
                  className="mt-3 px-3 py-2 rounded border border-amber-400 bg-white hover:bg-amber-100 font-semibold"
                >
                  Ir para abertura de caixa
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {isLoadingTickets && <p className="text-center text-slate-500">Carregando ingressos...</p>}
              {ticketsError && <p className="text-red-500 text-center">Erro ao carregar ingressos: {ticketsError.message}</p>}
              {filteredTickets?.map((ticket, index) => {
                const currentInCart = cart.find((item) => item.id === ticket.id)?.quantity || 0;
                const maxPerOrder = ticket.maxPerOrder || Number.MAX_SAFE_INTEGER;
                const reachedMax = currentInCart >= maxPerOrder;
                const hasBatchPrice =
                  typeof ticket.basePrice === 'number' &&
                  ticket.basePrice > 0 &&
                  ticket.basePrice !== ticket.price &&
                  !!ticket.activeBatchName;

                return (
                  <div key={ticket.id} className="relative group">
                    <button
                      onClick={() => addToCart(ticket)}
                      className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-blue-300 hover:bg-blue-50 transition-colors flex flex-col gap-2 disabled:opacity-60 disabled:cursor-not-allowed shadow-sm"
                      disabled={createOrderMutation.isPending || vendasPausadas || reachedMax || !caixaAberto || !canSell}
                    >
                      <div className="flex justify-between items-center w-full">
                        <span className="font-semibold text-slate-900">{ticket.name} - R$ {ticket.price.toFixed(2)}</span>
                        <span className="text-xs bg-slate-800 text-white font-bold px-2 py-1 rounded">F{index + 1}</span>
                      </div>
                      <span className="text-xs bg-slate-100 text-slate-700 px-2 py-1 rounded self-start font-semibold">
                        {(ticket.category || 'Sem categoria').trim() || 'Sem categoria'}
                      </span>
                      {hasBatchPrice && (
                        <span className="text-xs bg-amber-100 text-amber-900 px-2 py-1 rounded self-start font-semibold">
                          Lote ativo: {ticket.activeBatchName} (de R$ {Number(ticket.basePrice).toFixed(2)})
                        </span>
                      )}
                      {ticket.ticketsPerUnit > 1 && (
                        <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded self-start font-semibold">
                          {ticket.ticketsPerUnit} entradas por venda
                        </span>
                      )}
                      {ticket.maxPerOrder && ticket.maxPerOrder < 9999 && (
                        <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded self-start font-semibold">
                          Limite por pedido: {ticket.maxPerOrder}
                        </span>
                      )}
                    </button>
                    {reachedMax && (
                      <span className="pointer-events-none absolute -top-8 left-0 z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                        Limite maximo por pedido: {maxPerOrder}
                      </span>
                    )}
                  </div>
                );
              })}
              {!isLoadingTickets && !ticketsError && filteredTickets?.length === 0 && (
                <p className="col-span-2 text-center text-slate-500">Nenhum ingresso disponivel para a categoria selecionada.</p>
              )}
            </div>
          </div>

          <aside className={`${card} flex flex-col`}>
            <h2 className="text-lg font-semibold mb-4 text-slate-800">Resumo da venda</h2>
            <div className="flex-grow space-y-2 overflow-y-auto">
              {cart.length === 0 ? (
                <p className="text-slate-500 text-center mt-4">Carrinho vazio</p>
              ) : (
                cart.map((item) => {
                  const totalTickets = item.quantity * item.ticketsPerUnit;
                  const maxPerOrder = item.maxPerOrder || Number.MAX_SAFE_INTEGER;
                  const reachedMax = item.quantity >= maxPerOrder;
                  return (
                    <div key={item.id} className="flex justify-between items-center bg-slate-50 border border-slate-200 p-3 rounded-lg">
                      <div>
                        <p className="font-semibold">{item.name}</p>
                        <p className="text-sm text-slate-600">R$ {item.price.toFixed(2)}</p>
                        {item.ticketsPerUnit > 1 && (
                          <p className="text-xs text-blue-600 font-semibold">
                            {totalTickets} entrada{totalTickets > 1 ? 's' : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative group">
                          <button
                            onClick={() => addToCart(item)}
                            className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed"
                            disabled={createOrderMutation.isPending || vendasPausadas || !caixaAberto || reachedMax || !canSell}
                            aria-label="Adicionar unidade"
                          >
                            +
                          </button>
                          {reachedMax && (
                            <span className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                              Limite maximo: {maxPerOrder}
                            </span>
                          )}
                        </div>
                        <p className="font-semibold">{item.quantity}x</p>
                        <button
                          onClick={() => removeFromCart(item.id)}
                          className="px-2 py-1 rounded border border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
                          disabled={createOrderMutation.isPending || vendasPausadas}
                        >
                          -
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <div className="border-t border-slate-200 pt-4 mt-4">
              <div className="mb-3 grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-[11px] uppercase tracking-wide text-slate-500">Itens</p>
                  <p className="text-sm font-bold text-slate-900">{cart.length}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-[11px] uppercase tracking-wide text-slate-500">Entradas</p>
                  <p className="text-sm font-bold text-slate-900">{totalEntradas}</p>
                </div>
              </div>
              <div className="flex justify-between items-center text-2xl font-bold text-slate-900">
                <span>Total:</span>
                <span>R$ {total.toFixed(2)}</span>
              </div>

              <div className="mt-4">
                <label className={label}>Forma de Pagamento</label>
                <div className="relative group">
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className={input}
                    disabled={paymentSelectDisabled}
                  >
                    <option value="PIX">PIX</option>
                    <option value="DINHEIRO">DINHEIRO</option>
                    <option value="CREDITO">CREDITO</option>
                    <option value="DEBITO">DEBITO</option>
                  </select>
                  {paymentSelectDisabled && paymentSelectDisabledReason && (
                    <span className="pointer-events-none absolute -top-8 left-0 z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                      {paymentSelectDisabledReason}
                    </span>
                  )}
                </div>
              </div>

              <div className="relative group">
                <button
                  onClick={handleCheckout}
                  disabled={finalizeDisabled}
                  className="mt-4 w-full bg-emerald-600 text-white font-semibold py-3 rounded-lg hover:bg-emerald-700 transition-colors duration-200 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {createOrderMutation.isPending ? 'Processando...' : !caixaAberto ? 'Caixa fechado' : vendasPausadas ? 'Vendas pausadas' : 'Finalizar venda'}
                </button>
                {finalizeDisabled && finalizeDisabledReason && (
                  <span className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                    {finalizeDisabledReason}
                  </span>
                )}
              </div>
              {vendasPausadas && (
                <p className="text-red-600 text-sm mt-2 text-center font-semibold">
                  As vendas estao pausadas. Acesse o Dashboard para retomar.
                </p>
              )}
              {createOrderMutation.isError && !vendasPausadas && (
                <p className="text-red-500 text-sm mt-2">
                  Falha ao conectar. Tentando novamente... ({createOrderMutation.failureCount})
                </p>
              )}
            </div>
          </aside>
        </div>
      </main>
      )}

      {activeView === 'operacao' && (
      <main className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className={`${card} lg:col-span-2 space-y-4`}>
          <h2 className="text-lg font-semibold text-slate-900">Status do PDV</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">Caixa</p>
              <p className={`font-bold ${caixaAberto ? 'text-emerald-700' : 'text-amber-700'}`}>
                {caixaAberto ? 'Aberto' : 'Fechado'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">Vendas</p>
              <p className={`font-bold ${vendasPausadas ? 'text-rose-700' : 'text-emerald-700'}`}>
                {vendasPausadas ? 'Pausadas' : 'Ativas'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">Sessao</p>
              <p className={`font-bold ${sessionExpired ? 'text-rose-700' : 'text-blue-700'}`}>
                {sessionExpired ? 'Expirada' : 'Valida'}
              </p>
            </div>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
            <p className="font-semibold">Atalhos operacionais</p>
            <p className="mt-1">F1 a F4 adicionam ingressos do catalogo.</p>
            <p>F8 finaliza a venda quando o caixa estiver aberto.</p>
          </div>
        </section>

        <aside className={`${card} space-y-3`}>
          <h2 className="text-lg font-semibold text-slate-900">Acoes Rapidas</h2>
          <button
            onClick={() => setActiveView('venda')}
            className="w-full px-4 py-2 rounded-lg border border-blue-300 bg-blue-50 text-blue-800 font-semibold hover:bg-blue-100"
          >
            Voltar para venda
          </button>
          <button
            onClick={() => (window.location.href = '/fechamento-caixa')}
            className="w-full px-4 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100"
          >
            Abrir/Fechar caixa
          </button>
          <button
            onClick={() => setShowUltimasVendas(true)}
            className="w-full px-4 py-2 rounded-lg border border-slate-300 bg-slate-50 text-slate-800 font-semibold hover:bg-slate-100"
          >
            Ver ultimas vendas
          </button>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="text-slate-600">Ingressos ativos no catalogo</p>
            <p className="font-bold text-slate-900">{availableTickets?.length || 0}</p>
          </div>
        </aside>
      </main>
      )}

      {printData && (
        <PrintModal
          ref={printModalRef}
          tickets={printData.tickets}
          orderId={printData.orderId}
          onAfterPrint={() => setPrintData(null)}
        />
      )}

      {showUltimasVendas && (
        <UltimasVendas onClose={() => setShowUltimasVendas(false)} />
      )}

      {showPaymentModal && paymentMethod === 'PIX' && (
        <PaymentPixModal
          orderId={pendingOrderId}
          amount={total}
          onSuccess={handlePaymentSuccess}
          onCancel={handlePaymentCancel}
        />
      )}

      {showPaymentModal && (paymentMethod === 'CREDITO' || paymentMethod === 'DEBITO') && (
        <PaymentTefModal
          orderId={pendingOrderId}
          amount={total}
          method={paymentMethod as 'CREDITO' | 'DEBITO'}
          onSuccess={handlePaymentSuccess}
          onCancel={handlePaymentCancel}
        />
      )}
    </div>
  );
}

export default App;


