import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { API_BASE_URL } from '../../lib/apiBase';
import { CenteredNotice } from '../../components/CenteredNotice';

type Notice = { type: 'success' | 'error' | 'info'; text: string } | null;

type NfseSettings = {
  nfseEnabled: boolean;
  nfseEnvironment: 'HOMOLOGACAO' | 'PRODUCAO';
  nfseAdnBaseUrlHomolog: string;
  nfseAdnBaseUrlProd: string;
  nfseAdnCertPath: string;
  nfseAdnKeyPath: string;
  nfseAdnPfxPath: string;
  nfseAdnPfxPassphrase: string;
  nfseAdnCnpjConsulta: string;
  nfseAdnTimeoutMs: number;
  nfseSerie: string;
  nfseAllowProdSerie900Override: boolean;
  nfseProximoNumero: number;
  nfseProximoNumeroHomolog: number;
  nfseProximoNumeroProd: number;
  nfseCodigoMunicipio: string;
  nfseCodigoMunicipioPrestacao: string;
  nfseCodigoServicoMunicipio: string;
  nfseItemListaServico: string;
  nfseCodigoTributacaoMunicipio: string;
  nfseCnae: string;
  nfseAliquotaPercentual: string;
  nfseNbsCode: string;
  nfsePisAliquotaPercentual: string;
  nfseCofinsAliquotaPercentual: string;
  nfsePisCofinsCst: string;
  nfseTpRetPisCofins: string;
  nfseTotTribFedPercentual: string;
  nfseTotTribEstPercentual: string;
  nfseTotTribMunPercentual: string;
  nfseAllowAnonymousTomador: boolean;
};

const defaults: NfseSettings = {
  nfseEnabled: false,
  nfseEnvironment: 'HOMOLOGACAO',
  nfseAdnBaseUrlHomolog: '',
  nfseAdnBaseUrlProd: '',
  nfseAdnCertPath: '',
  nfseAdnKeyPath: '',
  nfseAdnPfxPath: '',
  nfseAdnPfxPassphrase: '',
  nfseAdnCnpjConsulta: '',
  nfseAdnTimeoutMs: 15000,
  nfseSerie: '900',
  nfseAllowProdSerie900Override: false,
  nfseProximoNumero: 1,
  nfseProximoNumeroHomolog: 1,
  nfseProximoNumeroProd: 1,
  nfseCodigoMunicipio: '4115200',
  nfseCodigoMunicipioPrestacao: '4115200',
  nfseCodigoServicoMunicipio: '12.08.01',
  nfseItemListaServico: '12',
  nfseCodigoTributacaoMunicipio: '150',
  nfseCnae: '8230001',
  nfseAliquotaPercentual: '5',
  nfseNbsCode: '118066300',
  nfsePisAliquotaPercentual: '0.65',
  nfseCofinsAliquotaPercentual: '3',
  nfsePisCofinsCst: '01',
  nfseTpRetPisCofins: '0',
  nfseTotTribFedPercentual: '13.45',
  nfseTotTribEstPercentual: '0',
  nfseTotTribMunPercentual: '4.37',
  nfseAllowAnonymousTomador: false,
};

const NFSE_DEFAULTS_STORAGE_KEY = 'nfse_municipal_defaults_v1';
const NFSE_ALLOW_ANON_TOMADOR_STORAGE_KEY = 'nfse_allow_anonymous_tomador_v1';

const card = 'bg-white rounded-xl shadow-md border border-gray-100 p-4 md:p-6 space-y-5';
const input =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-gray-700 mb-1';

export function Nfse() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [data, setData] = useState<NfseSettings>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [testResponse, setTestResponse] = useState<string>('');
  const pfxInputRef = useRef<HTMLInputElement | null>(null);
  const certInputRef = useRef<HTMLInputElement | null>(null);
  const keyInputRef = useRef<HTMLInputElement | null>(null);

  const api = API_BASE_URL;
  const authHeaders = useMemo<Record<string, string> | null>(
    () => (token ? { Authorization: `Bearer ${token}` } : null),
    [token]
  );

  const notify = (type: 'success' | 'error' | 'info', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 5000);
  };

  useEffect(() => {
    const load = async () => {
      if (!token) return;
      setLoading(true);
      try {
        let localAllowAnonymous: boolean | null = null;
        try {
          const rawAllow = localStorage.getItem(NFSE_ALLOW_ANON_TOMADOR_STORAGE_KEY);
          if (rawAllow === 'true') localAllowAnonymous = true;
          if (rawAllow === 'false') localAllowAnonymous = false;
        } catch {
          // no-op
        }
        const res = await fetch(`${api}/api/settings/operational`, {
          headers: authHeaders ?? undefined,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || 'Falha ao carregar configurações NFS-e.');
        setData((prev) => ({
          nfseEnabled: Boolean(json?.nfseEnabled),
          nfseEnvironment:
            String(json?.nfseEnvironment || 'HOMOLOGACAO').toUpperCase() === 'PRODUCAO'
              ? 'PRODUCAO'
              : 'HOMOLOGACAO',
          nfseAdnBaseUrlHomolog: String(json?.nfseAdnBaseUrlHomolog || ''),
          nfseAdnBaseUrlProd: String(json?.nfseAdnBaseUrlProd || ''),
          nfseAdnCertPath: String(json?.nfseAdnCertPath || ''),
          nfseAdnKeyPath: String(json?.nfseAdnKeyPath || ''),
          nfseAdnPfxPath: String(json?.nfseAdnPfxPath || ''),
          nfseAdnPfxPassphrase: String(json?.nfseAdnPfxPassphrase || ''),
          nfseAdnCnpjConsulta: String(json?.nfseAdnCnpjConsulta || ''),
          nfseAdnTimeoutMs: Number(json?.nfseAdnTimeoutMs || 15000),
          nfseSerie: String(json?.nfseSerie || '900'),
          nfseAllowProdSerie900Override: Boolean(json?.nfseAllowProdSerie900Override),
          nfseProximoNumero: Math.max(1, Number(json?.nfseProximoNumero || 1)),
          nfseProximoNumeroHomolog: Math.max(1, Number(json?.nfseProximoNumeroHomolog || 1)),
          nfseProximoNumeroProd: Math.max(1, Number(json?.nfseProximoNumeroProd || 1)),
          nfseCodigoMunicipio:
            json?.nfseCodigoMunicipio !== undefined && json?.nfseCodigoMunicipio !== null
              ? String(json.nfseCodigoMunicipio)
              : String(prev.nfseCodigoMunicipio || defaults.nfseCodigoMunicipio),
          nfseCodigoMunicipioPrestacao:
            json?.nfseCodigoMunicipioPrestacao !== undefined && json?.nfseCodigoMunicipioPrestacao !== null
              ? String(json.nfseCodigoMunicipioPrestacao)
              : String(prev.nfseCodigoMunicipioPrestacao || defaults.nfseCodigoMunicipioPrestacao),
          nfseCodigoServicoMunicipio: String(json?.nfseCodigoServicoMunicipio || prev.nfseCodigoServicoMunicipio || defaults.nfseCodigoServicoMunicipio),
          nfseItemListaServico: String(json?.nfseItemListaServico || prev.nfseItemListaServico || defaults.nfseItemListaServico),
          nfseCodigoTributacaoMunicipio:
            json?.nfseCodigoTributacaoMunicipio !== undefined && json?.nfseCodigoTributacaoMunicipio !== null
              ? String(json.nfseCodigoTributacaoMunicipio)
              : String(prev.nfseCodigoTributacaoMunicipio || defaults.nfseCodigoTributacaoMunicipio),
          nfseCnae: String(json?.nfseCnae || prev.nfseCnae || defaults.nfseCnae),
          nfseAliquotaPercentual: String(json?.nfseAliquotaPercentual || prev.nfseAliquotaPercentual || defaults.nfseAliquotaPercentual),
          nfseNbsCode: String(json?.nfseNbsCode || prev.nfseNbsCode || defaults.nfseNbsCode),
          nfsePisAliquotaPercentual: String(json?.nfsePisAliquotaPercentual || prev.nfsePisAliquotaPercentual || defaults.nfsePisAliquotaPercentual),
          nfseCofinsAliquotaPercentual: String(json?.nfseCofinsAliquotaPercentual || prev.nfseCofinsAliquotaPercentual || defaults.nfseCofinsAliquotaPercentual),
          nfsePisCofinsCst: String(json?.nfsePisCofinsCst || prev.nfsePisCofinsCst || defaults.nfsePisCofinsCst),
          nfseTpRetPisCofins: String(json?.nfseTpRetPisCofins || prev.nfseTpRetPisCofins || defaults.nfseTpRetPisCofins),
          nfseTotTribFedPercentual: String(json?.nfseTotTribFedPercentual || prev.nfseTotTribFedPercentual || defaults.nfseTotTribFedPercentual),
          nfseTotTribEstPercentual: String(json?.nfseTotTribEstPercentual || prev.nfseTotTribEstPercentual || defaults.nfseTotTribEstPercentual),
          nfseTotTribMunPercentual: String(json?.nfseTotTribMunPercentual || prev.nfseTotTribMunPercentual || defaults.nfseTotTribMunPercentual),
          nfseAllowAnonymousTomador: json?.nfseAllowAnonymousTomador === undefined ? (localAllowAnonymous ?? prev.nfseAllowAnonymousTomador) : Boolean(json?.nfseAllowAnonymousTomador),
        }));
      } catch (error) {
        notify('error', (error as Error).message);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [api, authHeaders, token]);

  const save = async () => {
    if (!token) return;
    setSaving(true);
    try {
      const res = await fetch(`${api}/api/settings/operational`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify(data),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Falha ao salvar configuração NFS-e.');
      try {
        localStorage.setItem(
          NFSE_DEFAULTS_STORAGE_KEY,
          JSON.stringify({
            codigoMunicipio: data.nfseCodigoMunicipio || '',
            codigoMunicipioPrestacao: data.nfseCodigoMunicipioPrestacao || '',
            codigoServicoMunicipio: data.nfseCodigoServicoMunicipio || '',
            itemListaServico: data.nfseItemListaServico || '',
            codigoTributacaoMunicipio: data.nfseCodigoTributacaoMunicipio || '',
            cnae: data.nfseCnae || '',
            aliquotaPercentual: data.nfseAliquotaPercentual || '',
            nbsCode: data.nfseNbsCode || '',
            pisAliquotaPercentual: data.nfsePisAliquotaPercentual || '',
            cofinsAliquotaPercentual: data.nfseCofinsAliquotaPercentual || '',
            pisCofinsCst: data.nfsePisCofinsCst || '',
            tpRetPisCofins: data.nfseTpRetPisCofins || '',
            totTribFedPercentual: data.nfseTotTribFedPercentual || '',
            totTribEstPercentual: data.nfseTotTribEstPercentual || '',
            totTribMunPercentual: data.nfseTotTribMunPercentual || '',
          }),
        );
        localStorage.setItem(
          NFSE_ALLOW_ANON_TOMADOR_STORAGE_KEY,
          data.nfseAllowAnonymousTomador ? 'true' : 'false',
        );
      } catch {
        // no-op
      }
      notify('success', 'Configuração NFS-e salva com sucesso.');
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const testConnectivity = async () => {
    if (!token) return;
    setTesting(true);
    setTestResponse('');
    try {
      const res = await fetch(`${api}/fiscal/nfse/adn/test`, {
        method: 'POST',
        headers: authHeaders ?? undefined,
      });
      const json = await res.json().catch(() => ({}));
      setTestResponse(JSON.stringify(json, null, 2));
      if (!res.ok) throw new Error(json?.error || 'Falha no teste de conectividade NFS-e.');
      notify('success', 'Conectividade NFS-e validada com sucesso.');
    } catch (error) {
      notify('error', (error as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const uploadCertificate = async (kind: 'pfx' | 'cert' | 'key', file: File) => {
    if (!token) return;
    const form = new FormData();
    form.append('file', file);
    try {
      const res = await fetch(`${api}/api/settings/operational/nfse/certificate/upload?kind=${kind}`, {
        method: 'POST',
        headers: authHeaders ?? undefined,
        body: form,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || `Falha no upload do arquivo ${kind}.`);
      const uploadedPath = String(json?.path || '');
      if (!uploadedPath) throw new Error('Upload concluido sem caminho de arquivo.');

      setData((prev) => ({
        ...prev,
        ...(kind === 'pfx' ? { nfseAdnPfxPath: uploadedPath } : {}),
        ...(kind === 'cert' ? { nfseAdnCertPath: uploadedPath } : {}),
        ...(kind === 'key' ? { nfseAdnKeyPath: uploadedPath } : {}),
      }));
      notify('success', `Arquivo ${kind.toUpperCase()} enviado com sucesso.`);
    } catch (error) {
      notify('error', (error as Error).message);
    }
  };

  if (loading) return <div className="p-3 sm:p-4 md:p-6 text-gray-600">Carregando configuração NFS-e...</div>;

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 via-white to-cyan-50 p-4 shadow-sm sm:p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-700">Configurações • Fiscal</p>
        <h1 className="mt-1 text-2xl font-bold text-gray-800">NFS-e</h1>
        <p className="mt-2 text-sm text-gray-600">
          Configure mTLS, ambiente e parâmetros do Sistema Nacional NFS-e em um menu dedicado.
        </p>
      </div>

      <CenteredNotice notice={notice} />

      <section className={card}>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={data.nfseEnabled}
              onChange={(e) => setData((p) => ({ ...p, nfseEnabled: e.target.checked }))}
            />
            Habilitar integração NFS-e
          </label>
          <div>
            <label className={label}>Ambiente</label>
            <select
              className={input}
              value={data.nfseEnvironment}
              onChange={(e) =>
                setData((p) => ({
                  ...p,
                  nfseEnvironment: e.target.value === 'PRODUCAO' ? 'PRODUCAO' : 'HOMOLOGACAO',
                  nfseSerie:
                    e.target.value === 'PRODUCAO'
                      ? (p.nfseAllowProdSerie900Override ? '900' : '1')
                      : '900',
                  nfseProximoNumero:
                    e.target.value === 'PRODUCAO'
                      ? Math.max(1, Number(p.nfseProximoNumeroProd || 1))
                      : Math.max(1, Number(p.nfseProximoNumeroHomolog || 1)),
                }))
              }
            >
              <option value="HOMOLOGACAO">Homologação</option>
              <option value="PRODUCAO">Produção</option>
            </select>
          </div>
          <div>
            <label className={label}>Timeout (ms)</label>
            <input
              className={input}
              type="number"
              min={5000}
              step={1000}
              value={data.nfseAdnTimeoutMs}
              onChange={(e) => setData((p) => ({ ...p, nfseAdnTimeoutMs: Number(e.target.value || 15000) }))}
            />
          </div>
          <div>
            <label className={label}>Série NFS-e</label>
            <input
              className={input}
              value={data.nfseSerie}
              readOnly
              placeholder="Automatico por ambiente"
            />
            <p className="mt-1 text-xs text-slate-500">
              Serie automatica: Homologacao = <strong>900</strong> | Producao = <strong>{data.nfseAllowProdSerie900Override ? '900' : '1'}</strong>.
            </p>
          </div>
          <div className="md:col-span-2">
            <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <input
                className="mt-1"
                type="checkbox"
                checked={data.nfseAllowProdSerie900Override}
                onChange={(e) =>
                  setData((p) => {
                    const checked = e.target.checked;
                    return {
                      ...p,
                      nfseAllowProdSerie900Override: checked,
                      nfseSerie: p.nfseEnvironment === 'PRODUCAO' ? (checked ? '900' : '1') : '900',
                    };
                  })
                }
              />
              <span>
                Permitir override temporario de <strong>serie 900</strong> em <strong>producao</strong> para teste manual.
                Use apenas para diagnostico controlado com certificado digital.
              </span>
            </label>
          </div>
          <div>
            <label className={label}>Próximo número</label>
            <input
              className={input}
              type="number"
              min={1}
              step={1}
              value={data.nfseProximoNumero}
              onChange={(e) => setData((p) => ({ ...p, nfseProximoNumero: Math.max(1, Number(e.target.value || 1)) }))}
            />
          </div>
          <div>
            <label className={label}>Próximo número (Homologação)</label>
            <input
              className={input}
              type="number"
              min={1}
              step={1}
              value={data.nfseProximoNumeroHomolog}
              onChange={(e) =>
                setData((p) => {
                  const value = Math.max(1, Number(e.target.value || 1));
                  return {
                    ...p,
                    nfseProximoNumeroHomolog: value,
                    ...(p.nfseEnvironment === 'HOMOLOGACAO' ? { nfseProximoNumero: value } : {}),
                  };
                })
              }
            />
          </div>
          <div>
            <label className={label}>Próximo número (Produção)</label>
            <input
              className={input}
              type="number"
              min={1}
              step={1}
              value={data.nfseProximoNumeroProd}
              onChange={(e) =>
                setData((p) => {
                  const value = Math.max(1, Number(e.target.value || 1));
                  return {
                    ...p,
                    nfseProximoNumeroProd: value,
                    ...(p.nfseEnvironment === 'PRODUCAO' ? { nfseProximoNumero: value } : {}),
                  };
                })
              }
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={label}>Base URL Homologação</label>
            <input className={input} value={data.nfseAdnBaseUrlHomolog} onChange={(e) => setData((p) => ({ ...p, nfseAdnBaseUrlHomolog: e.target.value }))} />
          </div>
          <div>
            <label className={label}>Base URL Produção</label>
            <input className={input} value={data.nfseAdnBaseUrlProd} onChange={(e) => setData((p) => ({ ...p, nfseAdnBaseUrlProd: e.target.value }))} />
          </div>
          <div>
            <label className={label}>CNPJ Consulta</label>
            <input className={input} value={data.nfseAdnCnpjConsulta} onChange={(e) => setData((p) => ({ ...p, nfseAdnCnpjConsulta: e.target.value.replace(/\D/g, '') }))} />
          </div>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Parâmetros municipais fixos (DPS)</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={label}>Município emissor (IBGE)</label>
              <input className={input} value={data.nfseCodigoMunicipio} onChange={(e) => setData((p) => ({ ...p, nfseCodigoMunicipio: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Município da prestação (IBGE)</label>
              <input className={input} value={data.nfseCodigoMunicipioPrestacao} onChange={(e) => setData((p) => ({ ...p, nfseCodigoMunicipioPrestacao: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Código do serviço municipal</label>
              <input className={input} value={data.nfseCodigoServicoMunicipio} onChange={(e) => setData((p) => ({ ...p, nfseCodigoServicoMunicipio: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Item da lista de serviço</label>
              <input className={input} value={data.nfseItemListaServico} onChange={(e) => setData((p) => ({ ...p, nfseItemListaServico: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Código de tributação municipal</label>
              <input className={input} value={data.nfseCodigoTributacaoMunicipio} onChange={(e) => setData((p) => ({ ...p, nfseCodigoTributacaoMunicipio: e.target.value }))} />
              <p className="mt-1 text-xs text-slate-500">
                Se o município rejeitar esse código, deixe o campo em branco para omitir `cTribMun` na DPS.
              </p>
            </div>
            <div>
              <label className={label}>CNAE</label>
              <input className={input} value={data.nfseCnae} onChange={(e) => setData((p) => ({ ...p, nfseCnae: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Alíquota ISS (%)</label>
              <input className={input} value={data.nfseAliquotaPercentual} onChange={(e) => setData((p) => ({ ...p, nfseAliquotaPercentual: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Código NBS</label>
              <input className={input} value={data.nfseNbsCode} onChange={(e) => setData((p) => ({ ...p, nfseNbsCode: e.target.value }))} />
            </div>
            <div>
              <label className={label}>CST PIS/COFINS</label>
              <input className={input} value={data.nfsePisCofinsCst} onChange={(e) => setData((p) => ({ ...p, nfsePisCofinsCst: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Tipo retenção PIS/COFINS</label>
              <input className={input} value={data.nfseTpRetPisCofins} onChange={(e) => setData((p) => ({ ...p, nfseTpRetPisCofins: e.target.value }))} />
            </div>
            <div>
              <label className={label}>PIS (%)</label>
              <input className={input} value={data.nfsePisAliquotaPercentual} onChange={(e) => setData((p) => ({ ...p, nfsePisAliquotaPercentual: e.target.value }))} />
            </div>
            <div>
              <label className={label}>COFINS (%)</label>
              <input className={input} value={data.nfseCofinsAliquotaPercentual} onChange={(e) => setData((p) => ({ ...p, nfseCofinsAliquotaPercentual: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Tributos federais aprox. (%)</label>
              <input className={input} value={data.nfseTotTribFedPercentual} onChange={(e) => setData((p) => ({ ...p, nfseTotTribFedPercentual: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Tributos estaduais aprox. (%)</label>
              <input className={input} value={data.nfseTotTribEstPercentual} onChange={(e) => setData((p) => ({ ...p, nfseTotTribEstPercentual: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Tributos municipais aprox. (%)</label>
              <input className={input} value={data.nfseTotTribMunPercentual} onChange={(e) => setData((p) => ({ ...p, nfseTotTribMunPercentual: e.target.value }))} />
            </div>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={data.nfseAllowAnonymousTomador}
              onChange={(e) => setData((p) => ({ ...p, nfseAllowAnonymousTomador: e.target.checked }))}
            />
            Permitir tomador não identificado (sem CPF/CNPJ)
          </label>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Use preferencialmente <strong>PFX</strong>. Se preencher PFX, ele terá prioridade sobre CRT/KEY.
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={label}>PFX Path</label>
            <div className="space-y-2">
              <input className={input} value={data.nfseAdnPfxPath} onChange={(e) => setData((p) => ({ ...p, nfseAdnPfxPath: e.target.value }))} placeholder="C:\\Projetos-Aquario\\AquaTicket\\cert\\nfse.pfx" />
              <div className="flex items-center gap-2">
                <input
                  ref={pfxInputRef}
                  type="file"
                  accept=".pfx,.p12"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadCertificate('pfx', file);
                    e.currentTarget.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => pfxInputRef.current?.click()}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Selecionar arquivo PFX
                </button>
              </div>
            </div>
          </div>
          <div>
            <label className={label}>PFX Passphrase</label>
            <input className={input} type="password" value={data.nfseAdnPfxPassphrase} onChange={(e) => setData((p) => ({ ...p, nfseAdnPfxPassphrase: e.target.value }))} />
          </div>
          <div>
            <label className={label}>CRT Path (alternativo)</label>
            <div className="space-y-2">
              <input className={input} value={data.nfseAdnCertPath} onChange={(e) => setData((p) => ({ ...p, nfseAdnCertPath: e.target.value }))} />
              <div className="flex items-center gap-2">
                <input
                  ref={certInputRef}
                  type="file"
                  accept=".pem,.crt,.cer"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadCertificate('cert', file);
                    e.currentTarget.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => certInputRef.current?.click()}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Selecionar arquivo CRT
                </button>
              </div>
            </div>
          </div>
          <div>
            <label className={label}>KEY Path (alternativo)</label>
            <div className="space-y-2">
              <input className={input} value={data.nfseAdnKeyPath} onChange={(e) => setData((p) => ({ ...p, nfseAdnKeyPath: e.target.value }))} />
              <div className="flex items-center gap-2">
                <input
                  ref={keyInputRef}
                  type="file"
                  accept=".pem,.key"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadCertificate('key', file);
                    e.currentTarget.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => keyInputRef.current?.click()}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Selecionar arquivo KEY
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? 'Salvando...' : 'Salvar configuração NFS-e'}
          </button>
          <button
            type="button"
            onClick={testConnectivity}
            disabled={testing}
            className="rounded-lg bg-slate-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {testing ? 'Testando...' : 'Testar mTLS NFS-e'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/operacao/nfse-manual')}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Ir para emissão manual
          </button>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Retorno do teste</label>
          <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-3 text-xs text-slate-100">
            {testResponse || 'Sem teste executado ainda.'}
          </pre>
        </div>
      </section>
    </div>
  );
}
