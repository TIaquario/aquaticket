import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import type { Ticket, CartItem } from '../App';
import { useAuth } from '../contexts/AuthContext';
import axios from 'axios';
import { API_BASE_URL } from '../lib/apiBase';
import { PublicHeader } from '../components/PublicHeader';
import { resolvePublicTicketImage, type PublicSiteTheme } from '../utils/publicTheme';
import { usePublicOperationalStatus } from '../hooks/usePublicOperationalStatus';

interface HomePageProps {
  cart: CartItem[];
  addToCart: (ticket: Ticket) => boolean;
  removeFromCart: (ticketId: string) => void;
  total: number;
  publicTheme: PublicSiteTheme;
  visitDate: string;
  setVisitDate: (value: string) => void;
}

export function HomePage({ cart, addToCart, removeFromCart, total, publicTheme, visitDate, setVisitDate }: HomePageProps) {
  const navigate = useNavigate();
  const { isAuthenticated, customer, logout } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('TODAS');
  const [loading, setLoading] = useState(true);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const [bannerIndex, setBannerIndex] = useState(0);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const ticketSectionRef = useRef<HTMLElement | null>(null);
  const { operationalStatus } = usePublicOperationalStatus(visitDate);

  const promoBanners = useMemo(
    () =>
      (publicTheme.promoBanners || [])
        .filter((src) => String(src || '').trim())
        .map((src, index) => ({ src, alt: `Banner promocional ${index + 1}` })),
    [publicTheme.promoBanners]
  );
  const featureCards = useMemo(
    () => (publicTheme.featureCards || []).filter((card) => card.title || card.description || card.imageUrl),
    [publicTheme.featureCards]
  );
  const visitPlanning = useMemo(
    () => (publicTheme.visitPlanning || []).filter((item) => item.title || item.description),
    [publicTheme.visitPlanning]
  );
  const faqItems = useMemo(
    () => (publicTheme.faqItems || []).filter((item) => item.question || item.answer),
    [publicTheme.faqItems]
  );
  const familyPackages = [
    '2 adultos + 1 crianca ou idoso = R$ 150,00',
    '2 adultos + 2 criancas ou idosos = R$ 180,00',
    '2 adultos + 3 criancas ou idosos = R$ 200,00',
    '2 adultos + 4 criancas ou idosos = R$ 220,00',
  ];
  const meiaEntryGroups = [
    'Criancas (4 a 17 anos)',
    'Idosos (acima de 60 anos)',
    'Estudantes',
    'Jovens de baixa renda (ID Jovem)',
    'Professores',
    'PCD e acompanhante quando aplicavel',
    'Aniversariantes do dia',
  ];
  const gratuities = [
    'Criancas ate 3 anos (RG ou certidao)',
    'Guias turisticos com certificacao valida',
  ];
  const visitRules = [
    'Menores de 10 anos apenas com adulto pagante',
    'Nao e permitido fumar ou usar flash',
    'Nao bater nos vidros dos tanques',
    'Nao entrar com animais (exceto cao-guia autorizado)',
    'Nao entrar consumindo alimentos ou bebidas',
  ];

  useEffect(() => {
    loadTickets();
  }, []);

  useEffect(() => {
    if (promoBanners.length <= 1) return;
    const timer = setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % promoBanners.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [promoBanners.length]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsTicketModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!isTicketModalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isTicketModalOpen]);


  const categories = useMemo(() => {
    const unique = new Set<string>();
    tickets.forEach((ticket) => {
      const category = (ticket.category || 'Sem categoria').trim() || 'Sem categoria';
      unique.add(category);
    });
    return ['TODAS', ...Array.from(unique).sort((a, b) => a.localeCompare(b, 'pt-BR'))];
  }, [tickets]);

  const filteredTickets = useMemo(
    () =>
      tickets.filter((ticket) => {
        if (selectedCategory === 'TODAS') return true;
        const category = (ticket.category || 'Sem categoria').trim() || 'Sem categoria';
        return category === selectedCategory;
      }),
    [tickets, selectedCategory]
  );
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const visitDateLabel = useMemo(() => {
    if (!visitDate) return 'Selecione a data da visita';
    const [year, month, day] = visitDate.split('-').map((v) => Number(v));
    if (!year || !month || !day) return 'Selecione a data da visita';
    return new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(year, month - 1, day, 12, 0, 0));
  }, [visitDate]);


  const loadTickets = async () => {
    try {
      const API_KEY = import.meta.env.VITE_API_KEY;

      const response = await axios.get(`${API_BASE_URL}/api/public/tickets`, {
        headers: {
          'x-api-key': API_KEY,
        },
      });
      setTickets(response.data);
    } catch (error) {
      console.error('Erro ao carregar ingressos:', error);
    } finally {
      setLoading(false);
    }
  };

  const openTicketModal = (ticket: Ticket) => {
    setSelectedTicket(ticket);
    setIsTicketModalOpen(true);
  };

  const closeTicketModal = () => {
    setIsTicketModalOpen(false);
  };

  const quantityInCart = (ticketId: string) => cart.find((item) => item.id === ticketId)?.quantity || 0;

  const handleCheckout = () => {
    if (!operationalStatus.isOpen) {
      alert(operationalStatus.message || 'Vendas online indisponiveis no momento.');
      return;
    }
    if (cart.length === 0) {
      alert('Adicione ingressos ao carrinho primeiro!');
      return;
    }
    navigate('/checkout');
  };

  const handleAddToCart = (ticket: Ticket): boolean => {
    const added = addToCart(ticket);
    if (!added) {
      const maxPerOrder = typeof ticket.maxPerOrder === 'number' && ticket.maxPerOrder > 0 ? ticket.maxPerOrder : 1;
      alert(`Limite por pedido atingido para "${ticket.name}" (maximo: ${maxPerOrder}).`);
    }
    return added;
  };

  return (
    <div className="min-h-screen public-shell text-slate-800">
      <PublicHeader
        title={publicTheme.brandName || 'Aquário de Ubatuba'}
        subtitle="Bilheteria online oficial"
        operationalNotice={operationalStatus}
        rightContent={
          <>
            {isAuthenticated ? (
              <>
                <Link to="/minha-conta" className="public-top-link">
                  {customer?.name}
                </Link>
                <button onClick={logout} className="public-top-link public-top-link--muted">
                  Sair
                </button>
              </>
            ) : (
              <Link to="/login" className="public-cta-button">
                Entrar
              </Link>
            )}

            {cart.length > 0 && (
              <div className="rounded-xl border border-cyan-300/50 bg-cyan-50/80 px-4 py-2 text-right shadow-lg shadow-cyan-900/30">
                <div className="text-lg font-extrabold text-cyan-700">R$ {total.toFixed(2)}</div>
                <div className="text-xs text-cyan-900/70">{cart.length} item(s)</div>
              </div>
            )}
          </>
        }
      />

      <section className="relative overflow-hidden border-b border-cyan-300/35 bg-gradient-to-r from-cyan-100/95 via-sky-100/95 to-blue-100/95 py-16">
        {publicTheme.heroVideoUrl && (
          <video
            key={publicTheme.heroVideoUrl}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
            autoPlay
            loop
            muted
            playsInline
          >
            <source src={publicTheme.heroVideoUrl} />
          </video>
        )}
        <div className="pointer-events-none absolute -left-24 -top-20 h-64 w-64 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-20 h-72 w-72 rounded-full bg-sky-300/20 blur-3xl" />

        <div className="container relative mx-auto px-4">
          <div className="grid items-start gap-8 lg:grid-cols-[1.1fr_0.9fr]">
            <div>
              <p className="mb-3 inline-flex items-center rounded-full border border-cyan-200/35 bg-cyan-100/10 px-4 py-1 text-xs font-bold uppercase tracking-[0.14em] text-cyan-900">
                Entrada Oficial AquaTicket
              </p>
              <h2 className="max-w-3xl text-3xl font-black leading-tight text-cyan-900 md:text-5xl">
                {publicTheme.heroTitle}
              </h2>
              <p className="mt-4 max-w-2xl text-base text-cyan-900/80 md:text-lg">
                {publicTheme.heroSubtitle}
              </p>

              <div className="mt-8 grid grid-cols-1 gap-3 text-sm font-semibold text-cyan-900/85 sm:grid-cols-2">
                <span className="rounded-xl border border-cyan-100/30 bg-white/70 px-4 py-2">Rua Guarani, 859 - Itaguá, Ubatuba/SP</span>
                <span className="rounded-xl border border-cyan-100/30 bg-white/70 px-4 py-2">Atendimento: 09h às 22h</span>
                <span className="rounded-xl border border-cyan-100/30 bg-white/70 px-4 py-2">+55 (12) 3834-1382</span>
                <span className="rounded-xl border border-cyan-100/30 bg-white/70 px-4 py-2">contato@aquariodeubatuba.com.br</span>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => ticketSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-black text-slate-950 transition hover:-translate-y-0.5 hover:bg-cyan-400"
                >
                  Ver ingressos
                </button>
                <button
                  type="button"
                  onClick={handleCheckout}
                  className="rounded-xl border border-cyan-300/50 bg-white/80 px-5 py-2.5 text-sm font-black text-cyan-900 transition hover:bg-white"
                >
                  Ir para pagamento
                </button>
              </div>
            </div>

            <aside className="rounded-2xl border border-cyan-300/45 bg-white/70 p-5 shadow-xl shadow-cyan-200/40 backdrop-blur-sm">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700">Sua visita em 3 passos</p>
              <div className="mt-4 space-y-3">
                <div className="flex items-start gap-3 rounded-xl border border-cyan-200/55 bg-white/80 p-3">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500 text-xs font-black text-slate-950">01</span>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-cyan-700">Escolha a data</p>
                    <p className="mt-1 text-sm text-slate-700">Selecione o dia da visita e veja disponibilidade.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-xl border border-cyan-200/55 bg-white/80 p-3">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500 text-xs font-black text-slate-950">02</span>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-cyan-700">Monte seu carrinho</p>
                    <p className="mt-1 text-sm text-slate-700">Adicione ingressos e revise quantidades.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-xl border border-cyan-200/55 bg-white/80 p-3">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500 text-xs font-black text-slate-950">03</span>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-cyan-700">Acesso rapido</p>
                    <p className="mt-1 text-sm text-slate-700">Pague e receba seu ingresso digital na hora.</p>
                  </div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl border border-emerald-300/60 bg-emerald-50 px-3 py-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Status</p>
                  <p className="text-sm font-black text-emerald-700">{operationalStatus.isOpen ? 'Online' : 'Pausado'}</p>
                </div>
                <div className="rounded-xl border border-cyan-300/60 bg-cyan-50 px-3 py-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-cyan-700">Carrinho</p>
                  <p className="text-sm font-black text-cyan-700">{cart.reduce((sum, item) => sum + item.quantity, 0)} item(s)</p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </section>

      <section className="container mx-auto px-4 pt-8">
        <div className="overflow-hidden rounded-3xl border border-cyan-300/40 bg-white/85 p-3 shadow-2xl shadow-cyan-200/50">
          <div className="relative h-[220px] overflow-hidden rounded-2xl bg-[#211d74] sm:h-[280px] md:h-[340px]">
            {promoBanners.map((banner, index) => (
              <img
                key={banner.src}
                src={banner.src}
                alt={banner.alt}
                className={`absolute inset-0 h-full w-full object-cover transition-all duration-700 ${
                  index === bannerIndex ? 'scale-100 opacity-100' : 'scale-105 opacity-0'
                }`}
                loading="lazy"
              />
            ))}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/55 to-transparent p-4">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-cyan-100/85">Destaques do Aquário</p>
              <p className="text-sm font-semibold text-white/95">Experiência visual, promoções e ingressos especiais.</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-center gap-2">
            {promoBanners.map((banner, index) => (
              <button
                key={banner.src}
                type="button"
                aria-label={`Ir para banner ${index + 1}`}
                onClick={() => setBannerIndex(index)}
                className={`h-2.5 rounded-full transition-all ${
                  index === bannerIndex ? 'w-8 bg-cyan-500' : 'w-2.5 bg-cyan-300/70 hover:bg-cyan-400'
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {featureCards.length > 0 && (
        <section className="container mx-auto px-4 pt-8">
          <div className="mb-4 flex items-end justify-between">
            <h3 className="text-2xl font-black tracking-tight text-cyan-900">Conheca o Aquario</h3>
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700">Experiencias em destaque</span>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {featureCards.map((card, index) => (
              <article
                key={`${card.title}-${index}`}
                className="group overflow-hidden rounded-2xl border border-cyan-300/45 bg-white/90 shadow-xl shadow-cyan-200/50 transition hover:-translate-y-1 hover:shadow-2xl"
              >
                <div className="h-44 overflow-hidden bg-[#1f1a73]">
                  {card.imageUrl ? (
                    <img
                      src={card.imageUrl}
                      alt={card.title || `Destaque ${index + 1}`}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      loading="lazy"
                    />
                  ) : null}
                </div>
                <div className="space-y-2 p-4">
                  <h4 className="text-lg font-black text-cyan-900">{card.title || `Destaque ${index + 1}`}</h4>
                  <p className="text-sm text-slate-700">{card.description || 'Descubra mais no roteiro da visita.'}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {visitPlanning.length > 0 && (
        <section className="container mx-auto px-4 pt-8">
          <div className="mb-4 flex items-end justify-between">
            <h3 className="text-2xl font-black tracking-tight text-cyan-900">Planeje sua visita</h3>
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700">Informacoes uteis</span>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {visitPlanning.map((item, index) => (
              <article
                key={`plan-${index}`}
                className="rounded-2xl border border-cyan-300/45 bg-white/90 p-4 shadow-xl shadow-cyan-200/50"
              >
                <h4 className="text-lg font-black text-cyan-900">{item.title || `Dica ${index + 1}`}</h4>
                <p className="mt-2 text-sm text-slate-700">{item.description || 'Detalhe operacional da visita.'}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {faqItems.length > 0 && (
        <section className="container mx-auto px-4 pt-8">
          <div className="mb-4 flex items-end justify-between">
            <h3 className="text-2xl font-black tracking-tight text-cyan-900">Perguntas frequentes</h3>
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-cyan-700">FAQ</span>
          </div>
          <div className="space-y-3">
            {faqItems.map((item, index) => (
              <details
                key={`faq-${index}`}
                className="rounded-2xl border border-cyan-300/45 bg-white/90 p-4 shadow-lg shadow-cyan-200/40"
              >
                <summary className="cursor-pointer text-base font-black text-cyan-900">{item.question || `Pergunta ${index + 1}`}</summary>
                <p className="mt-2 text-sm text-slate-700">{item.answer || 'Resposta em atualizacao.'}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      <section className="container mx-auto px-4 pt-8">
        <div className="rounded-3xl border border-cyan-300/40 bg-white/90 p-6 shadow-2xl shadow-cyan-200/50">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h3 className="text-2xl font-black tracking-tight text-cyan-900">Valores e Regras da Visita</h3>
            <span className="rounded-full border border-cyan-300/45 bg-cyan-100/70 px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-cyan-800">
              Informacoes oficiais
            </span>
          </div>
          <p className="mb-4 text-sm text-slate-700">
            Compra antecipada com agendamento para entrar com mais agilidade e menos fila. A gratuidade e a meia entrada
            dependem de documento valido no acesso.
          </p>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <article className="rounded-2xl border border-emerald-300/50 bg-emerald-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-emerald-700">Meia entrada</p>
              <p className="mt-2 text-3xl font-black text-emerald-800">R$ 35</p>
              <ul className="mt-3 space-y-1 text-sm text-slate-700">
                {meiaEntryGroups.map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>
            </article>

            <article className="rounded-2xl border border-cyan-300/50 bg-cyan-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-cyan-700">Entrada inteira</p>
              <p className="mt-2 text-3xl font-black text-cyan-800">R$ 70</p>
              <p className="mt-3 text-sm text-slate-700">Adultos de 18 a 59 anos.</p>
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.1em] text-cyan-700">Gratuidades</p>
              <ul className="mt-1 space-y-1 text-sm text-slate-700">
                {gratuities.map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>
            </article>

            <article className="rounded-2xl border border-indigo-300/50 bg-indigo-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-indigo-700">Pacote familia</p>
              <p className="mt-2 text-3xl font-black text-indigo-800">R$ 150 a R$ 220</p>
              <ul className="mt-3 space-y-1 text-sm text-slate-700">
                {familyPackages.map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>
            </article>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <article className="rounded-2xl border border-amber-300/50 bg-amber-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-amber-700">Documentacao para beneficios</p>
              <p className="mt-2 text-sm text-slate-700">
                Para meia entrada e gratuidades, e obrigatoria apresentacao de documento comprovatorio valido no acesso.
                Beneficios nao sao cumulativos com outras promocoes.
              </p>
            </article>
            <article className="rounded-2xl border border-rose-300/50 bg-rose-50/70 p-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-rose-700">Regras da visita</p>
              <ul className="mt-2 space-y-1 text-sm text-slate-700">
                {visitRules.map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      </section>

      <main ref={ticketSectionRef} className="container mx-auto px-4 py-12 pb-28 lg:pb-12">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <section className="lg:col-span-2">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-black tracking-tight text-slate-800">Escolha seus ingressos</h2>
              <div className="flex w-full flex-wrap items-center gap-3 lg:w-auto">
                <div className="w-full rounded-xl border border-cyan-300/50 bg-white/95 px-4 py-3 text-sm text-cyan-900 shadow-lg sm:min-w-[300px] lg:w-auto">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold uppercase tracking-wide text-cyan-800">Data da visita</label>
                    <button
                      type="button"
                      onClick={() => setVisitDate(todayIso)}
                      className="rounded-md border border-cyan-300/50 bg-cyan-50 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-cyan-800 transition hover:bg-cyan-100"
                    >
                      Hoje
                    </button>
                  </div>
                  <div className="mt-2 text-xs font-semibold text-slate-600">{visitDateLabel}</div>
                  <input
                    type="date"
                    min={todayIso}
                    value={visitDate}
                    onChange={(e) => setVisitDate(e.target.value)}
                    className="mt-2 w-full rounded-lg border border-cyan-200/60 bg-white px-2 py-1.5 text-sm outline-none ring-cyan-300 transition focus:ring"
                  />
                </div>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full rounded-xl border border-cyan-300/50 bg-white/90 px-3 py-2 text-sm font-semibold text-cyan-900 shadow-lg outline-none ring-cyan-300 transition focus:ring sm:w-auto"
                >
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category === 'TODAS' ? 'Todas as categorias' : category}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loading ? (
              <div className="rounded-2xl border border-cyan-300/45 bg-white/90 py-12 text-center">
                <div className="inline-block h-12 w-12 animate-spin rounded-full border-b-2 border-cyan-300" />
                <p className="mt-4 text-cyan-900/80">Carregando ingressos...</p>
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="rounded-2xl border border-amber-300/30 bg-amber-100/10 p-8 text-center">
                <h3 className="text-xl font-black text-amber-800">Sem ingressos disponíveis</h3>
                <p className="mt-2 text-amber-700">Não há ingressos para a categoria selecionada.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {filteredTickets.map((ticket) => (
                  <article
                    key={ticket.id}
                    className="ticket-card group rounded-2xl border border-cyan-300/40 bg-white/90 p-4 shadow-xl shadow-cyan-200/50 transition hover:-translate-y-0.5 hover:border-cyan-200/45"
                  >
                    {(() => {
                      const imageFitClass = ticket.imageFit === 'COVER' ? 'object-cover' : 'object-contain';
                      return (
                        <>
                    {resolvePublicTicketImage(ticket.name, ticket.category, ticket.imageUrl) && !imageErrors[ticket.id] && (
                      <button
                        type="button"
                        onClick={() => openTicketModal(ticket)}
                        className="relative mb-4 block w-full overflow-hidden rounded-xl border border-cyan-300/45 bg-[#211d74] text-left"
                      >
                        <img
                          src={resolvePublicTicketImage(ticket.name, ticket.category, ticket.imageUrl) || ''}
                          alt={`Imagem promocional ${ticket.name}`}
                          className={`h-44 w-full ${imageFitClass} object-center p-1 transition duration-500 group-hover:scale-105`}
                          loading="lazy"
                          onError={() =>
                            setImageErrors((prev) => ({
                              ...prev,
                              [ticket.id]: true,
                            }))
                          }
                        />
                        <div className="absolute bottom-2 right-2 rounded-lg bg-cyan-950/75 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-cyan-50">
                          Oferta especial
                        </div>
                      </button>
                    )}
                        </>
                      );
                    })()}
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <h3 className="text-lg font-black leading-tight text-cyan-900">{ticket.name}</h3>
                        <div className="mt-2">
                          <span className="rounded-full border border-cyan-300/50 bg-cyan-200/10 px-3 py-1 text-xs font-semibold text-cyan-900">
                            {(ticket.category || 'Sem categoria').trim() || 'Sem categoria'}
                          </span>
                          {quantityInCart(ticket.id) > 0 && (
                            <span className="ml-2 rounded-full border border-emerald-300/60 bg-emerald-100/80 px-2 py-1 text-xs font-bold text-emerald-700">
                              No carrinho: {quantityInCart(ticket.id)}
                            </span>
                          )}
                        </div>
                        {ticket.description && <p className="mt-3 line-clamp-2 text-sm text-slate-700">{ticket.description}</p>}
                        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                          <span className="text-emerald-700 font-semibold">Disponivel online</span>
                          {ticket.ticketsPerUnit > 1 && (
                            <span className="rounded-full border border-sky-300/45 bg-sky-100/70 px-3 py-1 text-xs font-semibold text-sky-700">
                              {ticket.ticketsPerUnit}x entradas
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="ml-2 text-right">
                        <div className="text-3xl font-black text-cyan-700">R$ {ticket.price.toFixed(2)}</div>
                        <div className="mt-3 flex flex-col gap-2">
                          <button
                            onClick={() => openTicketModal(ticket)}
                            className="rounded-xl border border-cyan-300/70 bg-white px-4 py-2 text-xs font-black uppercase tracking-wide text-cyan-900 transition hover:bg-cyan-50"
                          >
                            Ver detalhes
                          </button>
                          <button
                            onClick={() => handleAddToCart(ticket)}
                            disabled={!operationalStatus.isOpen}
                            className="rounded-xl bg-cyan-400 px-4 py-2 font-bold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-slate-300"
                          >
                            {operationalStatus.isOpen ? '+ Adicionar' : 'Indisponivel'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <aside className="lg:col-span-1">
            <div className="rounded-2xl border border-cyan-300/45 bg-white/95 p-6 shadow-2xl shadow-cyan-200/60 backdrop-blur-sm lg:sticky lg:top-28">
              <h3 className="mb-4 text-xl font-black text-cyan-900">Seu carrinho</h3>

              {cart.length === 0 ? (
                <div className="rounded-xl border border-dashed border-cyan-200/35 py-8 text-center text-cyan-900/60">
                  Carrinho vazio
                </div>
              ) : (
                <>
                  <div className="mb-6 max-h-96 space-y-3 overflow-y-auto pr-1">
                    {cart.map((item) => (
                      <div key={item.id} className="rounded-xl border border-cyan-200/45 bg-cyan-50/80 p-3">
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="font-bold text-cyan-900">{item.name}</div>
                            <div className="text-xs text-cyan-900/55">
                              {(item.category || 'Sem categoria').trim() || 'Sem categoria'}
                            </div>
                            <div className="mt-1 text-sm text-slate-700">
                              R$ {item.price.toFixed(2)} x {item.quantity}
                            </div>
                          </div>
                          <div className="ml-3 flex flex-col items-end gap-2">
                            <div className="font-black text-cyan-700">R$ {(item.price * item.quantity).toFixed(2)}</div>
                            <button
                              onClick={() => removeFromCart(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 transition hover:bg-rose-100 hover:text-rose-800"
                              aria-label={`Remover ${item.name}`}
                              title="Remover ingresso"
                            >
                              <span aria-hidden="true">X</span>
                              Remover
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mb-4 border-t border-cyan-300/45 pt-4">
                    <div className="flex items-center justify-between text-2xl font-black">
                      <span className="text-cyan-900">Total:</span>
                      <span className="text-cyan-700">R$ {total.toFixed(2)}</span>
                    </div>
                  </div>

                  <button
                    onClick={handleCheckout}
                    disabled={!operationalStatus.isOpen}
                    className="w-full rounded-xl bg-emerald-400 py-4 text-lg font-black text-emerald-950 transition hover:bg-emerald-300"
                  >
                    {operationalStatus.isOpen ? 'Finalizar compra' : 'Vendas online pausadas'}
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      </main>

      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-cyan-300/45 bg-white/95 p-3 shadow-2xl shadow-cyan-900/25 backdrop-blur md:hidden">
          <button
            type="button"
            onClick={handleCheckout}
            disabled={!operationalStatus.isOpen}
            className="flex w-full items-center justify-between rounded-xl bg-cyan-500 px-4 py-3 text-left font-black text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <span>
              {cart.reduce((sum, item) => sum + item.quantity, 0)} item(s) - R$ {total.toFixed(2)}
            </span>
            <span>Finalizar</span>
          </button>
        </div>
      )}

      {isTicketModalOpen && selectedTicket && (
        <div
          className="ticket-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 px-4 py-6 backdrop-blur-sm"
          onClick={closeTicketModal}
          role="presentation"
        >
          <div
            className="ticket-modal-card w-full max-w-2xl overflow-hidden rounded-2xl border border-cyan-300/45 bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Detalhes do ingresso ${selectedTicket.name}`}
          >
            <div className="relative bg-gradient-to-r from-cyan-100 to-sky-100 p-5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-cyan-700">
                {(selectedTicket.category || 'Ingresso').trim() || 'Ingresso'}
              </p>
              <h3 className="mt-1 pr-8 text-2xl font-black text-cyan-900">{selectedTicket.name}</h3>
              <button
                type="button"
                onClick={closeTicketModal}
                className="absolute right-4 top-4 rounded-lg border border-cyan-300/60 bg-white/80 px-2 py-1 text-xs font-black text-cyan-900 transition hover:bg-white"
              >
                Fechar
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-[1.1fr_0.9fr]">
              <div>
                {resolvePublicTicketImage(selectedTicket.name, selectedTicket.category, selectedTicket.imageUrl) &&
                  !imageErrors[selectedTicket.id] && (
                    <div className="overflow-hidden rounded-xl border border-cyan-200/60 bg-[#211d74]">
                      <img
                        src={resolvePublicTicketImage(selectedTicket.name, selectedTicket.category, selectedTicket.imageUrl) || ''}
                        alt={`Imagem do ingresso ${selectedTicket.name}`}
                        className={`h-52 w-full ${selectedTicket.imageFit === 'COVER' ? 'object-cover' : 'object-contain'} object-center p-1`}
                        onError={() =>
                          setImageErrors((prev) => ({
                            ...prev,
                            [selectedTicket.id]: true,
                          }))
                        }
                      />
                    </div>
                  )}
              </div>

              <div>
                <p className="text-3xl font-black text-cyan-700">R$ {selectedTicket.price.toFixed(2)}</p>
                <p className="mt-2 text-sm text-slate-700">
                  {selectedTicket.description || 'Ingresso disponivel para compra online.'}
                </p>

                <div className="mt-4 space-y-2 text-xs text-slate-700">
                  <div className="rounded-lg border border-cyan-200/50 bg-cyan-50/80 px-3 py-2">
                    Entradas por unidade: <strong>{selectedTicket.ticketsPerUnit || 1}</strong>
                  </div>
                  <div className="rounded-lg border border-cyan-200/50 bg-cyan-50/80 px-3 py-2">
                    Limite por pedido:{' '}
                    <strong>{typeof selectedTicket.maxPerOrder === 'number' && selectedTicket.maxPerOrder > 0 ? selectedTicket.maxPerOrder : 1}</strong>
                  </div>
                  {quantityInCart(selectedTicket.id) > 0 && (
                    <div className="rounded-lg border border-emerald-200/70 bg-emerald-50 px-3 py-2 text-emerald-700">
                      Ja no carrinho: <strong>{quantityInCart(selectedTicket.id)}</strong>
                    </div>
                  )}
                </div>

                <div className="mt-5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleAddToCart(selectedTicket);
                    }}
                    disabled={!operationalStatus.isOpen}
                    className="flex-1 rounded-xl bg-cyan-500 px-4 py-3 text-sm font-black text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    {operationalStatus.isOpen ? 'Adicionar ao carrinho' : 'Indisponivel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const added = handleAddToCart(selectedTicket);
                      if (!added) return;
                      closeTicketModal();
                      setTimeout(() => handleCheckout(), 120);
                    }}
                    disabled={!operationalStatus.isOpen}
                    className="rounded-xl border border-cyan-300/60 bg-white px-4 py-3 text-sm font-black text-cyan-900 transition hover:bg-cyan-50 disabled:cursor-not-allowed disabled:bg-slate-100"
                  >
                    Comprar agora
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <footer className="border-t border-cyan-500/20 bg-white/70 py-8">
        <div className="container mx-auto px-4 text-center">
          <p className="text-sm text-cyan-900/60">© 2026 {publicTheme.brandName || 'Aquário de Ubatuba'}. Todos os direitos reservados.</p>
        </div>
      </footer>
    </div>
  );
}




