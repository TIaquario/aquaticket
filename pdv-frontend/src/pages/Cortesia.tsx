import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { PrintableTicket } from '../components/PrintableTicket';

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
type CortesiaTab = 'operacao' | 'resultado' | 'impressao';

const card = 'bg-white rounded-xl border border-gray-200 shadow-sm';
const input =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none';
const label = 'block text-sm font-semibold text-slate-700 mb-1';

export function Cortesia() {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState<CortesiaTab>('operacao');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [observacao, setObservacao] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<CortesiaResponse | null>(null);
  const [error, setError] = useState('');

  const selectedTicket = useMemo(
    () => tickets.find((ticket) => ticket.id === selectedTicketId) || null,
    [tickets, selectedTicketId]
  );
  const canGenerate = !!selectedTicketId && quantity > 0 && !!observacao.trim() && !!token && !isLoading;
  const generateDisabledReason = !token
    ? 'Sessao invalida. Faca login novamente.'
    : !selectedTicketId
      ? 'Selecione um tipo de ingresso para gerar cortesia.'
      : quantity <= 0
        ? 'Quantidade invalida. Informe ao menos 1.'
        : !observacao.trim()
          ? 'Informe a observacao obrigatoria para auditoria.'
          : isLoading
            ? 'Geracao em andamento. Aguarde concluir.'
            : null;

  useEffect(() => {
    if (!token) return;

    fetch('http://localhost:3000/ticket-categories', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        setTickets(Array.isArray(data) ? data : []);
        if (Array.isArray(data) && data.length > 0) {
          setSelectedTicketId(data[0].id);
        }
      })
      .catch((err) => console.error('Erro ao carregar categorias:', err));
  }, [token]);

  const handleGenerate = async () => {
    if (!selectedTicketId || quantity <= 0 || !observacao.trim() || !token) {
      setError('Preencha todos os campos obrigatorios.');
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
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ticketId: selectedTicketId,
          quantity,
          observacao,
        }),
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
      setError('Erro de conexao com o servidor.');
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePrint = () => {
    setTimeout(() => window.print(), 120);
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <header className={`${card} p-5 no-print`}>
        <h1 className="text-2xl font-bold text-slate-900">Cortesias</h1>
        <p className="text-sm text-slate-600">Geracao e impressao de ingressos de cortesia com rastreabilidade.</p>
      </header>

      <main className="max-w-5xl mx-auto space-y-4">
        <section className={`${card} p-4 no-print`}>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'operacao', label: 'Operacao' },
              { id: 'resultado', label: 'Resultado' },
              { id: 'impressao', label: 'Impressao' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as CortesiaTab)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold border transition-all ${
                  activeTab === tab.id
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </section>

        {activeTab === 'operacao' && (
        <section className={`${card} p-5 no-print`}>
          <h2 className="text-lg font-semibold text-slate-900 mb-4">Nova cortesia</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={label}>Tipo de ingresso</label>
              <select
                value={selectedTicketId}
                onChange={(e) => setSelectedTicketId(e.target.value)}
                className={input}
              >
                {tickets.map((ticket) => (
                  <option key={ticket.id} value={ticket.id}>
                    {ticket.name} - R$ {ticket.price.toFixed(2)}
                    {ticket.ticketsPerUnit > 1 ? ` (${ticket.ticketsPerUnit} entradas)` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={label}>Quantidade</label>
              <input
                type="number"
                min="1"
                max="50"
                value={quantity}
                onChange={(e) => setQuantity(parseInt(e.target.value, 10) || 1)}
                className={input}
              />
            </div>
          </div>

          {selectedTicket && (
            <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
              <p>
                <strong>Selecionado:</strong> {selectedTicket.name} | <strong>Preco referencia:</strong> R$ {selectedTicket.price.toFixed(2)}
              </p>
            </div>
          )}

          <div className="mt-4">
            <label className={label}>Observacao obrigatoria</label>
            <textarea
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Motivo da cortesia (auditoria)"
              rows={3}
              className={input}
            />
            <p className="text-xs text-slate-500 mt-1">Este texto fica registrado para controle fiscal e operacional.</p>
          </div>

          {error && <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}

          <div className="relative group w-full md:w-auto">
            <button
              onClick={handleGenerate}
              disabled={!canGenerate}
              className="mt-4 w-full md:w-auto rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {isLoading ? 'Gerando...' : 'Gerar Cortesias'}
            </button>
            {!canGenerate && generateDisabledReason && (
              <span className="pointer-events-none absolute -top-8 left-0 z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                {generateDisabledReason}
              </span>
            )}
          </div>
        </section>
        )}

        {activeTab === 'resultado' && (
          <section className={`${card} p-5 no-print`}>
            {result ? (
              <>
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <h3 className="text-lg font-semibold text-emerald-700">Cortesias geradas com sucesso</h3>
                    <p className="text-sm text-slate-600 mt-1">Pedido: <strong>{result.orderId}</strong></p>
                  </div>
                  <button
                    onClick={handlePrint}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    Imprimir ingressos
                  </button>
                </div>

                <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                  <p>{result.message}</p>
                  <p className="mt-1">QR Codes gerados: {result.tickets.length}</p>
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                Nenhuma cortesia gerada ainda nesta sessao.
              </div>
            )}
          </section>
        )}

        {activeTab === 'impressao' && (
          <section className={`${card} p-5 no-print`}>
            <h2 className="text-lg font-semibold text-slate-900">Fila de Impressao</h2>
            {result ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                  <p>
                    Pedido <strong>{result.orderId}</strong> pronto para impressao.
                  </p>
                  <p className="mt-1">Total de bilhetes: <strong>{result.tickets.length}</strong></p>
                </div>
                <button
                  onClick={handlePrint}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Imprimir agora
                </button>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                Gere uma cortesia na aba Operacao para habilitar impressao.
              </div>
            )}
          </section>
        )}

        {result && (
          <div className="print-only">
            {result.tickets.map((ticket, index) => (
              <div key={`${ticket.qrToken}-${index}`} className="page-break">
                <PrintableTicket ticket={ticket} orderId={result.orderId} template="premium" />
              </div>
            ))}
          </div>
        )}
      </main>

      <style>{`
        .print-only { display: none; }
        @media print {
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          .page-break { page-break-after: always; }
          .page-break:last-child { page-break-after: auto; }
          body { background: #fff !important; }
        }
      `}</style>
    </div>
  );
}
