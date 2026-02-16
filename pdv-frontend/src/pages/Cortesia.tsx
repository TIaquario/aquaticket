import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { useAuth } from '../contexts/AuthContext';

interface Ticket {
  id: string;
  name: string;
  price: number;
  ticketsPerUnit: number;
}

interface CortesiaResponse {
  orderId: string;
  tickets: Array<{ name: string; qrToken: string }>;
  message: string;
}

export function Cortesia() {
  const { token } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [observacao, setObservacao] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<CortesiaResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (token) {
      fetch('http://localhost:3000/ticket-categories', {
        headers: { 'Authorization': `Bearer ${token}` }
      })
        .then(res => res.json())
        .then(data => {
          setTickets(data);
          if (data.length > 0) {
            setSelectedTicketId(data[0].id);
          }
        })
        .catch(err => console.error('Erro ao carregar categorias:', err));
    }
  }, [token]);

  const handleGenerate = async () => {
    if (!selectedTicketId || quantity <= 0 || !observacao.trim() || !token) {
      setError('Preencha todos os campos obrigatórios.');
      return;
    }

    setIsLoading(true);
    setError('');
    setResult(null);

    try {
      const response = await fetch('http://localhost:3000/cortesia', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          ticketId: selectedTicketId,
          quantity,
          observacao
        })
      });

      const data = await response.json();

      if (response.ok) {
        setResult(data);
        setObservacao('');
        setQuantity(1);
      } else {
        setError(data.error || 'Erro ao gerar cortesia.');
      }
    } catch (err) {
      setError('Erro de conexão com o servidor.');
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePrint = () => {
    // Pequeno delay para garantir que os QR Codes renderizaram
    setTimeout(() => {
      window.print();
    }, 100);
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="no-print">
        <div className="bg-white shadow-md p-6 mb-6">
          <div className="flex items-center gap-3">
            <span className="text-3xl">🎫</span>
            <div>
              <h1 className="text-2xl font-bold text-gray-800">Gerar Cortesias</h1>
              <p className="text-gray-600">Sistema de ingressos gratuitos</p>
            </div>
          </div>
        </div>
      </div>

      <main className="p-6 max-w-4xl mx-auto space-y-6">
        <div className="bg-white p-6 rounded-lg shadow-lg no-print">
          <h2 className="text-xl font-semibold mb-4 text-gray-700">Configurar Cortesia</h2>

          <div className="space-y-4">
            <div>
              <label className="block text-gray-700 font-medium mb-2">Tipo de Ingresso</label>
              <select
                value={selectedTicketId}
                onChange={(e) => setSelectedTicketId(e.target.value)}
                className="w-full border border-gray-300 rounded px-4 py-2 focus:outline-none focus:border-purple-500"
              >
                {tickets.map(ticket => (
                  <option key={ticket.id} value={ticket.id}>
                    {ticket.name} - R$ {ticket.price.toFixed(2)} 
                    {ticket.ticketsPerUnit > 1 && ` (${ticket.ticketsPerUnit} entradas)`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-gray-700 font-medium mb-2">Quantidade de Ingressos</label>
              <input
                type="number"
                min="1"
                max="50"
                value={quantity}
                onChange={(e) => setQuantity(parseInt(e.target.value) || 1)}
                className="w-full border border-gray-300 rounded px-4 py-2 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div>
              <label className="block text-gray-700 font-medium mb-2">
                Observação (obrigatório) *
              </label>
              <textarea
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                placeholder="Ex: Escola Municipal ABC, Evento de inauguração, Visita técnica..."
                rows={3}
                className="w-full border border-gray-300 rounded px-4 py-2 focus:outline-none focus:border-purple-500"
              />
              <p className="text-sm text-gray-500 mt-1">
                Esta observação será registrada no sistema fiscal para auditoria.
              </p>
            </div>

            {error && (
              <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">
                {error}
              </div>
            )}

            <button
              onClick={handleGenerate}
              disabled={isLoading}
              className="w-full bg-purple-600 text-white py-3 rounded-lg font-bold hover:bg-purple-700 disabled:bg-gray-400"
            >
              {isLoading ? 'Gerando...' : 'Gerar Cortesias'}
            </button>
          </div>
        </div>

        {result && (
          <>
            <div className="bg-green-50 border-2 border-green-500 p-6 rounded-lg shadow-lg no-print">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-semibold text-green-700">✅ Cortesias Geradas!</h2>
                <button
                  onClick={handlePrint}
                  className="bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700"
                >
                  🖨️ Imprimir Ingressos
                </button>
              </div>

              <p className="text-gray-700 mb-4">{result.message}</p>
              <p className="text-sm text-gray-600 mb-4">Pedido: <strong>{result.orderId}</strong></p>
              
              <div className="text-sm text-gray-600">
                <p>✅ QR Codes gerados: {result.tickets.length}</p>
                <p className="mt-2">Clique em "Imprimir Ingressos" para gerar o PDF</p>
              </div>
            </div>

            <div className="print-only">
              {result.tickets.map((ticket, index) => (
                <div 
                  key={index} 
                  className="ticket-thermal"
                  style={{
                    pageBreakAfter: index < result.tickets.length - 1 ? 'always' : 'auto'
                  }}
                >
                  <header className="ticket-thermal-header">
                    <div className="text-center font-bold text-sm mb-1">
                      🐠 AQUARIO DE UBATUBA
                    </div>
                    <div className="text-center text-xs mb-2">
                      Rua Guarani, 859 - Itagua
                    </div>
                    <div className="ticket-divider"></div>
                  </header>

                  <section className="text-center my-3">
                    <h3 className="text-base font-bold uppercase mb-1">
                      {ticket.name.replace(' (CORTESIA)', '')}
                    </h3>
                    <p className="text-xs font-semibold">
                      {ticket.name.includes('Combo Família') 
                        ? 'Valido para 4 entradas' 
                        : 'Valido para uma entrada'}
                    </p>
                    {ticket.name.includes('Combo Família') && (
                      <p className="text-xs mt-1">
                        Leia o QR Code 4 vezes na catraca
                      </p>
                    )}
                    <div className="my-2">
                      <span className="inline-block border-2 border-black px-4 py-1 font-bold text-sm">
                        CORTESIA
                      </span>
                    </div>
                  </section>

                  <div className="ticket-divider"></div>

                  <section className="flex justify-center my-4">
                    <QRCodeSVG 
                      value={ticket.qrToken}
                      size={180}
                      level="H"
                      includeMargin={false}
                    />
                  </section>

                  <div className="ticket-divider"></div>

                  <footer className="text-xs text-center">
                    <p className="font-semibold mb-1">
                      Pedido: {result.orderId.slice(0, 12)}...
                    </p>
                    <p className="text-xs my-2">
                      Apresente este QR Code na catraca
                    </p>
                    
                    <div className="ticket-divider my-2"></div>
                    
                    <p className="font-bold text-sm my-1">Obrigado pela visita!</p>
                    
                    <div className="my-2 text-[10px]">
                      <p>AQUARIO DE UBATUBA</p>
                      <p>CNPJ: 00.000.000/0001-00</p>
                      <p className="mt-1">Servico de entretenimento e lazer</p>
                      <p>Documento auxiliar - Nao e documento fiscal</p>
                    </div>
                  </footer>
                </div>
              ))}
            </div>
          </>
        )}
      </main>

      <style>{`
        .print-only {
          display: none;
        }

        @media print {
          .no-print, header, button, input, select, textarea, label, .bg-white, .bg-green-50 {
            display: none !important;
          }

          main {
            padding: 0 !important;
            margin: 0 !important;
            max-width: 100% !important;
          }

          .print-only {
            display: block !important;
          }
        }
      `}</style>
    </div>
  );
}
