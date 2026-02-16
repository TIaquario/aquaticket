import './index.css';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useCreateOrder } from './hooks/useCreateOrder';
import { useGetTickets } from './hooks/useGetTickets';
import type { Ticket } from './hooks/useGetTickets';
import { PrintModal } from './components/PrintModal';
import type { PrintModalRef } from './components/PrintModal';
import type { GeneratedTicket } from './hooks/useCreateOrder';
import { Link } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import UltimasVendas from './components/UltimasVendas';
import { PaymentPixModal } from './components/PaymentPixModal';
import { PaymentTefModal } from './components/PaymentTefModal';

interface CartItem extends Ticket { quantity: number; }

function App() {
  const { token, user } = useAuth();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [printData, setPrintData] = useState<{ tickets: GeneratedTicket[]; orderId: string } | null>(null);
  const [vendasPausadas, setVendasPausadas] = useState(false);
  const [showUltimasVendas, setShowUltimasVendas] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string>('PIX');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string>('');
  const printModalRef = useRef<PrintModalRef>(null);
  
  const createOrderMutation = useCreateOrder();
  const { data: availableTickets, isLoading: isLoadingTickets, error: ticketsError } = useGetTickets(token || undefined);

  useEffect(() => {
    if (printData && printModalRef.current) {
      printModalRef.current.handlePrint();
    }
  }, [printData]);

  useEffect(() => {
    const checkVendasStatus = async () => {
      try {
        const response = await fetch('http://localhost:3000/dashboard/metrics', {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        if (response.ok) {
          const data = await response.json();
          setVendasPausadas(data.vendasPausadas);
        }
      } catch (error) {
        console.error('Erro ao verificar status de vendas:', error);
      }
    };

    if (token) {
      checkVendasStatus();
      const interval = setInterval(checkVendasStatus, 5000);
      return () => clearInterval(interval);
    }
  }, [token]);

  const total = cart.reduce((acc, item) => acc + item.price * item.quantity, 0);

  const addToCart = useCallback((ticket: Ticket) => {
    setCart((currentCart) => {
      const existingItem = currentCart.find((item) => item.id === ticket.id);
      if (existingItem) {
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
    if (cart.length === 0 || createOrderMutation.isPending || !user) return;

    // Para DINHEIRO: criar pedido diretamente (pagamento já confirmado)
    if (paymentMethod === 'DINHEIRO') {
      const payload = {
        userId: user.id,
        items: cart.map(({ id, quantity }) => ({ ticketId: id, quantity })),
        paymentMethod,
        token: token || undefined,
      };

      createOrderMutation.mutate(payload, {
        onSuccess: (data) => {
          console.log("Venda criada (DINHEIRO), acionando impressão:", data);
          setPrintData({ tickets: data.tickets, orderId: data.orderId });
          setCart([]);
        },
        onError: (error: any) => {
          console.error('Falha ao criar venda:', error);
          if (error.response?.status === 403) {
            alert('❌ VENDAS PAUSADAS\n\nAs vendas estão temporariamente pausadas. Contate o gerente ou acesse o Dashboard para retomar as vendas.');
          } else if (error.response?.data?.error) {
            alert(`Erro ao criar a venda:\n${error.response.data.error}`);
          } else {
            alert(`Erro ao criar a venda:\n${error.message}`);
          }
        }
      });
      return;
    }

    // Para PIX/CRÉDITO/DÉBITO: abrir modal de pagamento primeiro
    // Gerar orderId temporário
    const tempOrderId = `temp_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    setPendingOrderId(tempOrderId);
    setShowPaymentModal(true);
    
    console.log(`[PDV] Abrindo modal de pagamento - Método: ${paymentMethod}, OrderID: ${tempOrderId}`);
  }, [cart, createOrderMutation, user, paymentMethod, token]);

  // Callback quando pagamento é aprovado
  const handlePaymentSuccess = useCallback((transactionId: string) => {
    if (!user) return;

    const payload = {
      userId: user.id,
      items: cart.map(({ id, quantity }) => ({ ticketId: id, quantity })),
      paymentMethod,
      transactionId, // Enviar ID da transação aprovada
      token: token || undefined,
    };

    createOrderMutation.mutate(payload, {
      onSuccess: (data) => {
        console.log("Venda criada após pagamento aprovado:", data);
        setPrintData({ tickets: data.tickets, orderId: data.orderId });
        setCart([]);
        setShowPaymentModal(false);
        setPendingOrderId('');
      },
      onError: (error: any) => {
        console.error('Falha ao criar venda após pagamento:', error);
        setShowPaymentModal(false);
        alert(`Erro ao finalizar venda:\n${error.response?.data?.error || error.message}`);
      }
    });
  }, [cart, user, paymentMethod, token, createOrderMutation]);

  // Callback quando pagamento é cancelado
  const handlePaymentCancel = useCallback(() => {
    setShowPaymentModal(false);
    setPendingOrderId('');
  }, []);

  useHotkeys('f1', () => availableTickets && availableTickets[0] && addToCart(availableTickets[0]), { preventDefault: true, enabled: !!availableTickets && !!availableTickets[0] }, [addToCart, availableTickets]);
  useHotkeys('f2', () => availableTickets && availableTickets[1] && addToCart(availableTickets[1]), { preventDefault: true, enabled: !!availableTickets && !!availableTickets[1] }, [addToCart, availableTickets]);
  useHotkeys('f3', () => availableTickets && availableTickets[2] && addToCart(availableTickets[2]), { preventDefault: true, enabled: !!availableTickets && !!availableTickets[2] }, [addToCart, availableTickets]);
  useHotkeys('f4', () => availableTickets && availableTickets[3] && addToCart(availableTickets[3]), { preventDefault: true, enabled: !!availableTickets && !!availableTickets[3] }, [addToCart, availableTickets]);
  useHotkeys('f8', handleCheckout, { preventDefault: true, enabled: cart.length > 0 && !createOrderMutation.isPending }, [handleCheckout, cart.length, createOrderMutation.isPending]);
  
  return (
    <div className="bg-gray-100 min-h-screen flex flex-col font-sans">
      {/* Barra de ações do PDV */}
      <div className="bg-white shadow-md p-4 mb-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-2xl">🏪</span>
            <div>
              <h1 className="text-xl font-bold text-gray-800">PDV - Bilheteria</h1>
              <p className="text-sm text-gray-500">Sistema de Vendas</p>
            </div>
          </div>
          
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowUltimasVendas(true)}
              className="bg-purple-500 text-white px-4 py-2 rounded-lg hover:bg-purple-600 font-semibold transition-all shadow-md hover:shadow-lg"
            >
              📋 Últimas Vendas
            </button>
            
            {vendasPausadas && (
              <div className="bg-red-500 text-white px-4 py-2 rounded-lg font-bold animate-pulse shadow-lg">
                ⚠️ VENDAS PAUSADAS
              </div>
            )}
          </div>
        </div>
      </div>
      
      <main className="flex-grow p-4">
        <div className="max-w-7xl mx-auto grid grid-cols-3 gap-6">
        <div className="col-span-2 bg-white p-6 rounded-lg shadow-lg">
          <h2 className="text-xl font-semibold mb-4 text-gray-700">Selecione os Ingressos</h2>
          {vendasPausadas && (
            <div className="mb-4 p-4 bg-red-100 border-2 border-red-500 rounded-lg text-red-800">
              <p className="font-bold text-center">
                ⚠️ AS VENDAS ESTÃO PAUSADAS TEMPORARIAMENTE
              </p>
              <p className="text-center text-sm mt-2">
                Contate o gerente ou acesse o Dashboard para retomar as vendas.
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            {isLoadingTickets && <p className="text-center text-gray-500">Carregando ingressos...</p>}
            {ticketsError && <p className="text-red-500 text-center">Erro ao carregar ingressos: {ticketsError.message}</p>}
            {availableTickets?.map((ticket, index) => (
              <button
                key={ticket.id}
                onClick={() => addToCart(ticket)}
                className="text-lg font-semibold p-6 bg-blue-500 text-white rounded-lg shadow hover:bg-blue-700 transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-400 flex flex-col gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={createOrderMutation.isPending || vendasPausadas}
              >
                <div className="flex justify-between items-center w-full">
                  <span>{ticket.name} - R$ {ticket.price.toFixed(2)}</span>
                  <span className="text-sm bg-white text-blue-700 font-bold px-2 py-1 rounded">F{index + 1}</span>
                </div>
                {ticket.ticketsPerUnit > 1 && (
                  <span className="text-xs bg-blue-700 px-2 py-1 rounded self-start">
                    🎟️ Gera {ticket.ticketsPerUnit} entradas
                  </span>
                )}
              </button>
            ))}
            {!isLoadingTickets && !ticketsError && availableTickets?.length === 0 && (
              <p className="col-span-2 text-center text-gray-500">Nenhum ingresso disponível. Execute o seed do banco de dados.</p>
            )}
          </div>
        </div>

        <aside className="col-span-1 bg-white p-6 rounded-lg shadow-lg flex flex-col">
          <h2 className="text-xl font-semibold mb-4 text-gray-700">Resumo da Venda</h2>
          <div className="flex-grow space-y-2 overflow-y-auto">
            {cart.length === 0 ? (
              <p className="text-gray-500 text-center mt-4">Carrinho vazio</p>
            ) : (
              cart.map((item) => {
                const totalTickets = item.quantity * item.ticketsPerUnit;
                return (
                  <div key={item.id} className="flex justify-between items-center bg-gray-50 p-2 rounded">
                    <div>
                      <p className="font-semibold">{item.name}</p>
                      <p className="text-sm text-gray-600">
                        R$ {item.price.toFixed(2)}
                      </p>
                      {item.ticketsPerUnit > 1 && (
                        <p className="text-xs text-blue-600 font-semibold">
                          🎟️ {totalTickets} entrada{totalTickets > 1 ? 's' : ''}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                       <p className="font-semibold">{item.quantity}x</p>
                       <button 
                          onClick={() => removeFromCart(item.id)}
                          className="text-red-500 hover:text-red-700 font-bold text-lg"
                          disabled={createOrderMutation.isPending}
                       >
                          -
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="border-t pt-4 mt-4">
            <div className="flex justify-between items-center text-2xl font-bold text-gray-800">
              <span>Total:</span>
              <span>R$ {total.toFixed(2)}</span>
            </div>
            
            {/* Seletor de forma de pagamento */}
            <div className="mt-4">
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Forma de Pagamento
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-semibold"
                disabled={cart.length === 0 || createOrderMutation.isPending || vendasPausadas}
              >
                <option value="PIX">💳 PIX</option>
                <option value="DINHEIRO">💵 Dinheiro</option>
                <option value="CREDITO">💳 Crédito</option>
                <option value="DEBITO">💳 Débito</option>
              </select>
            </div>
            
            <button 
              onClick={handleCheckout}
              disabled={cart.length === 0 || createOrderMutation.isPending || vendasPausadas}
              className="mt-4 w-full bg-green-500 text-white font-bold py-3 rounded-lg text-lg shadow hover:bg-green-600 transition-colors duration-200 disabled:bg-gray-400 disabled:cursor-not-allowed"
            >
              {createOrderMutation.isPending ? 'Processando...' : vendasPausadas ? 'VENDAS PAUSADAS' : 'Finalizar Venda'}
            </button>
            {vendasPausadas && (
              <p className="text-red-600 text-sm mt-2 text-center font-semibold">
                As vendas estão pausadas. Acesse o Dashboard para retomar.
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

      {/* Modais de Pagamento */}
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
