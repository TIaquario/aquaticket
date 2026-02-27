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
type PdvView = 'venda' | 'catalogo' | 'operacao';
const card = 'bg-white rounded-xl border border-slate-200 shadow-sm p-5';
const input = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-slate-700 mb-1';

function App() {
  const { token, user, logout } = useAuth();
  const isCashier = user?.role === 'CASHIER';
  const canReprint = hasPdvPermission(user?.role ?? null, 'pdv.reprint');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [printData, setPrintData] = useState<{ tickets: GeneratedTicket[]; orderId: string } | null>(null);
  const [vendasPausadas, setVendasPausadas] = useState(false);
  const [caixaAberto, setCaixaAberto] = useState(false);
  const [showUltimasVendas, setShowUltimasVendas] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string>('PIX');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('TODAS');
  const [ticketCodeInput, setTicketCodeInput] = useState('');
  const [ticketCodeFeedback, setTicketCodeFeedback] = useState<string | null>(null);
  const [criticalNotice, setCriticalNotice] = useState<string | null>(null);
  const [criticalHot, setCriticalHot] = useState(false);
  const [pdvAlerted, setPdvAlerted] = useState<Record<string, boolean>>({});
  const [sessionExpired, setSessionExpired] = useState(false);
  const [activeView, setActiveView] = useState<PdvView>('venda');
  const [operatorCompactMode, setOperatorCompactMode] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const pdvAlertedRef = useRef<Record<string, boolean>>({});
  const printModalRef = useRef<PrintModalRef>(null);
  const ticketCodeInputRef = useRef<HTMLInputElement | null>(null);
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
        if (!isCashier) {
          const response = await fetch('http://localhost:3000/dashboard/metrics', {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });
          if (response.ok) {
            const data = await response.json();
            setVendasPausadas(!!data.vendasPausadas);
          } else if (response.status === 401) {
            setSessionExpired(true);
            logout();
            return;
          } else {
            setVendasPausadas(false);
          }
        } else {
          // Caixa não consulta endpoint administrativo para evitar 403/404 no console
          setVendasPausadas(false);
        }

        const caixaResponse = await fetch('http://localhost:3000/caixa/status', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (caixaResponse.ok) {
          const caixaData = await caixaResponse.json();
          setCaixaAberto(!!caixaData?.isOpen);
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
  }, [token, triggerCriticalNotice, logout, isCashier]);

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
  const lowStockCount = useMemo(
    () => (filteredTickets || []).filter((ticket) => (ticket.stock || 0) <= 10).length,
    [filteredTickets]
  );
  const selectedTicket = useMemo(() => {
    if (!selectedTicketId) return null;
    return (availableTickets || []).find((ticket) => ticket.id === selectedTicketId) || null;
  }, [availableTickets, selectedTicketId]);
  const ticketByCode = useMemo(() => {
    const map = new Map<string, Ticket>();
    (availableTickets || []).forEach((ticket) => {
      const code = String(ticket.code || '').trim().toUpperCase();
      if (code) map.set(code, ticket);
    });
    return map;
  }, [availableTickets]);
  const canSell = hasPdvPermission(user?.role ?? null, 'pdv.sell');
  const effectiveCompactMode = isCashier ? true : operatorCompactMode;
  const paymentSelectDisabled =
    cart.length === 0 ||
    createOrderMutation.isPending ||
    checkoutInFlightRef.current ||
    paymentFinalizeInFlightRef.current;
  const paymentSelectDisabledReason =
    createOrderMutation.isPending || checkoutInFlightRef.current || paymentFinalizeInFlightRef.current
        ? 'Processando venda. Aguarde para alterar o pagamento.'
        : cart.length === 0
          ? 'Adicione itens ao carrinho para escolher o pagamento.'
          : null;
  const canChangePaymentByShortcut = !paymentSelectDisabled && activeView === 'venda' && !showPaymentModal;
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

  const focusTicketCodeInput = useCallback(() => {
    if (!isCashier) return;
    if (activeView !== 'venda') return;
    if (showPaymentModal) return;
    const input = ticketCodeInputRef.current;
    if (!input) return;
    window.requestAnimationFrame(() => {
      input.focus();
    });
  }, [isCashier, activeView, showPaymentModal]);

  const addToCart = useCallback((ticket: Ticket) => {
    setSelectedTicketId(ticket.id);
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

  const playFeedbackTone = useCallback((type: 'ok' | 'error') => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const gain = audioCtx.createGain();
      gain.connect(audioCtx.destination);
      gain.gain.value = 0.03;

      const createTone = (freq: number, start: number, duration: number) => {
        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(gain);
        osc.start(audioCtx.currentTime + start);
        osc.stop(audioCtx.currentTime + start + duration);
      };

      if (type === 'ok') {
        createTone(940, 0, 0.06);
      } else {
        createTone(420, 0, 0.05);
        createTone(320, 0.06, 0.07);
      }
    } catch {
      // browser can block autoplay sound
    }
  }, []);

  const parseTicketCodeInput = useCallback((raw: string): { code: string; quantity: number } | null => {
    const value = raw.trim().toUpperCase();
    if (!value) return null;

    const parts = value.split('*').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 1) return { code: parts[0], quantity: 1 };
    if (parts.length !== 2) return null;

    const maybeQtyFirst = Number(parts[0]);
    const maybeQtyLast = Number(parts[1]);
    if (Number.isInteger(maybeQtyLast) && maybeQtyLast > 0) {
      return { code: parts[0], quantity: maybeQtyLast };
    }
    if (Number.isInteger(maybeQtyFirst) && maybeQtyFirst > 0) {
      return { code: parts[1], quantity: maybeQtyFirst };
    }
    return null;
  }, []);

  const clearCurrentSale = useCallback((feedback?: string) => {
    setCart([]);
    setSelectedTicketId(null);
    setTicketCodeInput('');
    if (feedback) {
      setTicketCodeFeedback(feedback);
    } else {
      setTicketCodeFeedback(null);
    }
    focusTicketCodeInput();
  }, [focusTicketCodeInput]);

  const addByTicketCode = useCallback(() => {
    const parsed = parseTicketCodeInput(ticketCodeInput);
    if (!parsed) {
      setTicketCodeFeedback('Formato invalido. Use CODIGO ou CODIGO*QTD (ex: 8163*3).');
      playFeedbackTone('error');
      return false;
    }

    const { code, quantity } = parsed;
    const found = ticketByCode.get(code);
    if (!found) {
      setTicketCodeFeedback(`Codigo "${code}" nao encontrado.`);
      playFeedbackTone('error');
      return false;
    }

    if (vendasPausadas) {
      setTicketCodeFeedback('Vendas pausadas no momento.');
      playFeedbackTone('error');
      return false;
    }

    if (!caixaAberto) {
      setTicketCodeFeedback('Caixa fechado. Abra o caixa para vender.');
      playFeedbackTone('error');
      return false;
    }

    if (!canSell) {
      setTicketCodeFeedback(pdvPermissionDeniedMessage('pdv.sell'));
      playFeedbackTone('error');
      return false;
    }

    const inCart = cart.find((item) => item.id === found.id);
    const maxPerOrder = found.maxPerOrder || Number.MAX_SAFE_INTEGER;
    const currentQty = inCart?.quantity || 0;
    const availableToAdd = Math.max(0, maxPerOrder - currentQty);
    if (availableToAdd <= 0) {
      setTicketCodeFeedback(`Limite por pedido atingido para ${found.name}.`);
      playFeedbackTone('error');
      return false;
    }

    const qtyToAdd = Math.min(quantity, availableToAdd);
    setCart((currentCart) => {
      const existingItem = currentCart.find((item) => item.id === found.id);
      if (existingItem) {
        return currentCart.map((item) =>
          item.id === found.id ? { ...item, quantity: item.quantity + qtyToAdd } : item
        );
      }
      return [...currentCart, { ...found, quantity: qtyToAdd }];
    });
    setSelectedTicketId(found.id);
    setTicketCodeInput('');
    setTicketCodeFeedback(
      qtyToAdd < quantity
        ? `${found.name}: adicionados ${qtyToAdd}. Limite por pedido atingido.`
        : `${found.name}: ${qtyToAdd} ingresso(s) adicionado(s).`
    );
    playFeedbackTone('ok');
    focusTicketCodeInput();
    return true;
  }, [ticketCodeInput, ticketByCode, vendasPausadas, caixaAberto, canSell, cart, focusTicketCodeInput, parseTicketCodeInput, playFeedbackTone]);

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
      showPaymentModal ||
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
      checkoutInFlightRef.current = false;
      return;
    }
    if (!caixaAberto) {
      triggerCriticalNotice('caixa_fechado', 'Caixa fechado detectado no PDV.');
      alert('Caixa fechado. Abra o caixa em "Fechamento de Caixa" antes de vender.');
      window.location.href = '/fechamento-caixa';
      checkoutInFlightRef.current = false;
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
          clearCurrentSale('Venda finalizada com sucesso.');
          playFeedbackTone('ok');
          checkoutInFlightRef.current = false;
        },
        onError: (error: any) => {
          console.error('Falha ao criar venda:', error);
          playFeedbackTone('error');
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
  }, [cart, createOrderMutation, user, paymentMethod, token, caixaAberto, triggerCriticalNotice, showPaymentModal, clearCurrentSale, playFeedbackTone]);

  // Callback quando pagamento e aprovado
  const handlePaymentSuccess = useCallback((transactionId: string) => {
    if (!transactionId || handledPaymentTransactionsRef.current.has(transactionId) || paymentFinalizeInFlightRef.current) {
      return;
    }
    paymentFinalizeInFlightRef.current = true;
    handledPaymentTransactionsRef.current.add(transactionId);

    if (!user) {
      paymentFinalizeInFlightRef.current = false;
      focusTicketCodeInput();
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
        clearCurrentSale('Venda finalizada com sucesso.');
        setShowPaymentModal(false);
        setPendingOrderId('');
        playFeedbackTone('ok');
        paymentFinalizeInFlightRef.current = false;
      },
      onError: (error: any) => {
        console.error('Falha ao criar venda apos pagamento:', error);
        setShowPaymentModal(false);
        playFeedbackTone('error');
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
  }, [cart, user, paymentMethod, token, createOrderMutation, triggerCriticalNotice, caixaAberto, clearCurrentSale, playFeedbackTone]);

  // Callback quando pagamento e cancelado
  const handlePaymentCancel = useCallback(() => {
    setShowPaymentModal(false);
    setPendingOrderId('');
    paymentFinalizeInFlightRef.current = false;
    focusTicketCodeInput();
  }, [focusTicketCodeInput]);

  const handleCancelSaleBeforePayment = useCallback(() => {
    if (cart.length === 0) return;
    const confirmed = window.confirm('Cancelar a venda atual e limpar o carrinho?');
    if (!confirmed) return;
    clearCurrentSale('Venda cancelada antes do pagamento.');
    playFeedbackTone('error');
  }, [cart.length, clearCurrentSale, playFeedbackTone]);

  useEffect(() => {
    focusTicketCodeInput();
  }, [focusTicketCodeInput, cart.length, selectedCategory, paymentMethod]);

  useEffect(() => {
    if (cart.length === 0 && selectedTicketId) {
      setSelectedTicketId(null);
    }
  }, [cart.length, selectedTicketId]);

  useEffect(() => {
    if (isCashier && activeView === 'operacao') {
      setActiveView('venda');
    }
  }, [isCashier, activeView]);

  useEffect(() => {
    if (isCashier && !operatorCompactMode) {
      setOperatorCompactMode(true);
    }
  }, [isCashier, operatorCompactMode]);

  useHotkeys('f1', () => filteredTickets && filteredTickets[0] && addToCart(filteredTickets[0]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[0] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys('f2', () => filteredTickets && filteredTickets[1] && addToCart(filteredTickets[1]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[1] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys('f3', () => filteredTickets && filteredTickets[2] && addToCart(filteredTickets[2]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[2] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys('f4', () => filteredTickets && filteredTickets[3] && addToCart(filteredTickets[3]), { preventDefault: true, enabled: !!filteredTickets && !!filteredTickets[3] && !checkoutInFlightRef.current && !paymentFinalizeInFlightRef.current }, [addToCart, filteredTickets]);
  useHotkeys(
    'alt+1,ctrl+1,f9',
    () => setPaymentMethod('PIX'),
    { preventDefault: true, enabled: canChangePaymentByShortcut, enableOnFormTags: true },
    [canChangePaymentByShortcut]
  );
  useHotkeys(
    'alt+2,ctrl+2,f10',
    () => setPaymentMethod('DINHEIRO'),
    { preventDefault: true, enabled: canChangePaymentByShortcut, enableOnFormTags: true },
    [canChangePaymentByShortcut]
  );
  useHotkeys(
    'alt+3,ctrl+3,f11',
    () => setPaymentMethod('CREDITO'),
    { preventDefault: true, enabled: canChangePaymentByShortcut, enableOnFormTags: true },
    [canChangePaymentByShortcut]
  );
  useHotkeys(
    'alt+4,ctrl+4,f12',
    () => setPaymentMethod('DEBITO'),
    { preventDefault: true, enabled: canChangePaymentByShortcut, enableOnFormTags: true },
    [canChangePaymentByShortcut]
  );
  useHotkeys(
    'f8,ctrl+enter',
    handleCheckout,
    {
      preventDefault: true,
      enableOnFormTags: true,
      enabled:
        cart.length > 0 &&
        !createOrderMutation.isPending &&
        !checkoutInFlightRef.current &&
        !paymentFinalizeInFlightRef.current &&
        !showPaymentModal &&
        caixaAberto &&
        canSell,
    },
    [handleCheckout, cart.length, createOrderMutation.isPending, caixaAberto, canSell, showPaymentModal]
  );
  useHotkeys(
    'esc',
    () => {
      if (showPaymentModal || cart.length === 0) return;
      const targetTicketId = selectedTicketId || cart[cart.length - 1]?.id;
      if (!targetTicketId) return;
      removeFromCart(targetTicketId);
      setTicketCodeFeedback('Item removido da venda.');
      playFeedbackTone('error');
      focusTicketCodeInput();
    },
    {
      preventDefault: true,
      enableOnFormTags: true,
      enabled:
        activeView === 'venda' &&
        cart.length > 0 &&
        !createOrderMutation.isPending &&
        !checkoutInFlightRef.current &&
        !paymentFinalizeInFlightRef.current,
    },
    [activeView, cart, selectedTicketId, createOrderMutation.isPending, showPaymentModal, removeFromCart, playFeedbackTone, focusTicketCodeInput]
  );
  useHotkeys(
    'ctrl+backspace',
    () => {
      if (showPaymentModal || cart.length === 0) return;
      clearCurrentSale('Venda limpa por atalho.');
      playFeedbackTone('error');
    },
    {
      preventDefault: true,
      enableOnFormTags: true,
      enabled:
        activeView === 'venda' &&
        cart.length > 0 &&
        !createOrderMutation.isPending &&
        !checkoutInFlightRef.current &&
        !paymentFinalizeInFlightRef.current,
    },
    [activeView, cart.length, createOrderMutation.isPending, showPaymentModal, clearCurrentSale, playFeedbackTone]
  );

  return (
    <div className="min-h-screen bg-slate-50 p-3 md:p-4 space-y-3">
      {sessionExpired && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800">
          Sessao expirada. Faca login novamente.
        </div>
      )}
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

      <section className="max-w-7xl mx-auto">
        <div className="mb-1">
          <h1 className="text-base font-bold tracking-wide text-slate-800">PDV Bilheteria</h1>
          {!effectiveCompactMode && <p className="text-[11px] text-slate-500">Operacao rapida de caixa</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'venda', label: 'Operacao de Venda' },
            { id: 'catalogo', label: 'Catalogo' },
            { id: 'operacao', label: 'Monitor Operacional' },
          ]
            .filter((view) => !(isCashier && view.id === 'operacao'))
            .map((view) => (
            <button
              key={view.id}
              onClick={() => setActiveView(view.id as PdvView)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                activeView === view.id
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {view.label}
            </button>
          ))}
          {canReprint && (
            <button
              onClick={() => setShowUltimasVendas(true)}
              className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold border bg-slate-800 text-white border-slate-800 hover:bg-slate-700"
            >
              Ultimas Vendas
            </button>
          )}
          {!isCashier && (
            <button
              type="button"
              onClick={() => setOperatorCompactMode((v) => !v)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              title="Alternar visual compacto para operador"
            >
              {operatorCompactMode ? 'Modo compacto: ON' : 'Modo compacto: OFF'}
            </button>
          )}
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
      </section>

      {activeView === 'venda' && (
      <main className="max-w-7xl mx-auto">
        <div className="max-w-7xl mx-auto grid grid-cols-1 xl:grid-cols-3 gap-3">
          <div className={`${card} !p-3 xl:col-span-2`}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Venda rapida por codigo</h2>
            </div>
            <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_auto]">
                <input
                  ref={ticketCodeInputRef}
                  type="text"
                  value={ticketCodeInput}
                  onChange={(e) => {
                    setTicketCodeInput(e.target.value);
                    if (ticketCodeFeedback) setTicketCodeFeedback(null);
                  }}
                  onBlur={() => {
                    window.setTimeout(() => {
                      const active = document.activeElement as HTMLElement | null;
                      if (!active || active === document.body) {
                        focusTicketCodeInput();
                      }
                    }, 60);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    if (ticketCodeInput.trim()) {
                      addByTicketCode();
                      return;
                    }
                    if (!finalizeDisabled) handleCheckout();
                  }}
                  placeholder="Digite o codigo do ingresso e pressione Enter"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={addByTicketCode}
                  className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                >
                  Adicionar por codigo
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-600">
                Enter com codigo: adiciona ingresso. Enter com campo vazio: finaliza venda.
              </p>
              {ticketCodeFeedback && (
                <p className="mt-1 text-xs font-semibold text-slate-800">{ticketCodeFeedback}</p>
              )}
            </div>
            <div className="mb-2 grid grid-cols-1 gap-2 lg:grid-cols-3">
              {cart.length > 0 && !effectiveCompactMode && (
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Selecionado</p>
                {!selectedTicket ? (
                  <p className="mt-2 text-sm text-slate-500">Digite o codigo para selecionar.</p>
                ) : (
                  <div className="mt-1.5 flex items-start gap-2">
                    <div className="h-14 w-20 overflow-hidden rounded border border-slate-200 bg-slate-50">
                      {selectedTicket.imageUrl ? (
                        <img
                          src={selectedTicket.imageUrl}
                          alt={selectedTicket.name}
                          className={`h-full w-full ${selectedTicket.imageFit === 'COVER' ? 'object-cover' : 'object-contain'}`}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] font-semibold text-slate-400">
                          Sem imagem
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900">{selectedTicket.name}</p>
                      <p className="mt-0.5 text-xs font-semibold text-slate-700">
                        {selectedTicket.code || '-'} | R$ {selectedTicket.price.toFixed(2)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        Categoria: {(selectedTicket.category || 'Sem categoria').trim() || 'Sem categoria'}
                      </p>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => removeFromCart(selectedTicket.id)}
                          className="rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                          disabled={createOrderMutation.isPending || vendasPausadas}
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          onClick={() => addToCart(selectedTicket)}
                          className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                          disabled={createOrderMutation.isPending || vendasPausadas || !caixaAberto || !canSell}
                        >
                          +1
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              )}

              <div className={`rounded-xl border border-slate-200 bg-white p-2.5 ${cart.length > 0 && !effectiveCompactMode ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Ingressos adicionados</p>
                  <span className="text-xs font-semibold text-slate-600">{cart.length} item(ns)</span>
                </div>
                {cart.length === 0 ? (
                  <p className="text-sm text-slate-500">Carrinho vazio.</p>
                ) : (
                  <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                    {cart.map((item) => (
                      <div key={item.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
                        <div className="min-w-0 pr-2">
                          <div className="flex items-start gap-2">
                            <div className="h-12 w-16 shrink-0 overflow-hidden rounded border border-slate-200 bg-white">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className={`h-full w-full ${item.imageFit === 'COVER' ? 'object-cover' : 'object-contain'}`}
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-[9px] font-semibold text-slate-400">
                                  Sem img
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">{item.name}</p>
                              <p className="text-[11px] text-slate-600">
                                Cod: {item.code || '-'} | Cat: {(item.category || 'Sem categoria').trim() || 'Sem categoria'}
                              </p>
                              <p className="text-[11px] text-slate-600">
                                R$ {item.price.toFixed(2)} | Subtotal R$ {(item.price * item.quantity).toFixed(2)}
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.id)}
                            className="rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                            disabled={createOrderMutation.isPending || vendasPausadas}
                          >
                            -
                          </button>
                          <span className="w-8 text-center text-xs font-bold text-slate-900">{item.quantity}x</span>
                          <button
                            type="button"
                            onClick={() => addToCart(item)}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                            disabled={createOrderMutation.isPending || vendasPausadas || !caixaAberto || !canSell}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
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
          </div>

          <aside className={`${card} !p-3 xl:sticky xl:top-3 self-start`}>
            <div className="rounded-xl border border-slate-200 bg-white p-2">
              <div className="mb-2 grid grid-cols-2 gap-2 md:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <p className="text-[11px] uppercase tracking-wide text-slate-500">Itens</p>
                  <p className="text-sm font-bold text-slate-900">{cart.length}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <p className="text-[11px] uppercase tracking-wide text-slate-500">Entradas</p>
                  <p className="text-sm font-bold text-slate-900">{totalEntradas}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 md:col-span-2">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] uppercase tracking-wide text-slate-500">Total</p>
                    <p className="text-2xl font-bold text-slate-900">R$ {total.toFixed(2)}</p>
                  </div>
                </div>
              </div>
              <div className="mt-2">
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

              <div className="relative mt-2">
                <button
                  onClick={handleCheckout}
                  disabled={finalizeDisabled}
                  className="w-full bg-emerald-600 text-white font-semibold py-1.5 text-sm rounded-lg hover:bg-emerald-700 transition-colors duration-200 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {createOrderMutation.isPending ? 'Processando...' : !caixaAberto ? 'Caixa fechado' : vendasPausadas ? 'Vendas pausadas' : 'Finalizar venda'}
                </button>
                {finalizeDisabled && finalizeDisabledReason && (
                  <span className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                    {finalizeDisabledReason}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleCancelSaleBeforePayment}
                disabled={cart.length === 0 || createOrderMutation.isPending || checkoutInFlightRef.current || paymentFinalizeInFlightRef.current}
                className="mt-2 w-full rounded-lg border border-rose-300 bg-rose-50 py-1.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancelar venda
              </button>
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

      {activeView === 'catalogo' && (
      <main className="max-w-7xl mx-auto">
        <section className={card}>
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
              <button
                type="button"
                onClick={() => setActiveView('venda')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Voltar para venda
              </button>
            </div>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Itens visiveis</p>
              <p className="text-base font-bold text-slate-900">{filteredTickets?.length || 0}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Baixo estoque</p>
              <p className="text-base font-bold text-amber-700">{lowStockCount}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Categoria ativa</p>
              <p className="text-sm font-bold text-slate-900">
                {selectedCategory === 'TODAS' ? 'Todas' : selectedCategory}
              </p>
            </div>
          </div>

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
                    onClick={() => {
                      addToCart(ticket);
                      setActiveView('venda');
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-blue-300 hover:bg-blue-50 transition-colors flex flex-col gap-2 disabled:opacity-60 disabled:cursor-not-allowed shadow-sm"
                    disabled={createOrderMutation.isPending || vendasPausadas || reachedMax || !caixaAberto || !canSell}
                  >
                    <div className="h-20 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                      {ticket.imageUrl ? (
                        <img
                          src={ticket.imageUrl}
                          alt={ticket.name}
                          className={`h-full w-full ${ticket.imageFit === 'COVER' ? 'object-cover' : 'object-contain'}`}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-slate-400">
                          Sem imagem
                        </div>
                      )}
                    </div>
                    <div className="flex justify-between items-center w-full">
                      <span className="font-semibold text-slate-900">{ticket.name} - R$ {ticket.price.toFixed(2)}</span>
                      <span className="text-xs bg-slate-800 text-white font-bold px-2 py-1 rounded">F{index + 1}</span>
                    </div>
                    {ticket.code && (
                      <span className="text-xs bg-indigo-100 text-indigo-800 px-2 py-1 rounded self-start font-semibold">
                        Codigo: {ticket.code}
                      </span>
                    )}
                    <span className="text-xs bg-slate-100 text-slate-700 px-2 py-1 rounded self-start font-semibold">
                      {(ticket.category || 'Sem categoria').trim() || 'Sem categoria'}
                    </span>
                    {hasBatchPrice && (
                      <span className="text-xs bg-amber-100 text-amber-900 px-2 py-1 rounded self-start font-semibold">
                        Lote ativo: {ticket.activeBatchName} (de R$ {Number(ticket.basePrice).toFixed(2)})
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
        </section>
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


