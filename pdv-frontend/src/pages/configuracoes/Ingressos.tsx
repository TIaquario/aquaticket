import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { API_BASE_URL } from '../../lib/apiBase';
import { CenteredNotice } from '../../components/CenteredNotice';

interface TicketConfig {
  id: string;
  name: string;
  code?: string | null;
  category?: string | null;
  imageUrl?: string | null;
  imageFit?: 'CONTAIN' | 'COVER' | null;
  description?: string | null;
  price: number;
  serviceFee: number;
  taxRate: number;
  stock: number;
  minPerOrder: number;
  maxPerOrder: number;
  isActive: boolean;
  allowCourtesy: boolean;
  allowPdv: boolean;
  allowSite: boolean;
  saleStartAt?: string | null;
  saleEndAt?: string | null;
  sessionDate?: string | null;
  ticketsPerUnit: number;
}

interface NewTicket {
  name: string;
  code: string;
  category: string;
  imageUrl: string;
  imageFit: 'CONTAIN' | 'COVER';
  description: string;
  price: number;
  serviceFee: number;
  taxRate: number;
  stock: number;
  minPerOrder: number;
  maxPerOrder: number;
  isActive: boolean;
  allowCourtesy: boolean;
  allowPdv: boolean;
  allowSite: boolean;
  saleStartAt: string;
  saleEndAt: string;
  sessionDate: string;
  ticketsPerUnit: number;
}

interface TicketBatch {
  id: string;
  ticketId: string;
  name: string;
  salesChannel: 'PDV' | 'SITE' | 'BOTH';
  price: number;
  startsAt: string;
  endsAt?: string | null;
  priority: number;
  isActive: boolean;
}

interface NewTicketBatch {
  name: string;
  salesChannel: 'PDV' | 'SITE' | 'BOTH';
  price: number;
  startsAt: string;
  endsAt: string;
  priority: number;
  isActive: boolean;
}

interface TicketCategory {
  id: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  usageCount: number;
}

type Notice = { type: 'success' | 'error'; text: string } | null;
type IngressosTab = 'novo' | 'catalogo' | 'categorias';

const emptyNew: NewTicket = {
  name: '',
  code: '',
  category: '',
  imageUrl: '',
  imageFit: 'CONTAIN',
  description: '',
  price: 0,
  serviceFee: 0,
  taxRate: 0,
  stock: 0,
  minPerOrder: 1,
  maxPerOrder: 10,
  isActive: true,
  allowCourtesy: false,
  allowPdv: true,
  allowSite: true,
  saleStartAt: '',
  saleEndAt: '',
  sessionDate: '',
  ticketsPerUnit: 1,
};

const card = 'bg-white rounded-xl shadow-md border border-gray-100 p-4 md:p-6 space-y-5';
const subCard = 'rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3';
const input =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-gray-700 mb-1';

const emptyNewBatch = (): NewTicketBatch => ({
  name: '',
  salesChannel: 'BOTH',
  price: 0,
  startsAt: '',
  endsAt: '',
  priority: 1,
  isActive: true,
});

const toLocalDateTimeInput = (value?: string | null) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset();
  const localDate = new Date(d.getTime() - offset * 60000);
  return localDate.toISOString().slice(0, 16);
};

type PricingPreview = {
  available: boolean;
  price: number | null;
  source: 'BASE' | 'BATCH';
  batchName?: string;
  reason?: string;
};

const resolveChannelPreview = (
  ticket: TicketConfig,
  batches: TicketBatch[],
  channel: 'PDV' | 'SITE',
  now: Date
): PricingPreview => {
  if (!ticket.isActive) {
    return { available: false, price: null, source: 'BASE', reason: 'Ingresso inativo' };
  }

  if (channel === 'PDV' && !ticket.allowPdv) {
    return { available: false, price: null, source: 'BASE', reason: 'Canal PDV desabilitado' };
  }

  if (channel === 'SITE' && !ticket.allowSite) {
    return { available: false, price: null, source: 'BASE', reason: 'Canal Site desabilitado' };
  }

  if (ticket.saleStartAt) {
    const start = new Date(ticket.saleStartAt);
    if (!Number.isNaN(start.getTime()) && now < start) {
      return { available: false, price: null, source: 'BASE', reason: 'Venda ainda não iniciou' };
    }
  }

  if (ticket.saleEndAt) {
    const end = new Date(ticket.saleEndAt);
    if (!Number.isNaN(end.getTime()) && now > end) {
      return { available: false, price: null, source: 'BASE', reason: 'Venda encerrada' };
    }
  }

  const activeBatches = (batches || [])
    .filter((b) => b.isActive)
    .filter((b) => b.salesChannel === 'BOTH' || b.salesChannel === channel)
    .filter((b) => {
      const startsAt = new Date(b.startsAt);
      if (Number.isNaN(startsAt.getTime()) || now < startsAt) return false;
      if (!b.endsAt) return true;
      const endsAt = new Date(b.endsAt);
      if (Number.isNaN(endsAt.getTime())) return false;
      return now <= endsAt;
    })
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    });

  if (activeBatches.length > 0) {
    return {
      available: true,
      price: activeBatches[0].price,
      source: 'BATCH',
      batchName: activeBatches[0].name,
    };
  }

  return {
    available: true,
    price: ticket.price,
    source: 'BASE',
  };
};

export function Ingressos() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [uploadingImageKey, setUploadingImageKey] = useState<string | null>(null);
  const [tickets, setTickets] = useState<TicketConfig[]>([]);
  const [newTicket, setNewTicket] = useState<NewTicket>(emptyNew);
  const [creating, setCreating] = useState(false);
  const [batchesByTicket, setBatchesByTicket] = useState<Record<string, TicketBatch[]>>({});
  const [newBatchByTicket, setNewBatchByTicket] = useState<Record<string, NewTicketBatch>>({});
  const [loadingBatchByTicket, setLoadingBatchByTicket] = useState<Record<string, boolean>>({});
  const [creatingBatchByTicket, setCreatingBatchByTicket] = useState<Record<string, boolean>>({});
  const [savingBatchId, setSavingBatchId] = useState<string | null>(null);
  const [categories, setCategories] = useState<TicketCategory[]>([]);
  const [categoryDraft, setCategoryDraft] = useState({ name: '', description: '', isActive: true });
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [savingCategoryId, setSavingCategoryId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<IngressosTab>('novo');
  const [notice, setNotice] = useState<Notice>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [channelFilter, setChannelFilter] = useState<'ALL' | 'PDV' | 'SITE' | 'BOTH' | 'NONE'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const api = API_BASE_URL;
  const authHeaders = useMemo<Record<string, string> | null>(
    () => (token ? { Authorization: `Bearer ${token}` } : null),
    [token]
  );

  const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : 'Erro inesperado';

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
      reader.readAsDataURL(file);
    });

  const compressImageToDataUrl = async (file: File): Promise<string> => {
    if (!file.type.startsWith('image/')) {
      throw new Error('Selecione um arquivo de imagem válido.');
    }
    const original = await readFileAsDataUrl(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Não foi possível abrir a imagem.'));
      image.src = original;
    });
    const maxWidth = 1200;
    const maxHeight = 700;
    const ratio = Math.min(1, maxWidth / img.width, maxHeight / img.height);
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Falha ao processar imagem.');
    ctx.drawImage(img, 0, 0, width, height);
    const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    return canvas.toDataURL(outputType, outputType === 'image/jpeg' ? 0.86 : undefined);
  };

  const handleNewTicketImageUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingImageKey('new');
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setNewTicket((prev) => ({ ...prev, imageUrl: dataUrl }));
      notify('success', 'Imagem do ingresso carregada. Salve para aplicar.');
    } catch (error: unknown) {
      notify('error', `Falha no upload da imagem: ${getErrorMessage(error)}`);
    } finally {
      setUploadingImageKey(null);
    }
  };

  const handleExistingTicketImageUpload = async (ticketId: string, file: File | null) => {
    if (!file) return;
    setUploadingImageKey(ticketId);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      patchTicket(ticketId, 'imageUrl', dataUrl);
      notify('success', 'Imagem do ingresso carregada. Clique em salvar.');
    } catch (error: unknown) {
      notify('error', `Falha no upload da imagem: ${getErrorMessage(error)}`);
    } finally {
      setUploadingImageKey(null);
    }
  };

  const validateTicket = (ticket: NewTicket | TicketConfig) => {
    if (!ticket.name.trim()) return 'Nome do ingresso e obrigatorio.';
    if (Number(ticket.price) < 0) return 'Preço não pode ser negativo.';
    if (!Number.isFinite(Number(ticket.price))) return 'Preço inválido.';
    if (Number(ticket.serviceFee) < 0) return 'Taxa de serviço não pode ser negativa.';
    if (!Number.isFinite(Number(ticket.serviceFee))) return 'Taxa de serviço inválida.';
    if (Number(ticket.taxRate) < 0 || Number(ticket.taxRate) > 100) {
      return 'Alíquota deve estar entre 0 e 100.';
    }
    if (!Number.isFinite(Number(ticket.taxRate))) return 'Alíquota inválida.';
    if (Number(ticket.stock) < 0) return 'Estoque não pode ser negativo.';
    if (!Number.isInteger(Number(ticket.stock))) return 'Estoque deve ser inteiro.';
    if (Number(ticket.minPerOrder) < 1) return 'Minimo por pedido deve ser >= 1.';
    if (!Number.isInteger(Number(ticket.minPerOrder))) return 'Minimo por pedido deve ser inteiro.';
    if (Number(ticket.maxPerOrder) < 1) return 'Maximo por pedido deve ser >= 1.';
    if (!Number.isInteger(Number(ticket.maxPerOrder))) return 'Maximo por pedido deve ser inteiro.';
    if (Number(ticket.minPerOrder) > Number(ticket.maxPerOrder)) {
      return 'Mínimo por pedido não pode ser maior que máximo.';
    }
    if (Number(ticket.ticketsPerUnit) < 1) return 'Entradas por unidade deve ser >= 1.';
    if (!Number.isInteger(Number(ticket.ticketsPerUnit))) return 'Entradas por unidade deve ser inteiro.';
    if (!ticket.allowPdv && !ticket.allowSite) return 'Habilite ao menos um canal de venda (PDV ou Site).';

    const saleStartAt = (ticket as NewTicket).saleStartAt ?? toLocalDateTimeInput(ticket.saleStartAt);
    const saleEndAt = (ticket as NewTicket).saleEndAt ?? toLocalDateTimeInput(ticket.saleEndAt);
    if (saleStartAt && saleEndAt) {
      const start = new Date(saleStartAt);
      const end = new Date(saleEndAt);
      if (end < start) return 'Fim de venda não pode ser anterior ao início.';
    }
    return null;
  };

  const validateBatch = (batch: NewTicketBatch | TicketBatch) => {
    if (!batch.name.trim()) return 'Nome do lote e obrigatorio.';
    if (Number(batch.price) < 0) return 'Preço do lote não pode ser negativo.';
    if (!Number.isFinite(Number(batch.price))) return 'Preço do lote inválido.';
    if (!Number.isInteger(Number(batch.priority)) || Number(batch.priority) < 1) {
      return 'Prioridade do lote deve ser inteiro >= 1.';
    }
    if (!batch.startsAt) return 'Inicio do lote e obrigatorio.';
    const startsAt = new Date(batch.startsAt);
    if (Number.isNaN(startsAt.getTime())) return 'Início do lote inválido.';
    if (batch.endsAt) {
      const endsAt = new Date(batch.endsAt);
      if (Number.isNaN(endsAt.getTime())) return 'Fim do lote inválido.';
      if (endsAt < startsAt) return 'Fim do lote não pode ser anterior ao início.';
    }
    return null;
  };

  const loadBatches = useCallback(
    async (ticketId: string) => {
      if (!token) return;
      setLoadingBatchByTicket((prev) => ({ ...prev, [ticketId]: true }));
      try {
        const res = await fetch(`${api}/tickets/config/${ticketId}/batches`, {
          headers: authHeaders ?? undefined,
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || 'Falha ao carregar lotes');
        setBatchesByTicket((prev) => ({ ...prev, [ticketId]: Array.isArray(data) ? data : [] }));
      } catch (error) {
        notify('error', `Erro ao carregar lotes: ${getErrorMessage(error)}`);
      } finally {
        setLoadingBatchByTicket((prev) => ({ ...prev, [ticketId]: false }));
      }
    },
    [token, api, authHeaders]
  );

  const loadTickets = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${api}/tickets/config`, { headers: authHeaders ?? undefined });
      if (!res.ok) throw new Error('Falha ao carregar ingressos');
      const data = await res.json();
      const normalized = Array.isArray(data) ? data : [];
      setTickets(normalized);
      await Promise.all(
        normalized.map(async (ticket: TicketConfig) => {
          await loadBatches(ticket.id);
          setNewBatchByTicket((prev) => ({ ...prev, [ticket.id]: prev[ticket.id] || emptyNewBatch() }));
        })
      );
    } catch (error: unknown) {
      notify('error', `Erro ao carregar ingressos: ${getErrorMessage(error)}`);
    } finally {
      setLoading(false);
    }
  }, [token, authHeaders, loadBatches]);

  const loadCategories = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${api}/tickets/categories`, { headers: authHeaders ?? undefined });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Falha ao carregar categorias');
      setCategories(Array.isArray(data) ? data : []);
    } catch (error: unknown) {
      notify('error', `Erro ao carregar categorias: ${getErrorMessage(error)}`);
    }
  }, [token, api, authHeaders]);

  useEffect(() => {
    loadTickets();
    loadCategories();
  }, [loadTickets, loadCategories]);

  const createCategory = async () => {
    if (!token) return;
    if (!categoryDraft.name.trim()) {
      notify('error', 'Nome da categoria é obrigatório.');
      return;
    }
    setCreatingCategory(true);
    try {
      const res = await fetch(`${api}/tickets/categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify({
          name: categoryDraft.name.trim(),
          description: categoryDraft.description.trim() || null,
          isActive: categoryDraft.isActive,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Falha ao criar categoria');
      setCategoryDraft({ name: '', description: '', isActive: true });
      await loadCategories();
      notify('success', 'Categoria criada com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao criar categoria: ${getErrorMessage(error)}`);
    } finally {
      setCreatingCategory(false);
    }
  };

  const patchCategory = (
    id: string,
    field: keyof TicketCategory,
    value: string | number | boolean | null
  ) => {
    setCategories((prev) =>
      prev.map((category) => (category.id === id ? { ...category, [field]: value } : category))
    );
  };

  const saveCategory = async (category: TicketCategory) => {
    if (!token) return;
    if (!category.name.trim()) {
      notify('error', 'Nome da categoria é obrigatório.');
      return;
    }

    setSavingCategoryId(category.id);
    try {
      const res = await fetch(`${api}/tickets/categories/${category.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify({
          name: category.name.trim(),
          description: (category.description || '').trim() || null,
          isActive: category.isActive,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Falha ao salvar categoria');
      await loadCategories();
      await loadTickets();
      notify('success', `Categoria "${category.name}" atualizada.`);
    } catch (error: unknown) {
      notify('error', `Erro ao salvar categoria: ${getErrorMessage(error)}`);
    } finally {
      setSavingCategoryId(null);
    }
  };

  const removeCategory = async (category: TicketCategory) => {
    if (!token) return;
    if (!confirm(`Excluir categoria "${category.name}"?`)) return;
    try {
      const res = await fetch(`${api}/tickets/categories/${category.id}`, {
        method: 'DELETE',
        headers: authHeaders ?? undefined,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Falha ao excluir categoria');
      }
      await loadCategories();
      notify('success', `Categoria "${category.name}" removida.`);
    } catch (error: unknown) {
      notify('error', `Erro ao excluir categoria: ${getErrorMessage(error)}`);
    }
  };

  const saveTicket = async (ticket: TicketConfig) => {
    if (!token) return;
    const validation = validateTicket(ticket);
    if (validation) {
      notify('error', `Ingresso "${ticket.name || 'sem nome'}": ${validation}`);
      return;
    }

    setSavingId(ticket.id);
    try {
      const res = await fetch(`${api}/tickets/config/${ticket.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify({
          name: ticket.name.trim(),
          code: (ticket.code || '').trim() || null,
          category: (ticket.category || '').trim() || null,
          imageUrl: (ticket.imageUrl || '').trim() || null,
          imageFit: ticket.imageFit === 'COVER' ? 'COVER' : 'CONTAIN',
          description: (ticket.description || '').trim(),
          price: Number(ticket.price),
          serviceFee: Number(ticket.serviceFee),
          taxRate: Number(ticket.taxRate),
          stock: Number(ticket.stock),
          minPerOrder: Number(ticket.minPerOrder),
          maxPerOrder: Number(ticket.maxPerOrder),
          isActive: ticket.isActive,
          allowCourtesy: ticket.allowCourtesy,
          allowPdv: ticket.allowPdv,
          allowSite: ticket.allowSite,
          saleStartAt: ticket.saleStartAt || null,
          saleEndAt: ticket.saleEndAt || null,
          sessionDate: ticket.sessionDate || null,
          ticketsPerUnit: Number(ticket.ticketsPerUnit),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Falha ao salvar ingresso');
      notify('success', `Ingresso "${ticket.name}" atualizado com sucesso.`);
    } catch (error: unknown) {
      notify('error', `Erro ao salvar ingresso: ${getErrorMessage(error)}`);
    } finally {
      setSavingId(null);
    }
  };

  const createTicket = async () => {
    if (!token) return;
    const validation = validateTicket(newTicket);
    if (validation) {
      notify('error', validation);
      return;
    }
    if (!newTicket.category.trim()) {
      notify('error', 'Categoria é obrigatória para criar ingresso.');
      return;
    }

    setCreating(true);
    try {
      const res = await fetch(`${api}/tickets/config`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify({
          name: newTicket.name.trim(),
          code: newTicket.code.trim() || undefined,
          category: newTicket.category.trim() || undefined,
          imageUrl: newTicket.imageUrl.trim() || undefined,
          imageFit: newTicket.imageFit,
          description: newTicket.description.trim(),
          price: Number(newTicket.price),
          serviceFee: Number(newTicket.serviceFee),
          taxRate: Number(newTicket.taxRate),
          stock: Number(newTicket.stock),
          minPerOrder: Number(newTicket.minPerOrder),
          maxPerOrder: Number(newTicket.maxPerOrder),
          isActive: newTicket.isActive,
          allowCourtesy: newTicket.allowCourtesy,
          allowPdv: newTicket.allowPdv,
          allowSite: newTicket.allowSite,
          saleStartAt: newTicket.saleStartAt || undefined,
          saleEndAt: newTicket.saleEndAt || undefined,
          sessionDate: newTicket.sessionDate || undefined,
          ticketsPerUnit: Number(newTicket.ticketsPerUnit),
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Falha ao criar ingresso');
      setNewTicket(emptyNew);
      await loadTickets();
      notify('success', 'Novo ingresso criado com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao criar ingresso: ${getErrorMessage(error)}`);
    } finally {
      setCreating(false);
    }
  };

  const removeTicket = async (id: string, name: string) => {
    if (!token) return;
    if (!confirm(`Excluir ingresso "${name}"?`)) return;

    try {
      const res = await fetch(`${api}/tickets/config/${id}`, {
        method: 'DELETE',
        headers: authHeaders ?? undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Falha ao excluir ingresso');
      setTickets((prev) => prev.filter((ticket) => ticket.id !== id));
      notify('success', `Ingresso "${name}" removido.`);
    } catch (error: unknown) {
      notify('error', `Erro ao excluir ingresso: ${getErrorMessage(error)}`);
    }
  };

  const patchNewBatch = (
    ticketId: string,
    field: keyof NewTicketBatch,
    value: string | number | boolean
  ) => {
    setNewBatchByTicket((prev) => ({
      ...prev,
      [ticketId]: { ...(prev[ticketId] || emptyNewBatch()), [field]: value },
    }));
  };

  const patchBatch = (
    ticketId: string,
    batchId: string,
    field: keyof TicketBatch,
    value: string | number | boolean | null
  ) => {
    setBatchesByTicket((prev) => ({
      ...prev,
      [ticketId]: (prev[ticketId] || []).map((b) => (b.id === batchId ? { ...b, [field]: value } : b)),
    }));
  };

  const createBatch = async (ticketId: string) => {
    if (!token) return;
    const draft = newBatchByTicket[ticketId] || emptyNewBatch();
    const validation = validateBatch(draft);
    if (validation) {
      notify('error', validation);
      return;
    }

    setCreatingBatchByTicket((prev) => ({ ...prev, [ticketId]: true }));
    try {
      const res = await fetch(`${api}/tickets/config/${ticketId}/batches`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify({
          name: draft.name.trim(),
          salesChannel: draft.salesChannel,
          price: Number(draft.price),
          startsAt: draft.startsAt,
          endsAt: draft.endsAt || null,
          priority: Number(draft.priority),
          isActive: draft.isActive,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Falha ao criar lote');
      setNewBatchByTicket((prev) => ({ ...prev, [ticketId]: emptyNewBatch() }));
      await loadBatches(ticketId);
      notify('success', `Lote "${draft.name}" criado com sucesso.`);
    } catch (error: unknown) {
      notify('error', `Erro ao criar lote: ${getErrorMessage(error)}`);
    } finally {
      setCreatingBatchByTicket((prev) => ({ ...prev, [ticketId]: false }));
    }
  };

  const saveBatch = async (ticketId: string, batch: TicketBatch) => {
    if (!token) return;
    const validation = validateBatch(batch);
    if (validation) {
      notify('error', `Lote "${batch.name || 'sem nome'}": ${validation}`);
      return;
    }

    setSavingBatchId(batch.id);
    try {
      const res = await fetch(`${api}/tickets/config/${ticketId}/batches/${batch.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify({
          name: batch.name.trim(),
          salesChannel: batch.salesChannel,
          price: Number(batch.price),
          startsAt: batch.startsAt,
          endsAt: batch.endsAt || null,
          priority: Number(batch.priority),
          isActive: batch.isActive,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Falha ao salvar lote');
      await loadBatches(ticketId);
      notify('success', `Lote "${batch.name}" atualizado.`);
    } catch (error: unknown) {
      notify('error', `Erro ao salvar lote: ${getErrorMessage(error)}`);
    } finally {
      setSavingBatchId(null);
    }
  };

  const removeBatch = async (ticketId: string, batchId: string, name: string) => {
    if (!token) return;
    if (!confirm(`Excluir lote "${name}"?`)) return;
    try {
      const res = await fetch(`${api}/tickets/config/${ticketId}/batches/${batchId}`, {
        method: 'DELETE',
        headers: authHeaders ?? undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Falha ao excluir lote');
      setBatchesByTicket((prev) => ({
        ...prev,
        [ticketId]: (prev[ticketId] || []).filter((batch) => batch.id !== batchId),
      }));
      notify('success', `Lote "${name}" removido.`);
    } catch (error: unknown) {
      notify('error', `Erro ao excluir lote: ${getErrorMessage(error)}`);
    }
  };

  const patchTicket = (
    id: string,
    field: keyof TicketConfig,
    value: string | number | boolean | null
  ) => {
    setTickets((prev) =>
      prev.map((ticket) => (ticket.id === id ? { ...ticket, [field]: value } : ticket))
    );
  };

  const categoryOptions = useMemo(() => {
    const values = new Set<string>();
    tickets.forEach((ticket) => {
      const category = (ticket.category || '').trim();
      if (category) values.add(category);
    });
    return Array.from(values).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return tickets
      .filter((ticket) => {
        if (statusFilter === 'ACTIVE' && !ticket.isActive) return false;
        if (statusFilter === 'INACTIVE' && ticket.isActive) return false;

        if (channelFilter === 'PDV' && !ticket.allowPdv) return false;
        if (channelFilter === 'SITE' && !ticket.allowSite) return false;
        if (channelFilter === 'BOTH' && !(ticket.allowPdv && ticket.allowSite)) return false;
        if (channelFilter === 'NONE' && (ticket.allowPdv || ticket.allowSite)) return false;

        if (categoryFilter !== 'ALL') {
          const currentCategory = (ticket.category || '').trim() || 'Sem categoria';
          if (currentCategory !== categoryFilter) return false;
        }

        if (!query) return true;
        const haystack = [
          ticket.name,
          ticket.code || '',
          ticket.category || '',
          ticket.description || '',
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [tickets, searchTerm, statusFilter, channelFilter, categoryFilter]);

  const activeCount = useMemo(() => tickets.filter((ticket) => ticket.isActive).length, [tickets]);
  const bothChannelsCount = useMemo(
    () => tickets.filter((ticket) => ticket.allowPdv && ticket.allowSite).length,
    [tickets]
  );

  if (loading) {
    return <div className="p-3 sm:p-4 md:p-6 text-gray-600">Carregando configuracoes de ingressos...</div>;
  }

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Configurações de Ingressos</h1>
        <p className="text-sm text-gray-500 mt-1">
          Cadastro completo de bilheteria: precificacao, regras de venda, janela de comercializacao e controle de disponibilidade.
        </p>
      </div>

      <CenteredNotice notice={notice} />

      <section className={card}>
        <div className="overflow-x-auto pb-1">
          <div className="flex w-max min-w-full gap-2">
          {[
            { id: 'novo', label: 'Novo Ingresso' },
            { id: 'catalogo', label: `Catálogo e Lotes (${tickets.length})` },
            { id: 'categorias', label: `Categorias (${categories.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as IngressosTab)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border ${
                activeTab === tab.id
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Ativos</p>
            <p className="text-lg font-bold text-emerald-900">{activeCount}</p>
          </div>
          <div className="rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-cyan-700">PDV + Site</p>
            <p className="text-lg font-bold text-cyan-900">{bothChannelsCount}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Categorias</p>
            <p className="text-lg font-bold text-slate-900">{categories.length}</p>
          </div>
        </div>
      </section>

      {activeTab === 'novo' && (
      <section className={card}>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h2 className="text-lg font-semibold text-gray-800">Criar novo ingresso</h2>
          <button
            onClick={createTicket}
            disabled={creating}
            className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 disabled:opacity-60 text-sm font-semibold w-full md:w-auto"
          >
            {creating ? 'Criando...' : 'Criar ingresso'}
          </button>
        </div>

        <div className="space-y-4">
          <div className={subCard}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Identificação</p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className={label}>Nome*</label>
                <input className={input} value={newTicket.name} onChange={(e) => setNewTicket({ ...newTicket, name: e.target.value })} />
              </div>
              <div>
                <label className={label}>Código</label>
                <input className={input} value={newTicket.code} onChange={(e) => setNewTicket({ ...newTicket, code: e.target.value })} />
              </div>
              <div>
                <label className={label}>Categoria*</label>
                <input className={input} list="ticket-category-options" value={newTicket.category} onChange={(e) => setNewTicket({ ...newTicket, category: e.target.value })} />
              </div>
              <div>
                <label className={label}>Descrição</label>
                <input className={input} value={newTicket.description} onChange={(e) => setNewTicket({ ...newTicket, description: e.target.value })} />
              </div>
            </div>
          </div>

          <div className={subCard}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Imagem do ingresso</p>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <label className={label}>Imagem (URL)</label>
                <input className={input} placeholder="https://... ou /branding/meia.png" value={newTicket.imageUrl} onChange={(e) => setNewTicket({ ...newTicket, imageUrl: e.target.value })} />
                <div className="mt-2 flex items-center gap-3">
                  <input type="file" accept="image/*" onChange={(e) => void handleNewTicketImageUpload(e.target.files?.[0] || null)} className="block w-full text-xs text-gray-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200" />
                  {uploadingImageKey === 'new' && <span className="whitespace-nowrap text-xs font-semibold text-cyan-700">Processando...</span>}
                </div>
              </div>
              <div>
                <label className={label}>Ajuste da imagem</label>
                <select className={input} value={newTicket.imageFit} onChange={(e) => setNewTicket({ ...newTicket, imageFit: e.target.value as 'CONTAIN' | 'COVER' })}>
                  <option value="CONTAIN">Encaixar (inteira)</option>
                  <option value="COVER">Preencher (pode cortar)</option>
                </select>
                {newTicket.imageUrl && <img src={newTicket.imageUrl} alt="Preview novo ingresso" className={`mt-3 h-20 w-36 rounded-md border border-gray-200 bg-gray-50 ${newTicket.imageFit === 'COVER' ? 'object-cover' : 'object-contain'} p-0.5`} />}
              </div>
            </div>
          </div>

          <div className={subCard}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Comercial</p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div><label className={label}>Preço (R$)*</label><input className={input} type="number" min={0} step="0.01" value={newTicket.price} onChange={(e) => setNewTicket({ ...newTicket, price: Number(e.target.value) })} /></div>
              <div><label className={label}>Taxa serviço (R$)</label><input className={input} type="number" min={0} step="0.01" value={newTicket.serviceFee} onChange={(e) => setNewTicket({ ...newTicket, serviceFee: Number(e.target.value) })} /></div>
              <div><label className={label}>Alíquota (%)</label><input className={input} type="number" min={0} max={100} step="0.01" value={newTicket.taxRate} onChange={(e) => setNewTicket({ ...newTicket, taxRate: Number(e.target.value) })} /></div>
              <div><label className={label}>Estoque*</label><input className={input} type="number" min={0} step={1} value={newTicket.stock} onChange={(e) => setNewTicket({ ...newTicket, stock: Number(e.target.value) })} /></div>
              <div><label className={label}>Min/pedido*</label><input className={input} type="number" min={1} step={1} value={newTicket.minPerOrder} onChange={(e) => setNewTicket({ ...newTicket, minPerOrder: Number(e.target.value) })} /></div>
              <div><label className={label}>Max/pedido*</label><input className={input} type="number" min={1} step={1} value={newTicket.maxPerOrder} onChange={(e) => setNewTicket({ ...newTicket, maxPerOrder: Number(e.target.value) })} /></div>
              <div><label className={label}>Entradas/unidade*</label><input className={input} type="number" min={1} step={1} value={newTicket.ticketsPerUnit} onChange={(e) => setNewTicket({ ...newTicket, ticketsPerUnit: Number(e.target.value) })} /></div>
            </div>
          </div>

          <div className={subCard}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Canais e período de venda</p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div className="grid grid-cols-2 gap-3 md:col-span-2">
                <label className="mt-7 flex items-center gap-2 text-sm"><input type="checkbox" checked={newTicket.isActive} onChange={(e) => setNewTicket({ ...newTicket, isActive: e.target.checked })} />Ativo</label>
                <label className="mt-7 flex items-center gap-2 text-sm"><input type="checkbox" checked={newTicket.allowCourtesy} onChange={(e) => setNewTicket({ ...newTicket, allowCourtesy: e.target.checked })} />Cortesia</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={newTicket.allowPdv} onChange={(e) => setNewTicket({ ...newTicket, allowPdv: e.target.checked })} />Venda PDV</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={newTicket.allowSite} onChange={(e) => setNewTicket({ ...newTicket, allowSite: e.target.checked })} />Venda Site</label>
              </div>
              <div><label className={label}>Início vendas</label><input className={input} type="datetime-local" value={newTicket.saleStartAt} onChange={(e) => setNewTicket({ ...newTicket, saleStartAt: e.target.value })} /></div>
              <div><label className={label}>Fim vendas</label><input className={input} type="datetime-local" value={newTicket.saleEndAt} onChange={(e) => setNewTicket({ ...newTicket, saleEndAt: e.target.value })} /></div>
              <div><label className={label}>Data sessão</label><input className={input} type="datetime-local" value={newTicket.sessionDate} onChange={(e) => setNewTicket({ ...newTicket, sessionDate: e.target.value })} /></div>
            </div>
          </div>
        </div>
      </section>
      )}

      {activeTab === 'catalogo' && (
      <section className={card}>
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <h2 className="text-lg font-semibold text-gray-800">Ingressos cadastrados</h2>
          <div className="text-xs text-gray-600">
            {filteredTickets.length} de {tickets.length} exibidos | Ativos: {activeCount} | PDV+Site: {bothChannelsCount}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-2 lg:grid-cols-6">
          <div className="md:col-span-2 lg:col-span-2">
            <label className={label}>Pesquisa</label>
            <input
              className={input}
              placeholder="Nome, código, categoria ou descrição"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div>
            <label className={label}>Status</label>
            <select className={input} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}>
              <option value="ALL">Todos</option>
              <option value="ACTIVE">Ativos</option>
              <option value="INACTIVE">Inativos</option>
            </select>
          </div>
          <div>
            <label className={label}>Canal</label>
            <select className={input} value={channelFilter} onChange={(e) => setChannelFilter(e.target.value as 'ALL' | 'PDV' | 'SITE' | 'BOTH' | 'NONE')}>
              <option value="ALL">Todos</option>
              <option value="PDV">Somente PDV</option>
              <option value="SITE">Somente Site</option>
              <option value="BOTH">PDV + Site</option>
              <option value="NONE">Sem canal</option>
            </select>
          </div>
          <div>
            <label className={label}>Categoria</label>
            <select className={input} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="ALL">Todas</option>
              <option value="Sem categoria">Sem categoria</option>
              {categoryOptions.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end lg:col-span-2">
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('ALL');
                setChannelFilter('ALL');
                setCategoryFilter('ALL');
              }}
              className="w-full bg-slate-700 text-white px-3 py-2 rounded-lg hover:bg-slate-800 text-sm font-semibold"
            >
              Limpar filtros
            </button>
          </div>
        </div>

        {tickets.length === 0 && (
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
            Nenhum ingresso cadastrado.
          </div>
        )}
        {tickets.length > 0 && filteredTickets.length === 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Nenhum ingresso encontrado para os filtros informados.
          </div>
        )}

        <div className="space-y-4">
          {filteredTickets.map((ticket) => (
            <div key={ticket.id} className="space-y-3 rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2">
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-700">
                  {(ticket.category || 'Sem categoria').trim() || 'Sem categoria'}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ticket.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                  {ticket.isActive ? 'Ativo' : 'Inativo'}
                </span>
                <span className="rounded-full bg-cyan-100 px-2 py-0.5 text-xs font-semibold text-cyan-700">
                  {ticket.allowPdv && ticket.allowSite ? 'PDV + Site' : ticket.allowPdv ? 'PDV' : ticket.allowSite ? 'Site' : 'Sem canal'}
                </span>
                {ticket.code && (
                  <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                    Código: {ticket.code}
                  </span>
                )}
              </div>
              {(() => {
                const now = new Date();
                const batches = batchesByTicket[ticket.id] || [];
                const pdvPreview = resolveChannelPreview(ticket, batches, 'PDV', now);
                const sitePreview = resolveChannelPreview(ticket, batches, 'SITE', now);

                return (
                  <div className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2">
                    <p className="text-xs font-semibold text-blue-800 mb-2">
                      Simulacao de preco agora ({now.toLocaleString('pt-BR')})
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                      <div className="rounded-md border border-blue-200 bg-white px-3 py-2">
                        <p className="font-semibold text-gray-700">PDV</p>
                        {pdvPreview.available ? (
                          <p className="text-gray-800">
                            R$ {Number(pdvPreview.price || 0).toFixed(2)}{' '}
                            <span className="text-xs text-gray-500">
                              ({pdvPreview.source === 'BATCH' ? `lote: ${pdvPreview.batchName}` : 'preco base'})
                            </span>
                          </p>
                        ) : (
                          <p className="text-red-600 text-xs">{pdvPreview.reason}</p>
                        )}
                      </div>
                      <div className="rounded-md border border-blue-200 bg-white px-3 py-2">
                        <p className="font-semibold text-gray-700">Site</p>
                        {sitePreview.available ? (
                          <p className="text-gray-800">
                            R$ {Number(sitePreview.price || 0).toFixed(2)}{' '}
                            <span className="text-xs text-gray-500">
                              ({sitePreview.source === 'BATCH' ? `lote: ${sitePreview.batchName}` : 'preco base'})
                            </span>
                          </p>
                        ) : (
                          <p className="text-red-600 text-xs">{sitePreview.reason}</p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className={label}>Nome</label>
                  <input className={input} value={ticket.name} onChange={(e) => patchTicket(ticket.id, 'name', e.target.value)} />
                </div>
                <div>
                  <label className={label}>Codigo</label>
                  <input className={input} value={ticket.code || ''} onChange={(e) => patchTicket(ticket.id, 'code', e.target.value)} />
                </div>
                <div>
                  <label className={label}>Categoria</label>
                  <input
                    className={input}
                    list="ticket-category-options"
                    value={ticket.category || ''}
                    onChange={(e) => patchTicket(ticket.id, 'category', e.target.value)}
                  />
                </div>
                <div>
                  <label className={label}>Descrição</label>
                  <input className={input} value={ticket.description || ''} onChange={(e) => patchTicket(ticket.id, 'description', e.target.value)} />
                </div>
                <div className="lg:col-span-2">
                  <label className={label}>Imagem (URL)</label>
                  <input
                    className={input}
                    placeholder="https://... ou /branding/meia.png"
                    value={ticket.imageUrl || ''}
                    onChange={(e) => patchTicket(ticket.id, 'imageUrl', e.target.value)}
                  />
                  <div className="mt-2 flex items-center gap-3">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleExistingTicketImageUpload(ticket.id, e.target.files?.[0] || null)}
                      className="block w-full text-xs text-gray-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
                    />
                    {uploadingImageKey === ticket.id && (
                      <span className="text-xs font-semibold text-cyan-700 whitespace-nowrap">Processando...</span>
                    )}
                  </div>
                  {!!ticket.imageUrl && (
                    <img
                      src={ticket.imageUrl}
                      alt={`Preview ${ticket.name}`}
                      className={`mt-2 h-16 w-28 rounded-md border border-gray-200 bg-gray-50 ${ticket.imageFit === 'COVER' ? 'object-cover' : 'object-contain'} p-0.5`}
                    />
                  )}
                </div>
                <div>
                  <label className={label}>Ajuste da imagem</label>
                  <select
                    className={input}
                    value={ticket.imageFit === 'COVER' ? 'COVER' : 'CONTAIN'}
                    onChange={(e) => patchTicket(ticket.id, 'imageFit', e.target.value as 'CONTAIN' | 'COVER')}
                  >
                    <option value="CONTAIN">Encaixar (inteira)</option>
                    <option value="COVER">Preencher (pode cortar)</option>
                  </select>
                </div>
                <div>
                  <label className={label}>Preço (R$)</label>
                  <input className={input} type="number" min={0} step="0.01" value={ticket.price} onChange={(e) => patchTicket(ticket.id, 'price', Number(e.target.value))} />
                </div>
                <div>
                  <label className={label}>Taxa serviço</label>
                  <input className={input} type="number" min={0} step="0.01" value={ticket.serviceFee ?? 0} onChange={(e) => patchTicket(ticket.id, 'serviceFee', Number(e.target.value))} />
                </div>
                <div>
                  <label className={label}>Alíquota (%)</label>
                  <input className={input} type="number" min={0} max={100} step="0.01" value={ticket.taxRate ?? 0} onChange={(e) => patchTicket(ticket.id, 'taxRate', Number(e.target.value))} />
                </div>
                <div>
                  <label className={label}>Estoque</label>
                  <input className={input} type="number" min={0} step={1} value={ticket.stock} onChange={(e) => patchTicket(ticket.id, 'stock', Number(e.target.value))} />
                </div>
                <div>
                  <label className={label}>Min/pedido</label>
                  <input className={input} type="number" min={1} step={1} value={ticket.minPerOrder ?? 1} onChange={(e) => patchTicket(ticket.id, 'minPerOrder', Number(e.target.value))} />
                </div>
                <div>
                  <label className={label}>Max/pedido</label>
                  <input className={input} type="number" min={1} step={1} value={ticket.maxPerOrder ?? 10} onChange={(e) => patchTicket(ticket.id, 'maxPerOrder', Number(e.target.value))} />
                </div>
                <div>
                  <label className={label}>Entradas/unidade</label>
                  <input className={input} type="number" min={1} step={1} value={ticket.ticketsPerUnit} onChange={(e) => patchTicket(ticket.id, 'ticketsPerUnit', Number(e.target.value))} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex items-center gap-2 text-sm mt-7">
                    <input type="checkbox" checked={ticket.isActive ?? true} onChange={(e) => patchTicket(ticket.id, 'isActive', e.target.checked)} />
                    Ativo
                  </label>
                  <label className="flex items-center gap-2 text-sm mt-7">
                    <input type="checkbox" checked={ticket.allowCourtesy ?? false} onChange={(e) => patchTicket(ticket.id, 'allowCourtesy', e.target.checked)} />
                    Cortesia
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={ticket.allowPdv ?? true} onChange={(e) => patchTicket(ticket.id, 'allowPdv', e.target.checked)} />
                    Venda PDV
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={ticket.allowSite ?? true} onChange={(e) => patchTicket(ticket.id, 'allowSite', e.target.checked)} />
                    Venda Site
                  </label>
                </div>
                <div>
                  <label className={label}>Inicio vendas</label>
                  <input
                    className={input}
                    type="datetime-local"
                    value={toLocalDateTimeInput(ticket.saleStartAt)}
                    onChange={(e) => patchTicket(ticket.id, 'saleStartAt', e.target.value || null)}
                  />
                </div>
                <div>
                  <label className={label}>Fim vendas</label>
                  <input
                    className={input}
                    type="datetime-local"
                    value={toLocalDateTimeInput(ticket.saleEndAt)}
                    onChange={(e) => patchTicket(ticket.id, 'saleEndAt', e.target.value || null)}
                  />
                </div>
                <div>
                  <label className={label}>Data sessão</label>
                  <input
                    className={input}
                    type="datetime-local"
                    value={toLocalDateTimeInput(ticket.sessionDate)}
                    onChange={(e) => patchTicket(ticket.id, 'sessionDate', e.target.value || null)}
                  />
                </div>
              </div>

              <div className="flex items-end gap-2">
                <button
                  onClick={() => saveTicket(ticket)}
                  disabled={savingId === ticket.id}
                  className="bg-blue-600 text-white px-3 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
                >
                  {savingId === ticket.id ? 'Salvando...' : 'Salvar'}
                </button>
                <button
                  onClick={() => removeTicket(ticket.id, ticket.name)}
                  disabled={savingId === ticket.id}
                  className="bg-red-600 text-white px-3 py-2 rounded-lg hover:bg-red-700 disabled:opacity-60 text-sm font-semibold"
                >
                  Excluir
                </button>
              </div>

              <div className="border-t border-gray-200 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-800">Lotes de preco (virada automatica)</h3>
                  {loadingBatchByTicket[ticket.id] && (
                    <span className="text-xs text-gray-500">Carregando lotes...</span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-3">
                  <div>
                    <label className={label}>Nome lote</label>
                    <input
                      className={input}
                      value={newBatchByTicket[ticket.id]?.name || ''}
                      onChange={(e) => patchNewBatch(ticket.id, 'name', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className={label}>Canal</label>
                    <select
                      className={input}
                      value={newBatchByTicket[ticket.id]?.salesChannel || 'BOTH'}
                      onChange={(e) =>
                        patchNewBatch(ticket.id, 'salesChannel', e.target.value as 'PDV' | 'SITE' | 'BOTH')
                      }
                    >
                      <option value="BOTH">Ambos</option>
                      <option value="PDV">PDV</option>
                      <option value="SITE">Site</option>
                    </select>
                  </div>
                  <div>
                    <label className={label}>Preço</label>
                    <input
                      className={input}
                      type="number"
                      min={0}
                      step="0.01"
                      value={newBatchByTicket[ticket.id]?.price ?? 0}
                      onChange={(e) => patchNewBatch(ticket.id, 'price', Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <label className={label}>Inicio</label>
                    <input
                      className={input}
                      type="datetime-local"
                      value={newBatchByTicket[ticket.id]?.startsAt || ''}
                      onChange={(e) => patchNewBatch(ticket.id, 'startsAt', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className={label}>Fim</label>
                    <input
                      className={input}
                      type="datetime-local"
                      value={newBatchByTicket[ticket.id]?.endsAt || ''}
                      onChange={(e) => patchNewBatch(ticket.id, 'endsAt', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className={label}>Prioridade</label>
                    <input
                      className={input}
                      type="number"
                      min={1}
                      step={1}
                      value={newBatchByTicket[ticket.id]?.priority ?? 1}
                      onChange={(e) => patchNewBatch(ticket.id, 'priority', Number(e.target.value))}
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={newBatchByTicket[ticket.id]?.isActive ?? true}
                        onChange={(e) => patchNewBatch(ticket.id, 'isActive', e.target.checked)}
                      />
                      Ativo
                    </label>
                    <button
                      onClick={() => createBatch(ticket.id)}
                      disabled={creatingBatchByTicket[ticket.id]}
                      className="bg-green-600 text-white px-3 py-2 rounded-lg hover:bg-green-700 disabled:opacity-60 text-sm font-semibold"
                    >
                      {creatingBatchByTicket[ticket.id] ? 'Criando...' : 'Novo lote'}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {(batchesByTicket[ticket.id] || []).length === 0 && (
                    <p className="text-sm text-gray-500">Nenhum lote cadastrado. O sistema usa o preco base do ingresso.</p>
                  )}

                  {(batchesByTicket[ticket.id] || []).map((batch) => (
                    <div
                      key={batch.id}
                      className="border border-gray-200 rounded-lg p-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-3"
                    >
                      <div>
                        <label className={label}>Nome</label>
                        <input
                          className={input}
                          value={batch.name}
                          onChange={(e) => patchBatch(ticket.id, batch.id, 'name', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className={label}>Canal</label>
                        <select
                          className={input}
                          value={batch.salesChannel}
                          onChange={(e) =>
                            patchBatch(ticket.id, batch.id, 'salesChannel', e.target.value as 'PDV' | 'SITE' | 'BOTH')
                          }
                        >
                          <option value="BOTH">Ambos</option>
                          <option value="PDV">PDV</option>
                          <option value="SITE">Site</option>
                        </select>
                      </div>
                      <div>
                        <label className={label}>Preço</label>
                        <input
                          className={input}
                          type="number"
                          min={0}
                          step="0.01"
                          value={batch.price}
                          onChange={(e) => patchBatch(ticket.id, batch.id, 'price', Number(e.target.value))}
                        />
                      </div>
                      <div>
                        <label className={label}>Inicio</label>
                        <input
                          className={input}
                          type="datetime-local"
                          value={toLocalDateTimeInput(batch.startsAt)}
                          onChange={(e) => patchBatch(ticket.id, batch.id, 'startsAt', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className={label}>Fim</label>
                        <input
                          className={input}
                          type="datetime-local"
                          value={toLocalDateTimeInput(batch.endsAt)}
                          onChange={(e) => patchBatch(ticket.id, batch.id, 'endsAt', e.target.value || null)}
                        />
                      </div>
                      <div>
                        <label className={label}>Prioridade</label>
                        <input
                          className={input}
                          type="number"
                          min={1}
                          step={1}
                          value={batch.priority}
                          onChange={(e) => patchBatch(ticket.id, batch.id, 'priority', Number(e.target.value))}
                        />
                      </div>
                      <div className="flex items-end gap-2">
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={batch.isActive}
                            onChange={(e) => patchBatch(ticket.id, batch.id, 'isActive', e.target.checked)}
                          />
                          Ativo
                        </label>
                        <button
                          onClick={() => saveBatch(ticket.id, batch)}
                          disabled={savingBatchId === batch.id}
                          className="bg-blue-600 text-white px-3 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
                        >
                          {savingBatchId === batch.id ? 'Salvando...' : 'Salvar lote'}
                        </button>
                        <button
                          onClick={() => removeBatch(ticket.id, batch.id, batch.name)}
                          disabled={savingBatchId === batch.id}
                          className="bg-red-600 text-white px-3 py-2 rounded-lg hover:bg-red-700 disabled:opacity-60 text-sm font-semibold"
                        >
                          Excluir lote
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
      )}

      {activeTab === 'categorias' && (
      <section className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-gray-800">Cadastro de categorias</h2>
          <button
            onClick={loadCategories}
            className="bg-slate-700 text-white px-4 py-2 rounded-lg hover:bg-slate-800 text-sm font-semibold"
          >
            Atualizar
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
          <div>
            <label className={label}>Nome*</label>
            <input
              className={input}
              value={categoryDraft.name}
              onChange={(e) => setCategoryDraft((prev) => ({ ...prev, name: e.target.value }))}
            />
          </div>
          <div className="md:col-span-2">
            <label className={label}>Descrição</label>
            <input
              className={input}
              value={categoryDraft.description}
              onChange={(e) => setCategoryDraft((prev) => ({ ...prev, description: e.target.value }))}
            />
          </div>
          <div className="flex items-end gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={categoryDraft.isActive}
                onChange={(e) => setCategoryDraft((prev) => ({ ...prev, isActive: e.target.checked }))}
              />
              Ativa
            </label>
            <button
              onClick={createCategory}
              disabled={creatingCategory}
              className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold"
            >
              {creatingCategory ? 'Criando...' : 'Cadastrar'}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {categories.length === 0 && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
              Nenhuma categoria cadastrada.
            </div>
          )}

          {categories.map((category) => (
            <div key={category.id} className="grid grid-cols-1 md:grid-cols-6 gap-3 border border-gray-200 rounded-lg p-3">
              <div>
                <label className={label}>Nome</label>
                <input
                  className={input}
                  value={category.name}
                  onChange={(e) => patchCategory(category.id, 'name', e.target.value)}
                />
              </div>
              <div className="md:col-span-2">
                <label className={label}>Descrição</label>
                <input
                  className={input}
                  value={category.description || ''}
                  onChange={(e) => patchCategory(category.id, 'description', e.target.value)}
                />
              </div>
              <div>
                <label className={label}>Uso em ingressos</label>
                <div className="h-[38px] flex items-center px-3 rounded-lg border border-gray-200 bg-gray-50 text-sm font-semibold text-slate-700">
                  {category.usageCount}
                </div>
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={category.isActive}
                    onChange={(e) => patchCategory(category.id, 'isActive', e.target.checked)}
                  />
                  Ativa
                </label>
              </div>
              <div className="flex items-end gap-2">
                <button
                  onClick={() => saveCategory(category)}
                  disabled={savingCategoryId === category.id}
                  className="bg-blue-600 text-white px-3 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
                >
                  {savingCategoryId === category.id ? 'Salvando...' : 'Salvar'}
                </button>
                <button
                  onClick={() => removeCategory(category)}
                  disabled={savingCategoryId === category.id}
                  className="bg-rose-600 text-white px-3 py-2 rounded-lg hover:bg-rose-700 disabled:opacity-60 text-sm font-semibold"
                >
                  Excluir
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
      )}

      <datalist id="ticket-category-options">
        {categories.map((category) => (
          <option key={category.id} value={category.name} />
        ))}
      </datalist>
    </div>
  );
}











